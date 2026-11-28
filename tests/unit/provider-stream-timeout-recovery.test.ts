import { describe, it } from "node:test";
import * as assert from "node:assert";
import { EventEmitter } from "node:events";
import {
  createStreamSimple,
  extractTurnOutcomeFromSteps,
  captureTrajectoryStepCount,
} from "../../src/provider-stream.js";
import { RoundTrip } from "../../src/tool-bridge/round-trip.js";
import { ModelCatalog } from "../../src/models.js";

const MODEL = {
  id: "gemini-3.8-flash",
  name: "Gemini 3.8 Flash",
  provider: "antigravity-ls",
  api: "antigravity-ls",
} as any;

/**
 * The turn timeout is an unref'd timer so it never keeps pi's process alive on its own.
 * Under `node --test` that lets the event loop drain before the stream settles, so these
 * tests hold it open explicitly.
 */
async function withKeepAlive<T>(fn: () => Promise<T>): Promise<T> {
  const timer = setInterval(() => {}, 1000);
  try {
    return await fn();
  } finally {
    clearInterval(timer);
  }
}

class FakeCascade extends EventEmitter {
  readonly cascadeId = "casc-timeout-recovery";
  state: any = { status: "running", trajectory: { steps: [] } };
  cancelCount = 0;
  async cancel() {
    this.cancelCount++;
  }
  dispose() {}
}

function makeCascadeManager(cascade: FakeCascade, overrides: Record<string, any> = {}) {
  const calls: { clearSession: string[]; recordTurnEnd: number } = { clearSession: [], recordTurnEnd: 0 };
  const manager: any = {
    ensureTurnCascade: async () => ({ cascade, priorHistory: "", isFreshCascade: false }),
    recordTurnEnd: async () => {
      calls.recordTurnEnd++;
    },
    recordToolCallStep: async () => {},
    clearSession: (sessionId: string) => {
      calls.clearSession.push(sessionId);
    },
    ...overrides,
  };
  return { manager, calls };
}

function makeLsConnection(trajectorySteps: any[] | (() => Promise<any>), cascades: FakeCascade[] = []) {
  return {
    generation: 1,
    ensureClient: async () => ({
      lsClient: {
        sendUserCascadeMessage: async () => {},
        getCascadeTrajectory: async () => {
          const steps = typeof trajectorySteps === "function" ? await trajectorySteps() : trajectorySteps;
          if (steps === null) throw new Error("LS unreachable");
          // Keep the mocked Cascade's local trajectory in sync, as the real client does.
          for (const c of cascades) c.state.trajectory.steps = steps;
          return { trajectory: { steps } };
        },
        getCascadeTrajectoryGeneratorMetadata: async () => ({ generatorMetadata: [] }),
      },
    }),
    on: () => {},
    off: () => {},
    once: () => {},
  } as any;
}

describe("extractTurnOutcomeFromSteps (D-05)", () => {
  it("ignores error steps from earlier turns", () => {
    const steps = [
      { type: 15, status: 3, step: { case: "plannerResponse", value: { response: "turn one answer" } } },
      { type: 17, status: 3, step: { case: "errorMessage", value: { error: { shortError: "Turn timed out" } } } },
    ];
    // Baseline past the previous turn's error -> nothing belongs to this turn yet.
    assert.strictEqual(extractTurnOutcomeFromSteps(steps, 2), null);
  });

  it("reports an error step inside the current turn", () => {
    const steps = [
      { type: 17, status: 3, step: { case: "errorMessage", value: { error: { shortError: "Turn timed out" } } } },
      { type: 17, status: 3, step: { case: "errorMessage", value: { error: { userErrorMessage: "quota reached" } } } },
    ];
    const outcome = extractTurnOutcomeFromSteps(steps, 1);
    assert.deepStrictEqual(outcome, { kind: "error", errorMessage: "quota reached" });
  });

  it("treats a final step with error status as an error", () => {
    const steps = [{ type: 15, status: 7, step: { case: "plannerResponse", value: {} } }];
    const outcome = extractTurnOutcomeFromSteps(steps, 0);
    assert.strictEqual(outcome?.kind, "error");
  });

  it("reports completion from the last DONE plannerResponse in the turn", () => {
    const steps = [
      { type: 15, status: 3, step: { case: "plannerResponse", value: { response: "old answer" } } },
      { type: 15, status: 3, step: { case: "plannerResponse", value: { response: "new answer", thinking: "hm" } } },
    ];
    const outcome = extractTurnOutcomeFromSteps(steps, 1);
    assert.deepStrictEqual(outcome, { kind: "completed", text: "new answer", thinking: "hm" });
  });

  it("returns null for empty or out-of-range trajectories", () => {
    assert.strictEqual(extractTurnOutcomeFromSteps([], 0), null);
    assert.strictEqual(extractTurnOutcomeFromSteps(undefined, 0), null);
    assert.strictEqual(extractTurnOutcomeFromSteps([{ type: 1 }], 5), null);
  });

  it("captures the baseline step count from a Cascade", () => {
    const cascade = new FakeCascade();
    cascade.state.trajectory.steps = [{}, {}, {}];
    assert.strictEqual(captureTrajectoryStepCount(cascade), 3);
    assert.strictEqual(captureTrajectoryStepCount({}), 0);
  });
});

