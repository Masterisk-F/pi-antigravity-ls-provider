import { describe, it } from "node:test";
import * as assert from "node:assert";
import { EventEmitter } from "node:events";
import {
  extractTurnUserPrompts,
  extractSystemPrompt,
  createStreamSimple,
} from "../../src/provider-stream.js";
import { RoundTrip } from "../../src/tool-bridge/round-trip.js";
import { ModelCatalog } from "../../src/models.js";

describe("extractTurnUserPrompts (Unit)", () => {
  it("extracts single user prompt in initial turn", () => {
    const messages = [
      { role: "system", content: "You are a coding agent." },
      { role: "user", content: "Hello, check this code." },
    ];

    const result = extractTurnUserPrompts(messages);
    assert.deepStrictEqual(result, ["Hello, check this code."]);
  });

  it("extracts multiple sequential user prompts (user prompt + plannotator framing)", () => {
    const messages = [
      { role: "system", content: "System prompt" },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "PI_TOOLS_DIRECTIVE って、削除したい。\nまたnonExecutableInPiも不要と考える。",
          },
        ],
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "[PLANNOTATOR - PLANNING PHASE]\nYou are in plan mode.",
          },
        ],
      },
    ];

    const result = extractTurnUserPrompts(messages);
    assert.deepStrictEqual(result, [
      "PI_TOOLS_DIRECTIVE って、削除したい。\nまたnonExecutableInPiも不要と考える。",
      "[PLANNOTATOR - PLANNING PHASE]\nYou are in plan mode.",
    ]);
  });

  it("returns empty array when turn contains toolResult (tool continuation)", () => {
    const messages = [
      { role: "user", content: "List directory files" },
      {
        role: "assistant",
        content: [
          {
            type: "toolCall",
            id: "call_123",
            name: "bash",
            arguments: { command: "ls" },
          },
        ],
      },
      {
        role: "toolResult",
        toolCallId: "call_123",
        toolName: "bash",
        content: [{ type: "text", text: "file1.txt\nfile2.txt" }],
      },
    ];

    const result = extractTurnUserPrompts(messages);
    assert.deepStrictEqual(result, []);
  });

  it("extracts user prompts after a terminating tool call (e.g. plannotator_submit_plan followed by plan approval)", () => {
    const messages = [
      { role: "user", content: "Create a plan" },
      {
        role: "assistant",
        content: [
          {
            type: "toolCall",
            id: "call_submit",
            name: "plannotator_submit_plan",
            arguments: { filePath: "PLAN.md" },
          },
        ],
      },
      {
        role: "toolResult",
        toolCallId: "call_submit",
        toolName: "plannotator_submit_plan",
        content: [{ type: "text", text: "Plan PLAN.md submitted for review in Plannotator." }],
      },
      {
        role: "user",
        content: "Plan approved. You now have full tool access. Execute the plan in PLAN.md.",
      },
      {
        role: "user",
        content: [
          {
            type: "text",
            text: "[PLANNOTATOR - EXECUTING PLAN]\nThe planning phase is over.",
          },
        ],
      },
    ];

    const result = extractTurnUserPrompts(messages);
    assert.deepStrictEqual(result, [
      "Plan approved. You now have full tool access. Execute the plan in PLAN.md.",
      "[PLANNOTATOR - EXECUTING PLAN]\nThe planning phase is over.",
    ]);
  });

  it("extracts user prompt after tool execution was aborted mid-run", () => {
    const messages = [
      { role: "user", content: "Run long running command" },
      {
        role: "assistant",
        content: [
          {
            type: "toolCall",
            id: "call_bash_long",
            name: "bash",
            arguments: { command: "sleep 100" },
          },
        ],
      },
      {
        role: "toolResult",
        toolCallId: "call_bash_long",
        toolName: "bash",
        content: [{ type: "text", text: "Command aborted" }],
        isError: true,
      },
      {
        role: "user",
        content: "Let us try a faster command instead.",
      },
    ];

    const result = extractTurnUserPrompts(messages);
    assert.deepStrictEqual(result, ["Let us try a faster command instead."]);
  });

  it("returns empty array for parallel tool call continuations without user messages", () => {
    const messages = [
      { role: "user", content: "Read two files" },
      {
        role: "assistant",
        content: [
          {
            type: "toolCall",
            id: "call_read_1",
            name: "read",
            arguments: { path: "a.txt" },
          },
          {
            type: "toolCall",
            id: "call_read_2",
            name: "read",
            arguments: { path: "b.txt" },
          },
        ],
      },
      {
        role: "toolResult",
        toolCallId: "call_read_1",
        toolName: "read",
        content: [{ type: "text", text: "content A" }],
      },
      {
        role: "toolResult",
        toolCallId: "call_read_2",
        toolName: "read",
        content: [{ type: "text", text: "content B" }],
      },
    ];

    const result = extractTurnUserPrompts(messages);
    assert.deepStrictEqual(result, []);
  });

  it("extracts only messages after the most recent assistant response in multi-turn conversation", () => {
    const messages = [
      { role: "user", content: "Previous question" },
      { role: "assistant", content: [{ type: "text", text: "Previous answer" }] },
      { role: "user", content: "New question 1" },
      { role: "user", content: "New question 2 (framing)" },
    ];

    const result = extractTurnUserPrompts(messages);
    assert.deepStrictEqual(result, ["New question 1", "New question 2 (framing)"]);
  });

  it("filters out empty strings and whitespace-only contents", () => {
    const messages = [
      { role: "user", content: "   " },
      { role: "user", content: [{ type: "text", text: "" }, { type: "text", text: "Valid text" }] },
      { role: "user", content: [] },
    ];

    const result = extractTurnUserPrompts(messages);
    assert.deepStrictEqual(result, ["Valid text"]);
  });
});

