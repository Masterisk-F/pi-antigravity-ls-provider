import { describe, it } from "node:test";
import * as assert from "node:assert";
import { EventEmitter } from "node:events";
import {
  calculateContextTokens,
  estimateContextTokens,
} from "@earendil-works/pi-ai/utils/estimate";
import {
  createStreamSimple,
  extractLatestChatModelUsage,
} from "../../src/provider-stream.js";
import { RoundTrip } from "../../src/tool-bridge/round-trip.js";
import { ModelCatalog } from "../../src/models.js";

class FakeCascade extends EventEmitter {
  readonly cascadeId: string;
  readonly state = { status: "idle" };
  constructor(cascadeId = "casc-usage-test") {
    super();
    this.cascadeId = cascadeId;
  }
  async cancel() {}
  dispose() {}
}

describe("extractLatestChatModelUsage (Unit - D-01, D-03)", () => {
  it("computes totalTokens for turn 1 when cacheReadTokens is 0", () => {
    const extracted = extractLatestChatModelUsage([
      {
        stepIndices: [4],
        metadata: {
          case: "chatModel",
          value: {
            usage: {
              inputTokens: 44234n,
              outputTokens: 538n,
              cacheReadTokens: 0n,
              cacheWriteTokens: 0n,
              thinkingOutputTokens: 350n,
              messageId: "bot-turn-1",
            },
          },
        },
      },
    ]);

    assert.deepStrictEqual(extracted, {
      input: 44234,
      output: 538,
      cacheRead: 0,
      cacheWrite: 0,
      reasoning: 350,
      totalTokens: 44772,
      usageKey: "bot-turn-1",
    });
  });

  it("includes cacheReadTokens and cacheWriteTokens in totalTokens on subsequent turns", () => {
    const extracted = extractLatestChatModelUsage([
      {
        stepIndices: [6],
        metadata: {
          case: "chatModel",
          value: {
            usage: {
              inputTokens: 2662n,
              outputTokens: 641n,
              cacheReadTokens: 42164n,
              cacheWriteTokens: 100n,
              thinkingOutputTokens: 329n,
              messageId: "bot-turn-2",
            },
          },
        },
      },
    ]);

    assert.deepStrictEqual(extracted, {
      input: 2662,
      output: 641,
      cacheRead: 42164,
      cacheWrite: 100,
      reasoning: 329,
      totalTokens: 45567,
      usageKey: "bot-turn-2",
    });
  });

  it("scans backwards past trailing non-chatModel or usage-less entries", () => {
    const extracted = extractLatestChatModelUsage([
      {
        stepIndices: [4],
        metadata: {
          case: "chatModel",
          value: {
            usage: {
              inputTokens: 1000,
              outputTokens: 200,
              cacheReadTokens: 5000,
              cacheWriteTokens: 0,
              responseId: "resp-1",
            },
          },
        },
      },
      {
        stepIndices: [5],
        metadata: {
          case: "chatModel",
          value: {},
        },
      },
      {
        stepIndices: [6],
        metadata: {
          case: "injected",
          value: { response: "ok" },
        },
      },
    ]);

    assert.deepStrictEqual(extracted, {
      input: 1000,
      output: 200,
      cacheRead: 5000,
      cacheWrite: 0,
      reasoning: 0,
      totalTokens: 6200,
      usageKey: "resp-1",
    });
  });

  it("returns null for empty, null, or usage-less metadata", () => {
    assert.strictEqual(extractLatestChatModelUsage(undefined), null);
    assert.strictEqual(extractLatestChatModelUsage(null), null);
    assert.strictEqual(extractLatestChatModelUsage([]), null);
    assert.strictEqual(
      extractLatestChatModelUsage([{ stepIndices: [0], metadata: { case: "injected", value: {} } }]),
      null
    );
  });
});