describe("provider-stream orphaned parked call drain (D-03)", () => {
  it("hands an orphaned parked call to pi instead of waiting for the inactivity timeout", async () => {
    const cascade = new FakeCascade();
    const roundTrip = new RoundTrip();
    const { manager } = makeCascadeManager(cascade);
    const lsConnection = makeLsConnection([]);

    // The LS dispatched a second `tools/call` while no stream was listening.
    const orphanPromise = roundTrip.park("orphan-1", "read", { path: "b.txt" });
    orphanPromise.catch(() => {});

    const streamSimple = createStreamSimple({
      lsConnection,
      cascadeManager: manager,
      roundTrip,
      modelCatalog: new ModelCatalog(),
      turnTimeoutMs: 5000,
    });

    const stream = streamSimple(MODEL, {
      messages: [
        { role: "user", content: "read both files" },
        { role: "assistant", provider: "antigravity-ls", content: [{ type: "toolCall", id: "call_a", name: "read", arguments: {} }] },
        { role: "toolResult", toolCallId: "call_a", toolName: "read", content: [{ type: "text", text: "a" }] },
      ],
    } as any);

    const finalMessage = await stream.result();

    assert.strictEqual(finalMessage.stopReason, "toolUse");
    const toolCall = finalMessage.content.find((c: any) => c.type === "toolCall") as any;
    assert.ok(toolCall, "the orphaned call must surface as a toolCall");
    assert.strictEqual(toolCall.id, "orphan-1");
    assert.strictEqual(toolCall.name, "read");
  });

  it("discards leftovers when a new user prompt supersedes them", async () => {
    const cascade = new FakeCascade();
    const roundTrip = new RoundTrip();
    const { manager } = makeCascadeManager(cascade);
    const lsConnection = makeLsConnection([]);

    const stalePromise = roundTrip.park("stale-1", "read", { path: "old.txt" });
    stalePromise.catch(() => {});

    const streamSimple = createStreamSimple({
      lsConnection,
      cascadeManager: manager,
      roundTrip,
      modelCatalog: new ModelCatalog(),
      turnTimeoutMs: 5000,
    });

    const stream = streamSimple(MODEL, {
      messages: [{ role: "user", content: "brand new question" }],
    } as any);

    // The stale call must be rejected, not surfaced as a toolCall.
    await assert.rejects(stalePromise, /Superseded by new user prompt/);

    setTimeout(() => cascade.emit("statusChange", { status: "idle" }), 30);
    const finalMessage = await withKeepAlive(() => stream.result());
    assert.strictEqual(finalMessage.content.some((c: any) => c.type === "toolCall"), false);
  });
});

