import { describe, it } from "node:test";
import * as assert from "node:assert";
import * as fs from "node:fs";
import {
  calculateContextTokens,
  estimateContextTokens,
} from "@earendil-works/pi-ai/utils/estimate";
import { LsConnection } from "../../src/ls-connection.js";
import { McpBridgeServer } from "../../src/tool-bridge/mcp-server.js";
import { RoundTrip } from "../../src/tool-bridge/round-trip.js";
import { ModelCatalog } from "../../src/models.js";
import { CascadeManager } from "../../src/cascade-manager.js";
import { BindingStore } from "../../src/bindings.js";
import { createStreamSimple } from "../../src/provider-stream.js";

const HAS_LS_BINARY = fs.existsSync("/opt/Antigravity/resources/bin/language_server");

describe("Multi-Turn Context Usage Integration (D-01)", { skip: !HAS_LS_BINARY }, () => {
  it("reports monotonic totalTokens including cacheRead across 2+ user turns", async () => {
    const roundTrip = new RoundTrip();
    const bindingStore = BindingStore.inMemory();
    const modelCatalog = new ModelCatalog();

    const mcpServer = new McpBridgeServer({
      toolsProvider: () => [],
      roundTrip,
    });
    await mcpServer.start();

    const lsConnection = new LsConnection({
      mcpServer,
      verbose: false,
    });

    const cascadeManager = new CascadeManager(lsConnection, bindingStore, false);
    const streamSimple = createStreamSimple({
      lsConnection,
      cascadeManager,
      roundTrip,
      modelCatalog,
      mcpServer,
      verbose: false,
    });

    const model = {
      id: "gemini-3.8-flash",
      name: "Gemini 3.8 Flash",
      provider: "antigravity-ls",
      api: "antigravity-ls",
    } as any;

    const sessionId = `test-usage-multi-turn-${Date.now()}`;
    const messages: any[] = [
      {
        role: "system",
        content: "You are a concise assistant. Reply in one short sentence.",
        timestamp: 1,
      },
      {
        role: "user",
        content: [{ type: "text", text: "Remember the codename ORION-7 and say OK." }],
        timestamp: 2,
      },
    ];

    try {
      // Turn 1
      const stream1 = streamSimple(model, { messages } as any, { sessionId });
      for await (const _ of stream1) {
        // drain
      }
      const res1 = await stream1.result();
      assert.strictEqual(res1.stopReason, "stop");
      assert.strictEqual(
        res1.usage.totalTokens,
        res1.usage.input + res1.usage.output + res1.usage.cacheRead + res1.usage.cacheWrite
      );
      assert.ok(calculateContextTokens(res1.usage) > 0, "Turn 1 context tokens must be > 0");

      messages.push(res1);
      messages.push({
        role: "user",
        content: [{ type: "text", text: "What codename did I just give you?" }],
        timestamp: Date.now(),
      });

      // Turn 2
      const stream2 = streamSimple(model, { messages } as any, { sessionId });
      for await (const _ of stream2) {
        // drain
      }
      const res2 = await stream2.result();
      assert.strictEqual(res2.stopReason, "stop");
      assert.strictEqual(
        res2.usage.totalTokens,
        res2.usage.input + res2.usage.output + res2.usage.cacheRead + res2.usage.cacheWrite
      );

      const turn1Context = calculateContextTokens(res1.usage);
      const turn2Context = calculateContextTokens(res2.usage);
      assert.ok(
        turn2Context >= turn1Context,
        `Expected turn 2 context (${turn2Context}) >= turn 1 context (${turn1Context})`
      );

      messages.push(res2);
      const estimate = estimateContextTokens(messages as any);
      assert.strictEqual(estimate.tokens, res2.usage.totalTokens);
    } finally {
      cascadeManager.clearAll();
      await mcpServer.stop();
      await lsConnection.stop();
    }
  });
});