describe("provider-stream Usage Reporting Across Turns & Tool Calls (Unit - D-01, D-02)", () => {
  const model = {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    provider: "antigravity-ls",
    api: "antigravity-ls",
  } as any;

  it("preserves full context size (including cacheRead) across turn 1 and turn 2", async () => {
    const fakeCascade = new FakeCascade("casc-multi-turn");
    const roundTrip = new RoundTrip();
    const modelCatalog = new ModelCatalog();

    let generatorMetadata: any[] = [];

    const mockLsConnection: any = {
      ensureClient: async () => ({
        lsClient: {
          sendUserCascadeMessage: async () => {},
          getCascadeTrajectoryGeneratorMetadata: async () => ({ generatorMetadata }),
        },
      }),
    };

    const mockCascadeManager: any = {
      ensureTurnCascade: async () => ({
        cascade: fakeCascade,
        priorHistory: "",
        isFreshCascade: generatorMetadata.length === 0,
      }),
      recordTurnEnd: async () => {},
    };

    const streamSimple = createStreamSimple({
      lsConnection: mockLsConnection,
      cascadeManager: mockCascadeManager,
      roundTrip,
      modelCatalog,
    });

    // Turn 1: cold cache (cacheRead = 0)
    generatorMetadata = [
      {
        stepIndices: [4],
        metadata: {
          case: "chatModel",
          value: {
            usage: {
              inputTokens: 44234n,
              outputTokens: 538n,
              cacheReadTokens: 0n,
              cacheWriteTokens: 0n,
              thinkingOutputTokens: 350n,
              messageId: "bot-1",
            },
          },
        },
      },
    ];

    const u1 = { role: "user", content: "自己紹介して", timestamp: 1 };
    const stream1 = streamSimple(model, { messages: [u1] } as any, { sessionId: "s1" });
    setTimeout(() => {
      fakeCascade.emit("statusChange", { status: "running" });
      fakeCascade.emit("text", { delta: "Hello" });
      fakeCascade.emit("statusChange", { status: "idle" });
    }, 10);
    for await (const _ of stream1) {
      // drain
    }
    const res1 = await stream1.result();
    assert.strictEqual(res1.usage.totalTokens, 44772);
    assert.strictEqual(calculateContextTokens(res1.usage), 44772);

    // Turn 2: warm cache (inputTokens is uncached delta, cacheReadTokens holds prior prefix)
    generatorMetadata = [
      ...generatorMetadata,
      {
        stepIndices: [6],
        metadata: {
          case: "chatModel",
          value: {
            usage: {
              inputTokens: 2662n,
              outputTokens: 641n,
              cacheReadTokens: 42164n,
              cacheWriteTokens: 0n,
              thinkingOutputTokens: 329n,
              messageId: "bot-2",
            },
          },
        },
      },
    ];

    const u2 = { role: "user", content: "プログラム開発についてはどう取り組む？", timestamp: 2 };
    const transcript2 = [u1, res1, u2];
    const stream2 = streamSimple(model, { messages: transcript2 } as any, { sessionId: "s1" });
    setTimeout(() => {
      fakeCascade.emit("statusChange", { status: "running" });
      fakeCascade.emit("text", { delta: "Sure" });
      fakeCascade.emit("statusChange", { status: "idle" });
    }, 10);
    for await (const _ of stream2) {
      // drain
    }
    const res2 = await stream2.result();

    assert.strictEqual(res2.usage.input, 2662);
    assert.strictEqual(res2.usage.output, 641);
    assert.strictEqual(res2.usage.cacheRead, 42164);
    assert.strictEqual(res2.usage.cacheWrite, 0);
    assert.strictEqual(res2.usage.reasoning, 329);
    assert.strictEqual(res2.usage.totalTokens, 45467);
    assert.strictEqual(calculateContextTokens(res2.usage), 45467);

    const contextEstimate = estimateContextTokens([...transcript2, res2] as any);
    assert.strictEqual(contextEstimate.tokens, 45467);
    assert.ok(contextEstimate.tokens > res1.usage.totalTokens);
  });

  it("collects usage on onPark (toolUse) and avoids double-counting duplicate parallel tool calls", async () => {
    const fakeCascade = new FakeCascade("casc-tool-use");
    const roundTrip = new RoundTrip();
    const modelCatalog = new ModelCatalog();

    const generatorMetadata = [
      {
        stepIndices: [4, 5, 6],
        metadata: {
          case: "chatModel",
          value: {
            usage: {
              inputTokens: 3000n,
              outputTokens: 200n,
              cacheReadTokens: 43000n,
              cacheWriteTokens: 0n,
              thinkingOutputTokens: 50n,
              messageId: "bot-tool-batch-1",
            },
          },
        },
      },
    ];

    const mockLsConnection: any = {
      ensureClient: async () => ({
        lsClient: {
          sendUserCascadeMessage: async () => {},
          getCascadeTrajectoryGeneratorMetadata: async () => ({ generatorMetadata }),
        },
      }),
    };

    const mockCascadeManager: any = {
      ensureTurnCascade: async () => ({
        cascade: fakeCascade,
        priorHistory: "",
        isFreshCascade: false,
      }),
      recordToolCallStep: async () => {},
      recordTurnEnd: async () => {},
    };

    const streamSimple = createStreamSimple({
      lsConnection: mockLsConnection,
      cascadeManager: mockCascadeManager,
      roundTrip,
      modelCatalog,
    });

    // First parked tool call from PLANNER_RESPONSE -> full usage populated
    const s1 = streamSimple(model, { messages: [{ role: "user", content: "read two files" }] } as any, {
      sessionId: "s-tool",
    });
    setTimeout(() => {
      roundTrip.park("call-1", "read", { path: "a.ts" }).catch(() => {});
    }, 10);
    for await (const _ of s1) {
      // drain
    }
    const r1 = await s1.result();
    assert.strictEqual(r1.stopReason, "toolUse");
    assert.strictEqual(r1.usage.input, 3000);
    assert.strictEqual(r1.usage.output, 200);
    assert.strictEqual(r1.usage.cacheRead, 43000);
    assert.strictEqual(r1.usage.reasoning, 50);
    assert.strictEqual(r1.usage.totalTokens, 46200);

    // Second parked tool call sharing the exact same generatorMetadata messageId
    // -> totalTokens preserved for context display, additive fields kept 0
    const s2 = streamSimple(
      model,
      {
        messages: [
          { role: "user", content: "read two files" },
          r1,
          { role: "toolResult", toolCallId: "call-1", toolName: "read", content: [{ type: "text", text: "ok" }] },
        ],
      } as any,
      { sessionId: "s-tool" }
    );
    setTimeout(() => {
      roundTrip.park("call-2", "read", { path: "b.ts" }).catch(() => {});
    }, 10);
    for await (const _ of s2) {
      // drain
    }
    const r2 = await s2.result();
    assert.strictEqual(r2.stopReason, "toolUse");
    assert.strictEqual(r2.usage.totalTokens, 46200);
    assert.strictEqual(r2.usage.input, 0);
    assert.strictEqual(r2.usage.output, 0);
    assert.strictEqual(r2.usage.cacheRead, 0);
    assert.strictEqual(r2.usage.cacheWrite, 0);
    assert.strictEqual(calculateContextTokens(r2.usage), 46200);

    roundTrip.abortAll("cleanup");
  });
});
