/** Cost tracking system - inspired by Claude Code's cost-tracker.ts */
export interface CostState {
  totalCost: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  apiCallCount: number;
  startTime: number;
}

const state: CostState = {
  totalCost: 0,
  totalInputTokens: 0,
  totalOutputTokens: 0,
  apiCallCount: 0,
  startTime: Date.now(),
};

// Approximate cost per 1M tokens (USD) - extends with user config
const DEFAULT_COST_PER_1M: Record<string, { input: number; output: number }> = {
  'gpt-4o': { input: 2.5, output: 10 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
  'gpt-4-turbo': { input: 10, output: 30 },
  'claude-3-5-sonnet': { input: 3, output: 15 },
  'claude-3-5-sonnet-latest': { input: 3, output: 15 },
  'claude-3-5-haiku': { input: 0.8, output: 4 },
  'claude-3-5-haiku-latest': { input: 0.8, output: 4 },
  'claude-3-opus': { input: 15, output: 75 },
  'deepseek-chat': { input: 0.14, output: 0.28 },
  'qwen-max': { input: 0.5, output: 1.0 },
  'glm-4': { input: 0.5, output: 0.5 },
};

function getRates(model: string): { input: number; output: number } {
  // 1. Environment variable override
  const envInput = process.env.LLM_COST_INPUT ? Number(process.env.LLM_COST_INPUT) : undefined;
  const envOutput = process.env.LLM_COST_OUTPUT ? Number(process.env.LLM_COST_OUTPUT) : undefined;
  if (envInput !== undefined && envOutput !== undefined) {
    return { input: envInput, output: envOutput };
  }

  // 2. Check built-in rates
  const builtIn = DEFAULT_COST_PER_1M[model];
  if (builtIn) return builtIn;

  // 3. Check user-configured rates from config
  try {
    const { getGlobalConfig } = require('./config.ts');
    const customRates = getGlobalConfig().costRates as Record<string, { input: number; output: number }> | undefined;
    if (customRates?.[model]) return customRates[model];
  } catch {}

  // 4. Fallback with warning
  return { input: 2.5, output: 10 };
}

export function addCost(model: string, inputTokens: number, outputTokens: number): void {
  const rates = getRates(model);
  const cost = (inputTokens / 1_000_000) * rates.input + (outputTokens / 1_000_000) * rates.output;

  state.totalCost += cost;
  state.totalInputTokens += inputTokens;
  state.totalOutputTokens += outputTokens;
  state.apiCallCount++;
}

export function getCostState(): CostState {
  return { ...state };
}

export function formatCost(cost: number): string {
  if (cost < 0.01) return `$${cost.toFixed(4)}`;
  if (cost < 1) return `$${cost.toFixed(2)}`;
  return `$${cost.toFixed(2)}`;
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

export function getCostSummary(_model: string): string {
  const wallDuration = Date.now() - state.startTime;
  return [
    `Cost: ${formatCost(state.totalCost)}`,
    `Tokens: ${state.totalInputTokens + state.totalOutputTokens}`,
    `Calls: ${state.apiCallCount}`,
    `Duration: ${formatDuration(wallDuration)}`,
  ].join(' · ');
}

export function resetCostTracker(): void {
  state.totalCost = 0;
  state.totalInputTokens = 0;
  state.totalOutputTokens = 0;
  state.apiCallCount = 0;
  state.startTime = Date.now();
}
