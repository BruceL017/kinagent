import { afterEach, describe, expect, test } from 'bun:test';
import { getModelConfig } from '../llm/model-config.ts';

const ENV_KEYS = [
  'LLM_PROVIDER',
  'LLM_MODEL',
  'LLM_API_KEY',
  'OPENAI_API_KEY',
  'ANTHROPIC_API_KEY',
  'LLM_BASE_URL',
  'ANTHROPIC_BASE_URL',
  'LLM_MAX_TOKENS',
] as const;

const originalEnv = new Map<string, string | undefined>(
  ENV_KEYS.map(k => [k, process.env[k]])
);

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv.get(key);
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
});

describe('model-config provider compatibility', () => {
  test('defaults to openai-compatible provider', () => {
    process.env.LLM_PROVIDER = '';
    process.env.LLM_MODEL = 'kimi-for-coding';
    process.env.LLM_API_KEY = 'kimi-key';
    process.env.LLM_BASE_URL = 'https://api.kimi.com/coding/v1';

    const cfg = getModelConfig();
    expect(cfg.provider).toBe('openai-compatible');
    expect(cfg.baseURL).toBe('https://api.kimi.com/coding/v1');
    expect(cfg.apiKey).toBe('kimi-key');
  });

  test('uses anthropic-chat provider and anthropic env fallback', () => {
    process.env.LLM_PROVIDER = 'anthropic-chat';
    process.env.LLM_MODEL = 'claude-3-5-sonnet-latest';
    delete process.env.LLM_API_KEY;
    delete process.env.OPENAI_API_KEY;
    process.env.ANTHROPIC_API_KEY = 'ant-key';
    process.env.ANTHROPIC_BASE_URL = 'https://api.anthropic.com';

    const cfg = getModelConfig();
    expect(cfg.provider).toBe('anthropic-chat');
    expect(cfg.apiKey).toBe('ant-key');
    expect(cfg.baseURL).toBe('https://api.anthropic.com');
  });
});
