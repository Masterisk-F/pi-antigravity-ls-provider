import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { ModelCatalog } from "../../src/models.js";

describe("ModelCatalog Resolution & Model Isolation", () => {
  const catalog = new ModelCatalog();

  describe("Gemini Helium (Numeric IDs: 1556, 1557, 1558, 1559)", () => {
    test("resolves effort: low / minimal to 1558 and gemini-helium-low", () => {
      const resLow = catalog.resolveModel("gemini-helium", "low");
      assert.equal(resLow.numericId, 1558);
      assert.equal(resLow.modelName, "gemini-helium-low");

      const resMinimal = catalog.resolveModel("gemini-helium", "minimal");
      assert.equal(resMinimal.numericId, 1558);
      assert.equal(resMinimal.modelName, "gemini-helium-low");
    });

    test("resolves effort: medium to 1557 and gemini-helium-medium", () => {
      const res = catalog.resolveModel("gemini-helium", "medium");
      assert.equal(res.numericId, 1557);
      assert.equal(res.modelName, "gemini-helium-medium");
    });

    test("resolves effort: high to 1556 and gemini-helium-high", () => {
      const res = catalog.resolveModel("gemini-helium", "high");
      assert.equal(res.numericId, 1556);
      assert.equal(res.modelName, "gemini-helium-high");
    });

    test("resolves effort: unspecified to 1556 (default: high)", () => {
      const res = catalog.resolveModel("gemini-helium");
      assert.equal(res.numericId, 1556);
      assert.equal(res.modelName, "gemini-helium-high");
    });

    test("resolves effort: xhigh / max to 1559 and gemini-helium-xhigh", () => {
      const resXhigh = catalog.resolveModel("gemini-helium", "xhigh");
      assert.equal(resXhigh.numericId, 1559);
      assert.equal(resXhigh.modelName, "gemini-helium-xhigh");

      const resMax = catalog.resolveModel("gemini-helium", "max");
      assert.equal(resMax.numericId, 1559);
      assert.equal(resMax.modelName, "gemini-helium-xhigh");
    });

    test("resolves with provider prefix antigravity-ls/gemini-helium", () => {
      const res = catalog.resolveModel("antigravity-ls/gemini-helium", "high");
      assert.equal(res.numericId, 1556);
      assert.equal(res.modelName, "gemini-helium-high");
    });

    test("resolves underscore and -4- compatibility aliases for gemini-helium", () => {
      assert.deepEqual(catalog.resolveModel("gemini_helium", "xhigh"), {
        numericId: 1559,
        modelName: "gemini-helium-xhigh",
      });
      assert.deepEqual(catalog.resolveModel("gemini-4-helium", "low"), {
        numericId: 1558,
        modelName: "gemini-helium-low",
      });
      assert.deepEqual(catalog.resolveModel("antigravity-ls/gemini-4-helium", "medium"), {
        numericId: 1557,
        modelName: "gemini-helium-medium",
      });
      assert.deepEqual(catalog.resolveModel("gemini_4_helium", "high"), {
        numericId: 1556,
        modelName: "gemini-helium-high",
      });
    });
  });

  describe("Gemini 4 Carbon (Numeric IDs: 1427, 1437, 1438)", () => {
    test("resolves effort: low / minimal to 1438 and gemini-4-carbon-low", () => {
      const resLow = catalog.resolveModel("gemini-4-carbon", "low");
      assert.equal(resLow.numericId, 1438);
      assert.equal(resLow.modelName, "gemini-4-carbon-low");

      const resMinimal = catalog.resolveModel("gemini-4-carbon", "minimal");
      assert.equal(resMinimal.numericId, 1438);
      assert.equal(resMinimal.modelName, "gemini-4-carbon-low");
    });

    test("resolves effort: medium / unspecified to 1437 and gemini-4-carbon-medium", () => {
      const resMed = catalog.resolveModel("gemini-4-carbon", "medium");
      assert.equal(resMed.numericId, 1437);
      assert.equal(resMed.modelName, "gemini-4-carbon-medium");

      const resDefault = catalog.resolveModel("gemini-4-carbon");
      assert.equal(resDefault.numericId, 1437);
      assert.equal(resDefault.modelName, "gemini-4-carbon-medium");
    });

    test("resolves effort: high / xhigh / max to 1427 and gemini-4-carbon-high", () => {
      const resHigh = catalog.resolveModel("gemini-4-carbon", "high");
      assert.equal(resHigh.numericId, 1427);
      assert.equal(resHigh.modelName, "gemini-4-carbon-high");

      const resXhigh = catalog.resolveModel("gemini-4-carbon", "xhigh");
      assert.equal(resXhigh.numericId, 1427);
      assert.equal(resXhigh.modelName, "gemini-4-carbon-high");

      const resMax = catalog.resolveModel("gemini-4-carbon", "max");
      assert.equal(resMax.numericId, 1427);
      assert.equal(resMax.modelName, "gemini-4-carbon-high");
    });

    test("resolves with provider prefix antigravity-ls/gemini-4-carbon", () => {
      const res = catalog.resolveModel("antigravity-ls/gemini-4-carbon", "medium");
      assert.equal(res.numericId, 1437);
      assert.equal(res.modelName, "gemini-4-carbon-medium");
    });

    test("resolves underscore and non-4 compatibility aliases for gemini-4-carbon", () => {
      assert.deepEqual(catalog.resolveModel("gemini_4_carbon", "high"), {
        numericId: 1427,
        modelName: "gemini-4-carbon-high",
      });
      assert.deepEqual(catalog.resolveModel("gemini-carbon", "low"), {
        numericId: 1438,
        modelName: "gemini-4-carbon-low",
      });
      assert.deepEqual(catalog.resolveModel("antigravity-ls/gemini-carbon", "medium"), {
        numericId: 1437,
        modelName: "gemini-4-carbon-medium",
      });
      assert.deepEqual(catalog.resolveModel("gemini_carbon", "high"), {
        numericId: 1427,
        modelName: "gemini-4-carbon-high",
      });
    });
  });

  describe("Gemini 4 Hydrogen (Numeric IDs: 1525, 1526, 1527, 1528)", () => {
    test("resolves effort: low / minimal to 1527 and gemini-4-hydrogen-low", () => {
      const resLow = catalog.resolveModel("gemini-4-hydrogen", "low");
      assert.equal(resLow.numericId, 1527);
      assert.equal(resLow.modelName, "gemini-4-hydrogen-low");

      const resMinimal = catalog.resolveModel("gemini-4-hydrogen", "minimal");
      assert.equal(resMinimal.numericId, 1527);
      assert.equal(resMinimal.modelName, "gemini-4-hydrogen-low");
    });

    test("resolves effort: medium to 1526 and gemini-4-hydrogen-medium", () => {
      const res = catalog.resolveModel("gemini-4-hydrogen", "medium");
      assert.equal(res.numericId, 1526);
      assert.equal(res.modelName, "gemini-4-hydrogen-medium");
    });

    test("resolves effort: high to 1525 and gemini-4-hydrogen-high", () => {
      const res = catalog.resolveModel("gemini-4-hydrogen", "high");
      assert.equal(res.numericId, 1525);
      assert.equal(res.modelName, "gemini-4-hydrogen-high");
    });

    test("resolves effort: unspecified to 1525 (default: high)", () => {
      const res = catalog.resolveModel("gemini-4-hydrogen");
      assert.equal(res.numericId, 1525);
      assert.equal(res.modelName, "gemini-4-hydrogen-high");
    });

    test("resolves effort: xhigh / max to 1528 and gemini-4-hydrogen-xhigh", () => {
      const resXhigh = catalog.resolveModel("gemini-4-hydrogen", "xhigh");
      assert.equal(resXhigh.numericId, 1528);
      assert.equal(resXhigh.modelName, "gemini-4-hydrogen-xhigh");

      const resMax = catalog.resolveModel("gemini-4-hydrogen", "max");
      assert.equal(resMax.numericId, 1528);
      assert.equal(resMax.modelName, "gemini-4-hydrogen-xhigh");
    });

    test("resolves with provider prefix antigravity-ls/gemini-4-hydrogen", () => {
      const res = catalog.resolveModel("antigravity-ls/gemini-4-hydrogen", "high");
      assert.equal(res.numericId, 1525);
      assert.equal(res.modelName, "gemini-4-hydrogen-high");
    });

    test("resolves legacy underscore alias gemini_4_hydrogen", () => {
      const res = catalog.resolveModel("gemini_4_hydrogen", "xhigh");
      assert.equal(res.numericId, 1528);
      assert.equal(res.modelName, "gemini-4-hydrogen-xhigh");
    });
  });

  describe("Gemini 4 Neon (Numeric IDs: 1532, 1533, 1534, 1535)", () => {
    test("resolves effort: low / minimal to 1534 and gemini-4-neon-low", () => {
      const resLow = catalog.resolveModel("gemini-4-neon", "low");
      assert.equal(resLow.numericId, 1534);
      assert.equal(resLow.modelName, "gemini-4-neon-low");

      const resMinimal = catalog.resolveModel("gemini-4-neon", "minimal");
      assert.equal(resMinimal.numericId, 1534);
      assert.equal(resMinimal.modelName, "gemini-4-neon-low");
    });

    test("resolves effort: medium to 1533 and gemini-4-neon-medium", () => {
      const res = catalog.resolveModel("gemini-4-neon", "medium");
      assert.equal(res.numericId, 1533);
      assert.equal(res.modelName, "gemini-4-neon-medium");
    });

    test("resolves effort: high to 1532 and gemini-4-neon-high", () => {
      const res = catalog.resolveModel("gemini-4-neon", "high");
      assert.equal(res.numericId, 1532);
      assert.equal(res.modelName, "gemini-4-neon-high");
    });

    test("resolves effort: unspecified to 1532 (default: high)", () => {
      const res = catalog.resolveModel("gemini-4-neon");
      assert.equal(res.numericId, 1532);
      assert.equal(res.modelName, "gemini-4-neon-high");
    });

    test("resolves effort: xhigh / max to 1535 and gemini-4-neon-xhigh", () => {
      const resXhigh = catalog.resolveModel("gemini-4-neon", "xhigh");
      assert.equal(resXhigh.numericId, 1535);
      assert.equal(resXhigh.modelName, "gemini-4-neon-xhigh");

      const resMax = catalog.resolveModel("gemini-4-neon", "max");
      assert.equal(resMax.numericId, 1535);
      assert.equal(resMax.modelName, "gemini-4-neon-xhigh");
    });

    test("resolves with provider prefix antigravity-ls/gemini-4-neon", () => {
      const res = catalog.resolveModel("antigravity-ls/gemini-4-neon", "high");
      assert.equal(res.numericId, 1532);
      assert.equal(res.modelName, "gemini-4-neon-high");
    });

    test("resolves legacy underscore alias gemini_4_neon", () => {
      const res = catalog.resolveModel("gemini_4_neon", "xhigh");
      assert.equal(res.numericId, 1535);
      assert.equal(res.modelName, "gemini-4-neon-xhigh");
    });
  });

  describe("Strict Model Separation (Gemini Helium vs Gemini 4 Carbon vs Gemini 4 Hydrogen vs Gemini 4 Neon)", () => {
    test("helium, carbon, hydrogen, and neon must never share the same numericId or modelName prefix", () => {
      for (const effort of ["low", "medium", "high", "xhigh"]) {
        const helium = catalog.resolveModel("gemini-helium", effort);
        const carbon = catalog.resolveModel("gemini-4-carbon", effort);
        const hydrogen = catalog.resolveModel("gemini-4-hydrogen", effort);
        const neon = catalog.resolveModel("gemini-4-neon", effort);

        const ids = [helium.numericId, carbon.numericId, hydrogen.numericId, neon.numericId];
        assert.equal(
          new Set(ids).size,
          ids.length,
          `numericIds must all differ for effort ${effort}: ${ids.join(", ")}`
        );

        assert.ok(helium.modelName?.startsWith("gemini-helium-"));
        assert.ok(carbon.modelName?.startsWith("gemini-4-carbon-"));
        assert.ok(hydrogen.modelName?.startsWith("gemini-4-hydrogen-"));
        assert.ok(neon.modelName?.startsWith("gemini-4-neon-"));
      }
    });
  });

  describe("Claude Models Regression", () => {
    test("resolves claude-sonnet-5-5 correctly across tiers", () => {
      assert.deepEqual(catalog.resolveModel("claude-sonnet-5-5", "low"), {
        numericId: 1403,
        modelName: "claude-sonnet-5-5-low",
      });
      assert.deepEqual(catalog.resolveModel("claude-sonnet-5-5", "medium"), {
        numericId: 1404,
        modelName: "claude-sonnet-5-5-medium",
      });
      assert.deepEqual(catalog.resolveModel("claude-sonnet-5-5", "high"), {
        numericId: 1405,
        modelName: "claude-sonnet-5-5-high",
      });
    });

    test("resolves claude-opus-5-5 correctly across tiers", () => {
      assert.deepEqual(catalog.resolveModel("claude-opus-5-5", "low"), {
        numericId: 1400,
        modelName: "claude-opus-5-5-low",
      });
      assert.deepEqual(catalog.resolveModel("claude-opus-5-5", "medium"), {
        numericId: 1401,
        modelName: "claude-opus-5-5-medium",
      });
      assert.deepEqual(catalog.resolveModel("claude-opus-5-5", "high"), {
        numericId: 1402,
        modelName: "claude-opus-5-5-high",
      });
    });
  });

  describe("Catalog Inventory & Retired Models Removal", () => {
    test("exposes 6 active models and excludes retired models", () => {
      const ids = catalog.getModels().map((m) => m.id);
      assert.deepEqual(ids, [
        "gemini-helium",
        "gemini-4-carbon",
        "gemini-4-hydrogen",
        "gemini-4-neon",
        "claude-sonnet-5-5",
        "claude-opus-5-5",
      ]);

      assert.equal(ids.includes("gemini-3.8-flash"), false);
      assert.equal(ids.includes("gemini-4-argon"), false);
      assert.equal(ids.includes("gpt-oss-120b"), false);
    });
  });

  describe("Fallback Behavior", () => {
    test("falls back to Gemini Helium High for unknown and retired model IDs", () => {
      const resUnknown = catalog.resolveModel("unknown-model-xyz");
      assert.equal(resUnknown.numericId, 1556);
      assert.equal(resUnknown.modelName, "gemini-helium-high");

      for (const retired of ["gemini-3.8-flash", "gemini-4-argon", "gpt-oss-120b"]) {
        const resRetired = catalog.resolveModel(retired);
        assert.equal(resRetired.numericId, 1556);
        assert.equal(resRetired.modelName, "gemini-helium-high");
      }

      const resWithEffort = catalog.resolveModel("gemini-3.8-flash", "low");
      assert.equal(resWithEffort.numericId, 1558);
      assert.equal(resWithEffort.modelName, "gemini-helium-low");
    });
  });
});