describe("provider-stream timeout trajectory check (D-06)", () => {
  it("recovers completed text from the LS instead of reporting a 120s timeout", async () => {
    const cascade = new FakeCascade();
    const roundTrip = new RoundTrip();
    const { manager, calls } = makeCascadeManager(cascade);
    const lsConnection = makeLsConnection([
      { type: 15, status: 3, step: { case: "plannerResponse", value: { response: "recovered answer" } } },
    ]);

    const streamSimple = createStreamSimple({
      lsConnection,
      cascadeManager: manager,
      roundTrip,
      modelCatalog: new ModelCatalog(),
      turnTimeoutMs: 30,
    });

    const stream = streamSimple(MODEL, {
      messages: [{ role: "user", content: "answer me" }],
    } as any);

    const events: any[] = [];
    const pump = (async () => {
      for await (const ev of stream) events.push(ev);
    })();

    const finalMessage = await withKeepAlive(() => stream.result());
    await pump;

    assert.strictEqual(finalMessage.stopReason, "stop");
    const textBlock = finalMessage.content.find((c: any) => c.type === "text") as any;
    assert.ok(textBlock, "recovered text must be emitted as a text block");
    assert.strictEqual(textBlock.text, "recovered answer");
    assert.ok(events.some((e) => e.type === "text_delta" && e.delta === "recovered answer"));
    assert.strictEqual(calls.recordTurnEnd, 1, "a recovered completion still records the turn end");
    assert.strictEqual(calls.clearSession.length, 0, "a recovered turn must not invalidate the Cascade");
    assert.strictEqual(cascade.cancelCount, 0);
  });

  it("recovers an LS-side error instead of timing out", async () => {
    const cascade = new FakeCascade();
    const roundTrip = new RoundTrip();
    const { manager } = makeCascadeManager(cascade);
    const lsConnection = makeLsConnection([
      { type: 17, status: 3, step: { case: "errorMessage", value: { error: { userErrorMessage: "Third-party quota reached" } } } },
    ]);

    const streamSimple = createStreamSimple({
      lsConnection,
      cascadeManager: manager,
      roundTrip,
      modelCatalog: new ModelCatalog(),
      turnTimeoutMs: 30,
    });

    const stream = streamSimple(MODEL, { messages: [{ role: "user", content: "hi" }] } as any);
    const finalMessage = await withKeepAlive(() => stream.result());

    assert.strictEqual(finalMessage.stopReason, "error");
    assert.strictEqual(finalMessage.errorMessage, "Third-party quota reached");
  });

  it("gives up and invalidates the Cascade when the LS is genuinely silent", async () => {
    const cascade = new FakeCascade();
    const roundTrip = new RoundTrip();
    const { manager, calls } = makeCascadeManager(cascade);
    // No trajectory information available at all.
    const lsConnection = makeLsConnection(() => Promise.resolve(null));

    const parked = roundTrip.park("pending-1", "bash", { command: "sleep 600" });
    parked.catch(() => {});
    roundTrip.stageResult("pending-1", { output: "late" });

    const streamSimple = createStreamSimple({
      lsConnection,
      cascadeManager: manager,
      roundTrip,
      modelCatalog: new ModelCatalog(),
      turnTimeoutMs: 30,
    });

    const stream = streamSimple(MODEL, { messages: [{ role: "user", content: "hi" }] } as any);
    const finalMessage = await withKeepAlive(() => stream.result());

    assert.strictEqual(finalMessage.stopReason, "error");
    assert.match(finalMessage.errorMessage ?? "", /timed out after 0s of inactivity/);
    assert.deepStrictEqual(calls.clearSession, ["default-session"], "a dead Cascade must be invalidated");
    assert.strictEqual(cascade.cancelCount, 1, "the dead Cascade must be cancelled");
    assert.strictEqual(roundTrip.hasParkedCalls(), false, "pending calls must be aborted");
  });

  it("invalidates the Cascade when the user aborts the turn", async () => {
    const cascade = new FakeCascade();
    const roundTrip = new RoundTrip();
    const { manager, calls } = makeCascadeManager(cascade);
    const lsConnection = makeLsConnection([]);

    const controller = new AbortController();
    const streamSimple = createStreamSimple({
      lsConnection,
      cascadeManager: manager,
      roundTrip,
      modelCatalog: new ModelCatalog(),
      turnTimeoutMs: 5000,
    });

    const stream = streamSimple(
      MODEL,
      { messages: [{ role: "user", content: "hi" }] } as any,
      { sessionId: "sess-abort", signal: controller.signal } as any
    );

    setTimeout(() => controller.abort(), 20);
    const finalMessage = await withKeepAlive(() => stream.result());

    assert.strictEqual(finalMessage.stopReason, "aborted");
    assert.deepStrictEqual(calls.clearSession, ["sess-abort"]);
  });
});
