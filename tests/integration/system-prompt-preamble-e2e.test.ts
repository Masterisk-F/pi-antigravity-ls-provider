import { describe, it } from "node:test";
import * as assert from "node:assert";
import * as fs from "node:fs";
import { LsConnection } from "../../src/ls-connection.js";
import { McpBridgeServer } from "../../src/tool-bridge/mcp-server.js";
import { RoundTrip } from "../../src/tool-bridge/round-trip.js";
import { ModelCatalog } from "../../src/models.js";
import { CascadeManager } from "../../src/cascade-manager.js";
import { BindingStore } from "../../src/bindings.js";
import { createStreamSimple } from "../../src/provider-stream.js";

const HAS_LS_BINARY = fs.existsSync("/opt/Antigravity/resources/bin/language_server");

describe(
  "System prompt builtinName + initial USER_INPUT dispatch with live Antigravity LS (E2E)",
  { skip: !HAS_LS_BINARY, timeout: 120000 },
  () => {
    it("sends builtinName promptSections and dispatches pi system prompt as the first USER_INPUT only on fresh Cascade", async () => {
      const roundTrip = new RoundTrip();
      const bindingStore = BindingStore.inMemory();
      const modelCatalog = new ModelCatalog();

      const mcpServer = new McpBridgeServer({ toolsProvider: () => [], roundTrip });
      await mcpServer.start();

      const lsConnection = new LsConnection({ mcpServer, verbose: false });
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

      const sentPayloads: Array<{ sections: any[]; text: string }> = [];

      try {
        const client = await lsConnection.ensureClient();
        const originalLsClient = client.lsClient;
        const originalSend = originalLsClient.sendUserCascadeMessage.bind(originalLsClient);

        client.lsClient = new Proxy(originalLsClient, {
          get(target, prop, receiver) {
            if (prop === "sendUserCascadeMessage") {
              return async (req: any) => {
                const sections =
                  req?.cascadeConfig?.plannerConfig?.plannerTypeConfig?.value?.promptSections ?? [];
                const text = req?.items?.[0]?.chunk?.value ?? "";
                sentPayloads.push({ sections, text });
                return originalSend(req);
              };
            }
            const value = Reflect.get(target, prop, receiver);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });

        const sessionId = "e2e-system-prompt-rewrite";
        const piSystem = "You are a concise assistant whose secret callsign is SAPPHIRE-77.";
        const user1 = "What is your secret callsign? Reply with only the callsign.";

        // Turn 1: fresh Cascade -> sends [piSystem, user1]
        const s1 = streamSimple(
          model,
          {
            messages: [
              { role: "system", content: piSystem, timestamp: 1 },
              { role: "user", content: user1, timestamp: 2 },
            ],
          } as any,
          { sessionId }
        );
        let text1 = "";
        for await (const ev of s1) {
          if (ev.type === "text_delta") text1 += ev.delta;
        }
        const r1 = await s1.result();
        assert.strictEqual(r1.stopReason, "stop");
        assert.ok(
          text1.includes("SAPPHIRE-77"),
          `live LS must observe pi system prompt callsign SAPPHIRE-77, got: ${text1}`
        );

        assert.strictEqual(sentPayloads.length, 2);
        assert.strictEqual(sentPayloads[0].text, piSystem);
        assert.strictEqual(sentPayloads[1].text, user1);
        assert.deepStrictEqual(
          sentPayloads[0].sections.map((s: any) => s.item),
          [
            { case: "builtinName", value: "identity" },
            { case: "builtinName", value: "artifacts" },
            { case: "builtinName", value: "conversation_transcript" },
            { case: "builtinName", value: "guidelines" },
            { case: "builtinName", value: "communication_style" },
            { case: "builtinName", value: "messaging" },
          ]
        );

        // Turn 2: continuation -> sends only user2 (no duplicate piSystem)
        const user2 = "Reply with only: OK";
        const s2 = streamSimple(
          model,
          {
            messages: [
              { role: "system", content: piSystem, timestamp: 1 },
              { role: "user", content: user1, timestamp: 2 },
              { role: "assistant", content: [{ type: "text", text: text1 }], timestamp: 3 },
              { role: "user", content: user2, timestamp: 4 },
            ],
          } as any,
          { sessionId }
        );
        for await (const _ of s2) {
          // drain
        }
        const r2 = await s2.result();
        assert.strictEqual(r2.stopReason, "stop");

        assert.strictEqual(sentPayloads.length, 3);
        assert.strictEqual(sentPayloads[2].text, user2);
      } finally {
        cascadeManager.disposeAll();
        await mcpServer.stop();
        await lsConnection.stop();
      }
    });
  }
);