describe("extractSystemPrompt (Unit)", () => {
  it("returns pi system prompt unmodified and returns empty string when absent", async () => {
    const structured = await extractSystemPrompt([
      {
        role: "system",
        content: "",
        sections: {
          preamble: "You are a coding assistant running inside pi.",
          rules: "<rules>\n- Be concise\n</rules>",
        },
        timestamp: 1,
      },
    ]);
    assert.strictEqual(
      structured,
      "You are a coding assistant running inside pi.\n\n<rules>\n- Be concise\n</rules>"
    );

    const flat = await extractSystemPrompt([
      { role: "system", content: "  Plain pi system prompt  ", timestamp: 1 },
    ]);
    assert.strictEqual(flat, "Plain pi system prompt");

    const empty = await extractSystemPrompt([{ role: "user", content: "hello", timestamp: 1 }]);
    assert.strictEqual(empty, "");
  });
});

describe("streamSimple system prompt dispatch (Unit)", () => {
  async function runStreamWithMock(options: {
    isFreshCascade: boolean;
    messages: any[];
  }) {
    const sentItems: string[] = [];
    const sentConfigs: any[] = [];
    const fakeCascade: any = Object.assign(new EventEmitter(), {
      cascadeId: "fake-sys-cascade",
      state: { status: "idle" },
      dispose() {},
      async cancel() {},
    });

    let scheduled = false;
    const fakeLsConnection: any = Object.assign(new EventEmitter(), {
      generation: 1,
      ensureClient: async () => ({
        lsClient: {
          sendUserCascadeMessage: async (req: any) => {
            sentConfigs.push(req.cascadeConfig);
            sentItems.push(req.items?.[0]?.chunk?.value ?? "");
            if (!scheduled) {
              scheduled = true;
              setTimeout(() => {
                fakeCascade.emit("statusChange", { status: "running" });
                fakeCascade.emit("text", { text: "ok", delta: "ok" });
                fakeCascade.emit("statusChange", { status: "idle" });
              }, 10);
            }
          },
          getCascadeTrajectory: async () => ({ trajectory: { steps: [] } }),
        },
      }),
    });

    const streamSimple = createStreamSimple({
      lsConnection: fakeLsConnection,
      cascadeManager: {
        ensureTurnCascade: async () => ({
          cascade: fakeCascade,
          priorHistory: "",
          isFreshCascade: options.isFreshCascade,
        }),
        recordTurnEnd: async () => {},
      } as any,
      roundTrip: new RoundTrip(),
      modelCatalog: new ModelCatalog(),
    });

    const model = {
      id: "gemini-3.8-flash",
      name: "Gemini 3.8 Flash",
      provider: "antigravity-ls",
      api: "antigravity-ls",
    } as any;

    const stream = streamSimple(model, { messages: options.messages } as any);
    for await (const _ of stream) {
      // drain
    }
    await stream.result();
    return { sentItems, sentConfigs };
  }

  it("sends pi system prompt first and user prompts second+ on a fresh Cascade", async () => {
    const { sentItems } = await runStreamWithMock({
      isFreshCascade: true,
      messages: [
        { role: "system", content: "PI SYSTEM PROMPT" },
        { role: "user", content: "User message 1" },
        { role: "user", content: "User message 2" },
      ],
    });

    assert.deepStrictEqual(sentItems, [
      "PI SYSTEM PROMPT",
      "User message 1",
      "User message 2",
    ]);
  });

  it("sends only user prompts on continuation turns (isFreshCascade = false)", async () => {
    const { sentItems } = await runStreamWithMock({
      isFreshCascade: false,
      messages: [
        { role: "system", content: "PI SYSTEM PROMPT" },
        { role: "user", content: "Turn 1" },
        { role: "assistant", content: [{ type: "text", text: "Reply 1" }] },
        { role: "user", content: "Turn 2" },
      ],
    });

    assert.deepStrictEqual(sentItems, ["Turn 2"]);
  });

  it("omits system prompt when system message is absent even on a fresh Cascade", async () => {
    const { sentItems } = await runStreamWithMock({
      isFreshCascade: true,
      messages: [{ role: "user", content: "Only user prompt" }],
    });

    assert.deepStrictEqual(sentItems, ["Only user prompt"]);
  });
});
