/**
 * Model catalog for Antigravity LS Provider.
 *
 * Exposes unified models with effort tiers mapped via thinkingLevelMap:
 * - gemini-helium     (effort: low, medium, high, xhigh)
 * - gemini-4-carbon   (effort: low, medium, high)
 * - gemini-4-hydrogen (effort: low, medium, high, xhigh)
 * - gemini-4-neon     (effort: low, medium, high, xhigh)
 * - claude-sonnet-5-5 (effort: low, medium, high)
 * - claude-opus-5-5   (effort: low, medium, high)
 */

export type EffortTier = "low" | "medium" | "high" | "xhigh";

export interface AntigravityModelDefinition {
  id: string;
  name: string;
  type: "chat";
  reasoning: boolean;
  thinkingLevelMap?: {
    off?: null;
    minimal?: string | null;
    low?: string | null;
    medium?: string | null;
    high?: string | null;
    xhigh?: string | null;
    max?: string | null;
  };
  input: ["text"];
  cost: { input: number; output: number; cacheRead: number; cacheWrite: number };
  contextWindow: number;
  maxTokens: number;
  resolveTier: (effort?: string) => { numericId: number; modelName?: string };
}

const THREE_TIER_MAP = {
  off: null,
  minimal: "low",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "high",
  max: "high",
} as const;

const FOUR_TIER_MAP = {
  off: null,
  minimal: "low",
  low: "low",
  medium: "medium",
  high: "high",
  xhigh: "xhigh",
  max: "xhigh",
} as const;

export const ANTIGRAVITY_LS_MODELS: AntigravityModelDefinition[] = [
  {
    id: "gemini-helium",
    name: "Gemini Helium",
    type: "chat",
    reasoning: true,
    thinkingLevelMap: FOUR_TIER_MAP,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 1000000,
    maxTokens: 64000,
    resolveTier: (effort) => {
      const e = normalizeEffort(effort, "high", true);
      const idMap: Record<EffortTier, number> = {
        low: 1558,
        medium: 1557,
        high: 1556,
        xhigh: 1559,
      };
      return {
        numericId: idMap[e],
        modelName: `gemini-helium-${e}`,
      };
    },
  },
  {
    id: "gemini-4-carbon",
    name: "Gemini 4 Carbon",
    type: "chat",
    reasoning: true,
    thinkingLevelMap: THREE_TIER_MAP,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 1000000,
    maxTokens: 64000,
    resolveTier: (effort) => {
      const e = normalizeEffort(effort);
      const idMap: Record<EffortTier, number> = {
        low: 1438,
        medium: 1437,
        high: 1427,
        xhigh: 1427,
      };
      return {
        numericId: idMap[e],
        modelName: `gemini-4-carbon-${e}`,
      };
    },
  },
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    type: "chat",
    reasoning: true,
    thinkingLevelMap: FOUR_TIER_MAP,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 1000000,
    maxTokens: 64000,
    resolveTier: (effort) => {
      const e = normalizeEffort(effort, "high", true);
      const idMap: Record<EffortTier, number> = {
        low: 1527,
        medium: 1526,
        high: 1525,
        xhigh: 1528,
      };
      return {
        numericId: idMap[e],
        modelName: `gemini-4-hydrogen-${e}`,
      };
    },
  },
  {
    id: "gemini-4-neon",
    name: "Gemini 4 Neon",
    type: "chat",
    reasoning: true,
    thinkingLevelMap: FOUR_TIER_MAP,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 1000000,
    maxTokens: 64000,
    resolveTier: (effort) => {
      const e = normalizeEffort(effort, "high", true);
      const idMap: Record<EffortTier, number> = {
        low: 1534,
        medium: 1533,
        high: 1532,
        xhigh: 1535,
      };
      return {
        numericId: idMap[e],
        modelName: `gemini-4-neon-${e}`,
      };
    },
  },
  {
    id: "claude-sonnet-5-5",
    name: "Claude Sonnet 5.5",
    type: "chat",
    reasoning: true,
    thinkingLevelMap: THREE_TIER_MAP,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 200000,
    maxTokens: 64000,
    resolveTier: (effort) => {
      const e = normalizeEffort(effort);
      const idMap: Record<EffortTier, number> = {
        low: 1403,
        medium: 1404,
        high: 1405,
        xhigh: 1405,
      };
      return {
        numericId: idMap[e],
        modelName: `claude-sonnet-5-5-${e}`,
      };
    },
  },
  {
    id: "claude-opus-5-5",
    name: "Claude Opus 5.5",
    type: "chat",
    reasoning: true,
    thinkingLevelMap: THREE_TIER_MAP,
    input: ["text"],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 200000,
    maxTokens: 64000,
    resolveTier: (effort) => {
      const e = normalizeEffort(effort);
      const idMap: Record<EffortTier, number> = {
        low: 1400,
        medium: 1401,
        high: 1402,
        xhigh: 1402,
      };
      return {
        numericId: idMap[e],
        modelName: `claude-opus-5-5-${e}`,
      };
    },
  },
];

function normalizeEffort(
  effort?: string,
  defaultTier: EffortTier = "medium",
  allowXhigh = false
): EffortTier {
  if (!effort) return defaultTier;
  const lower = effort.toLowerCase();
  if (lower === "low" || lower === "minimal") return "low";
  if (lower === "medium") return "medium";
  if (lower === "high") return "high";
  if (lower === "xhigh" || lower === "max") return allowXhigh ? "xhigh" : "high";
  return defaultTier;
}

const MODEL_ALIASES: Record<string, string[]> = {
  "gemini-helium": ["gemini-4-helium"],
  "gemini-4-carbon": ["gemini-carbon"],
};

export class ModelCatalog {
  private modelMap = new Map<string, AntigravityModelDefinition>();

  constructor() {
    for (const m of ANTIGRAVITY_LS_MODELS) {
      const keys = [m.id, ...(MODEL_ALIASES[m.id] ?? [])];
      for (const key of keys) {
        this.modelMap.set(key, m);
        this.modelMap.set(`antigravity-ls/${key}`, m);
        // Legacy underscore aliases
        this.modelMap.set(key.replace(/-/g, "_"), m);
        this.modelMap.set(key.replace(/\./g, "_").replace(/-/g, "_"), m);
      }
    }
  }

  getModels(): AntigravityModelDefinition[] {
    return ANTIGRAVITY_LS_MODELS;
  }

  resolveModel(idOrKey: string, effort?: string): { numericId: number; modelName?: string } {
    const clean = idOrKey.replace(/^antigravity-ls\//, "");
    const found =
      this.modelMap.get(idOrKey) ||
      this.modelMap.get(clean) ||
      this.modelMap.get(clean.toLowerCase());

    if (found) {
      return found.resolveTier(effort);
    }

    // Default to Gemini Helium High
    const fallback = this.modelMap.get("gemini-helium")!;
    return fallback.resolveTier(effort);
  }

  resolveNumericModelId(idOrKey: string, effort?: string): number {
    return this.resolveModel(idOrKey, effort).numericId;
  }
}
