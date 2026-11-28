import { describe, it, afterEach } from "node:test";
import * as assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import * as http from "node:http";
import {
  McpBridgeServer,
  resolveMcpToolTimeoutSeconds,
  DEFAULT_MCP_TOOL_TIMEOUT_SECONDS,
  TOKEN_HEADER,
} from "../../src/tool-bridge/mcp-server.js";
import { RoundTrip } from "../../src/tool-bridge/round-trip.js";

const ENV_KEY = "PI_AGLS_MCP_TIMEOUT_SECONDS";
const originalEnv = process.env[ENV_KEY];

function withEnv(value: string | undefined, fn: () => void) {
  if (value === undefined) {
    delete process.env[ENV_KEY];
  } else {
    process.env[ENV_KEY] = value;
  }
  try {
    fn();
  } finally {
    if (originalEnv === undefined) {
      delete process.env[ENV_KEY];
    } else {
      process.env[ENV_KEY] = originalEnv;
    }
  }
}

describe("MCP tools/call timeout propagation (D-01)", () => {
  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env[ENV_KEY];
    } else {
      process.env[ENV_KEY] = originalEnv;
    }
  });

  it("defaults to 3600s when neither an option nor the environment is set", () => {
    withEnv(undefined, () => {
      assert.strictEqual(resolveMcpToolTimeoutSeconds(), DEFAULT_MCP_TOOL_TIMEOUT_SECONDS);
      assert.strictEqual(DEFAULT_MCP_TOOL_TIMEOUT_SECONDS, 3600);
    });
  });

  it("honours the environment variable when it parses to a positive number", () => {
    withEnv("600", () => {
      assert.strictEqual(resolveMcpToolTimeoutSeconds(), 600);
    });
  });

  it("prefers an explicit option over the environment", () => {
    withEnv("600", () => {
      assert.strictEqual(resolveMcpToolTimeoutSeconds(42), 42);
    });
  });

  it("falls back to the default for non-positive or unparsable values", () => {
    for (const bad of ["0", "-5", "abc", ""]) {
      withEnv(bad, () => {
        assert.strictEqual(resolveMcpToolTimeoutSeconds(), DEFAULT_MCP_TOOL_TIMEOUT_SECONDS, `env="${bad}"`);
      });
    }
    withEnv("120", () => {
      // An unusable explicit value falls through to the environment, not the built-in default.
      assert.strictEqual(resolveMcpToolTimeoutSeconds(0), 120);
      assert.strictEqual(resolveMcpToolTimeoutSeconds(-1), 120);
      assert.strictEqual(resolveMcpToolTimeoutSeconds(Number.NaN), 120);
    });
  });

  it("writes timeoutSeconds into mcp_config.json and self-heals when it drifts", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-timeout-test-"));
    const cfgPath = path.join(tmpDir, "mcp_config.json");
    const roundTrip = new RoundTrip();
    const server = new McpBridgeServer({
      toolsProvider: () => [],
      roundTrip,
      instanceId: "timeout-inst",
      configDirs: [tmpDir],
      toolTimeoutSeconds: 3600,
    });
    await server.start();

    try {
      server.registerInMcpConfig();
      const written = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      assert.strictEqual(written.mcpServers[server.serverName].timeoutSeconds, 3600);

      // A drifted timeout means the LS would fall back to its own 180s default.
      written.mcpServers[server.serverName].timeoutSeconds = 180;
      fs.writeFileSync(cfgPath, JSON.stringify(written, null, 2), "utf8");

      let refreshCount = 0;
      const healed = await server.ensureRegistered({
        refreshMcpServers: async () => {
          refreshCount++;
        },
      });
      assert.strictEqual(healed, true, "a drifted timeoutSeconds must trigger self-healing");
      assert.strictEqual(refreshCount, 1);

      const repaired = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      assert.strictEqual(repaired.mcpServers[server.serverName].timeoutSeconds, 3600);

      // No drift -> no re-registration.
      const healedAgain = await server.ensureRegistered({
        refreshMcpServers: async () => {
          refreshCount++;
        },
      });
      assert.strictEqual(healedAgain, false);
      assert.strictEqual(refreshCount, 1);
    } finally {
      await server.stop();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("MCP tools/call client disconnect handling (D-02)", () => {
  it("rejects the parked call as soon as the client drops the connection", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-disconnect-test-"));
    const roundTrip = new RoundTrip();
    const server = new McpBridgeServer({
      toolsProvider: () => [{ name: "bash", description: "run", parameters: { type: "object" } } as any],
      roundTrip,
      instanceId: "disconnect-inst",
      configDirs: [tmpDir],
    });
    await server.start();

    try {
      // pi never answers this call; only the client-side abort should settle it.
      const parkObserved = new Promise<string>((resolve) => {
        roundTrip.once("park", (p: { callId: string }) => resolve(p.callId));
      });

      const request = http.request({
        host: "127.0.0.1",
        port: server.listeningPort,
        path: "/mcp",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          [TOKEN_HEADER]: server.bridgeToken,
        },
      });
      request.on("error", () => {
        // expected: we destroy the socket ourselves
      });
      request.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "bash", arguments: { command: "sleep 600" } },
        })
      );

      const callId = await parkObserved;
      assert.strictEqual(roundTrip.hasParkedCalls(), true);

      request.destroy();

      // The socket close must propagate into RoundTrip without any tool result arriving.
      const deadline = Date.now() + 2000;
      while (roundTrip.hasParkedCalls() && Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 10));
      }

      assert.strictEqual(
        roundTrip.hasParkedCalls(),
        false,
        `parked call ${callId} must be dropped when the client disconnects`
      );
    } finally {
      await server.stop();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
