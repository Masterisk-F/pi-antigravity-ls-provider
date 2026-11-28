import { describe, it } from "node:test";
import * as assert from "node:assert";
import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import { spawnSync } from "node:child_process";
import { McpBridgeServer, isProcessAlive } from "../../src/tool-bridge/mcp-server.js";
import { RoundTrip } from "../../src/tool-bridge/round-trip.js";

/** Returns a PID that is guaranteed not to be alive (used to exercise ghost purge). */
function deadPid(): number {
  const child = spawnSync(process.execPath, ["-e", "process.exit(0)"]);
  const pid = child.pid;
  assert.strictEqual(isProcessAlive(pid), false, `spawned child PID ${pid} must be dead`);
  return pid;
}

describe("McpBridgeServer Multi-Instance & Preservation (Unit)", () => {
  it("generates instance-unique serverName containing pid", () => {
    const roundTrip = new RoundTrip();
    const server = new McpBridgeServer({ toolsProvider: () => [], roundTrip });
    assert.strictEqual(server.serverName, `pi-tools-${process.pid}`);
  });

  it("safely adds unique entry and cleans up only its own entry on stop", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-test-"));
    const roundTrip = new RoundTrip();
    const server = new McpBridgeServer({
      toolsProvider: () => [],
      roundTrip,
      configDirs: [tmpDir],
    });
    await server.start();

    const cfgPath = path.join(tmpDir, "mcp_config.json");

    // Existing user config (e.g. Playwright or other tools)
    const initialConfig = {
      mcpServers: {
        "existing-custom-tool": {
          url: "http://127.0.0.1:12345/mcp",
        },
      },
    };
    fs.writeFileSync(cfgPath, JSON.stringify(initialConfig, null, 2), "utf8");

    try {
      server.registerInMcpConfig();

      const updated = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      // 1. Existing tool must still exist
      assert.ok(updated.mcpServers["existing-custom-tool"], "Existing user MCP server must be preserved");
      // 2. Instance-unique tool must be added
      assert.ok(updated.mcpServers[server.serverName], "Instance-unique server entry must be added");
      assert.strictEqual(updated.mcpServers[server.serverName].url, server.serverUrl);

      // Stop server
      await server.stop();

      const afterStop = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
      // 3. Instance-unique entry must be cleanly removed
      assert.strictEqual(afterStop.mcpServers[server.serverName], undefined);
      // 4. Existing tool must remain intact
      assert.ok(afterStop.mcpServers["existing-custom-tool"]);
    } finally {
      await server.stop();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("allows multiple McpBridgeServer instances without key collision", async () => {
    const rt1 = new RoundTrip();
    const rt2 = new RoundTrip();

    const s1 = new McpBridgeServer({ toolsProvider: () => [], roundTrip: rt1 });
    const s2 = new McpBridgeServer({ toolsProvider: () => [], roundTrip: rt2 });

    await s1.start();
    await s2.start();

    // Verify ports are distinct
    assert.notStrictEqual(s1.listeningPort, s2.listeningPort);

    await s1.stop();
    await s2.stop();
  });

  describe("ghost entry purge", () => {
    async function purgeWith(initialServers: Record<string, unknown>) {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-purge-test-"));
      const cfgPath = path.join(tmpDir, "mcp_config.json");
      fs.writeFileSync(cfgPath, JSON.stringify({ mcpServers: initialServers }, null, 2), "utf8");

      const server = new McpBridgeServer({
        toolsProvider: () => [],
        roundTrip: new RoundTrip(),
        configDirs: [tmpDir],
      });

      try {
        server.registerInMcpConfig();
        const updated = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
        return { updated, serverName: server.serverName } as const;
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    }

    it("purges a dead pi-tools-<pid> entry", async () => {
      const pid = deadPid();
      const { updated, serverName } = await purgeWith({
        [`pi-tools-${pid}`]: { url: "http://127.0.0.1:1/mcp" },
      });

      assert.strictEqual(updated.mcpServers[`pi-tools-${pid}`], undefined, "dead ghost must be purged");
      assert.ok(updated.mcpServers[serverName], "own entry must still be registered");
    });

    it("purges a dead pi-tools-p<N>-<pid> entry (irregular legacy naming)", async () => {
      const pid = deadPid();
      const legacyKey = `pi-tools-p1-${pid}`;
      const { updated, serverName } = await purgeWith({
        [legacyKey]: { url: "http://127.0.0.1:1/mcp" },
      });

      assert.strictEqual(updated.mcpServers[legacyKey], undefined, "irregular legacy ghost must be purged");
      assert.ok(updated.mcpServers[serverName], "own entry must still be registered");
    });

    it("keeps a live pi-tools-<pid> entry belonging to another session", async () => {
      const liveKey = `pi-tools-${process.ppid}`;
      assert.strictEqual(isProcessAlive(process.ppid), true, "parent PID must be alive");
      assert.notStrictEqual(liveKey, `pi-tools-${process.pid}`, "must not collide with own entry");

      const { updated } = await purgeWith({ [liveKey]: { url: "http://127.0.0.1:1/mcp" } });

      assert.ok(updated.mcpServers[liveKey], "live entries from other sessions must survive");
    });

    it("preserves non pi-tools entries", async () => {
      const { updated } = await purgeWith({
        "playwright-mcp-chrome": { url: "http://127.0.0.1:2/mcp" },
        "existing-custom-tool": { url: "http://127.0.0.1:3/mcp" },
      });

      assert.ok(updated.mcpServers["playwright-mcp-chrome"]);
      assert.ok(updated.mcpServers["existing-custom-tool"]);
    });

    it("tolerates an empty or malformed config", async () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-purge-corrupt-"));
      const cfgPath = path.join(tmpDir, "mcp_config.json");
      fs.writeFileSync(cfgPath, "not json", "utf8");

      const server = new McpBridgeServer({
        toolsProvider: () => [],
        roundTrip: new RoundTrip(),
        configDirs: [tmpDir],
      });

      try {
        server.registerInMcpConfig();
        const updated = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
        assert.ok(updated.mcpServers[server.serverName], "own entry must be registered over a corrupt config");
      } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });
});
