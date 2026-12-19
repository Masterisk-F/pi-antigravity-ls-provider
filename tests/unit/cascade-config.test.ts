import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { buildCascadeConfig } from "../../src/cascade-config.js";

const EXPECTED_BUILTIN_SECTIONS = [
  "identity",
  "artifacts",
  "conversation_transcript",
  "guidelines",
  "communication_style",
  "messaging",
];

const EXCLUDED_SECTIONS = [
  "terminal_sandbox",
  "slash_commands",
  "subagents",
  "featured_plugins",
  "mcp_servers",
  "user_rules",
  "skills",
  "user_information",
];

describe("CascadeConfig Builder (Declarative Mixin)", () => {
  test("configures declarativeMixinConfig with builtinName sections and IGNORE resolutionPolicy", () => {
    const config = buildCascadeConfig({
      modelId: 1437,
    });

    const planner = config.plannerConfig;
    assert.equal(planner.noToolExplanation, true);
    assert.equal(planner.noToolSummary, true);
    assert.equal(planner.requestedModel.choice.value, 1437);

    const mixin = planner.plannerTypeConfig;
    assert.equal(mixin.case, "declarativeMixinConfig");

    // Tools whitelist contains only pi-tools
    const tools = mixin.value.tools;
    assert.equal(tools.length, 1);
    assert.equal(tools[0].source.value, "pi-tools");
    assert.equal(tools[0].match.value, ".*");

    // Prompt sections retain only the 6 builtinName sections (no pi_system, no excluded sections)
    const sections = mixin.value.promptSections;
    assert.deepEqual(
      sections.map((s) => s.item),
      EXPECTED_BUILTIN_SECTIONS.map((name) => ({ case: "builtinName", value: name }))
    );

    const names = sections.map((s) => s.item.value);
    for (const excluded of EXCLUDED_SECTIONS) {
      assert.equal(names.includes(excluded), false, `must exclude ${excluded}`);
    }

    assert.deepEqual(mixin.value.resolutionPolicy, {
      unknownComponentPolicy: 1,
      emptyComponentPolicy: 1,
    });
  });

  test("uses the instance-unique MCP server name as the tool provider", () => {
    const config = buildCascadeConfig({
      modelId: 1437,
      mcpServerName: "pi-tools-4321",
    });

    const tools = config.plannerConfig.plannerTypeConfig.value.tools;
    assert.equal(tools[0].source.value, "pi-tools-4321");
  });

  test("appends conversation_history after builtin sections when provided", () => {
    const config = buildCascadeConfig({
      modelId: 1437,
      conversationHistory: "[User]: codename is ZETA-9\n\n[Assistant]: Noted.",
    });

    const sections = config.plannerConfig.plannerTypeConfig.value.promptSections;
    assert.equal(sections.length, EXPECTED_BUILTIN_SECTIONS.length + 1);
    const last = sections[sections.length - 1];
    assert.equal(last.item.case, "custom");
    if (last.item.case === "custom") {
      assert.equal(last.item.value.title, "conversation_history");
      assert.ok(last.item.value.content.includes("ZETA-9"));
      assert.ok(last.item.value.content.includes("conversation history"));
    }
  });

  test("omits the conversation_history section when history is absent or blank", () => {
    for (const conversationHistory of [undefined, "", "   \n\t "]) {
      const config = buildCascadeConfig({
        modelId: 1437,
        conversationHistory,
      });

      const sections = config.plannerConfig.plannerTypeConfig.value.promptSections;
      assert.equal(sections.length, EXPECTED_BUILTIN_SECTIONS.length);
    }
  });

  test("configures modelId and modelName for Gemini 4 Hydrogen (xhigh)", () => {
    const config = buildCascadeConfig({
      modelId: 1528,
      modelName: "gemini-4-hydrogen-xhigh",
    });

    assert.equal(config.plannerConfig.requestedModel.choice.value, 1528);
    assert.equal(config.plannerConfig.modelName, "gemini-4-hydrogen-xhigh");
  });

  test("configures modelId and modelName for Gemini 4 Neon (xhigh)", () => {
    const config = buildCascadeConfig({
      modelId: 1535,
      modelName: "gemini-4-neon-xhigh",
    });

    assert.equal(config.plannerConfig.requestedModel.choice.value, 1535);
    assert.equal(config.plannerConfig.modelName, "gemini-4-neon-xhigh");
  });

  test("configures modelId and modelName for Gemini Helium (xhigh)", () => {
    const config = buildCascadeConfig({
      modelId: 1559,
      modelName: "gemini-helium-xhigh",
    });

    assert.equal(config.plannerConfig.requestedModel.choice.value, 1559);
    assert.equal(config.plannerConfig.modelName, "gemini-helium-xhigh");
  });

  test("configures modelId and modelName for Gemini 4 Carbon (high)", () => {
    const config = buildCascadeConfig({
      modelId: 1427,
      modelName: "gemini-4-carbon-high",
    });

    assert.equal(config.plannerConfig.requestedModel.choice.value, 1427);
    assert.equal(config.plannerConfig.modelName, "gemini-4-carbon-high");
  });
});
