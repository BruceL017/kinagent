/** Unified model configuration - no hardcoded defaults, fully compatible with any LLM */
import { getGlobalConfig } from '../config.ts';

export type LLMProvider = 'openai-compatible' | 'anthropic-chat';

export interface ModelConfig {
  model: string;
  apiKey: string;
  baseURL?: string;
  maxTokens?: number;
  provider: LLMProvider;
}

export const COMMON_MODELS = [
  { name: 'gpt-4o', label: 'OpenAI GPT-4o' },
  { name: 'gpt-4o-mini', label: 'OpenAI GPT-4o Mini' },
  { name: 'claude-3-5-sonnet-latest', label: 'Anthropic Claude 3.5 Sonnet' },
  { name: 'claude-3-5-haiku-latest', label: 'Anthropic Claude 3.5 Haiku' },
  { name: 'deepseek-chat', label: 'DeepSeek V3' },
  { name: 'qwen-max', label: 'Qwen Max (Aliyun)' },
  { name: 'glm-4', label: 'GLM-4 (Zhipu)' },
];

export function getModelConfig(): ModelConfig {
  const provider = parseProvider(process.env.LLM_PROVIDER);
  const apiKey = process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || process.env.ANTHROPIC_API_KEY || '';
  const baseURL = process.env.LLM_BASE_URL || (provider === 'anthropic-chat' ? process.env.ANTHROPIC_BASE_URL : undefined);
  const maxTokens = process.env.LLM_MAX_TOKENS ? Number(process.env.LLM_MAX_TOKENS) : undefined;

  // 1. Environment variable takes highest priority
  let model = process.env.LLM_MODEL;

  // 2. Fall back to saved config
  if (!model) {
    const global = getGlobalConfig();
    model = global.model as string | undefined;
  }

  if (!model) {
    const lines = [
      '❌ No model configured.',
      '',
      'Set one of the following:',
      '  • Environment variable: LLM_MODEL=<model-name>',
      '  • Config file: ~/.kinagent/config.json -> { "model": "..." }',
      '  • Command: /config model <model-name>',
      '',
      'Common models:',
      ...COMMON_MODELS.map(m => `  • ${m.name} — ${m.label}`),
      '',
      'The agent works with OpenAI-compatible APIs and Anthropic chat API.',
      'Examples:',
      '  LLM_MODEL=gpt-4o LLM_API_KEY=sk-xxx bun run start',
      '  LLM_MODEL=kimi-for-coding LLM_BASE_URL=https://api.kimi.com/coding/v1 LLM_API_KEY=xxx bun run start',
      '  LLM_PROVIDER=anthropic-chat LLM_MODEL=claude-3-5-sonnet-latest ANTHROPIC_API_KEY=sk-ant-xxx bun run start',
    ];
    throw new Error(lines.join('\n'));
  }

  return { model, apiKey, baseURL, maxTokens, provider };
}

function parseProvider(value?: string): LLMProvider {
  if (!value) return 'openai-compatible';
  return value.trim().toLowerCase() === 'anthropic-chat' ? 'anthropic-chat' : 'openai-compatible';
}
