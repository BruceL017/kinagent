import { describe, test, expect } from 'bun:test';
import { estimateTokens, estimateContextWindow } from '../token-counter.ts';
import type { Message } from '../types.ts';

describe('Token counter', () => {
  test('estimates tokens for simple message', () => {
    const messages: Message[] = [{
      id: '1',
      role: 'user',
      content: 'Hello world',
      timestamp: Date.now(),
    }];
    const tokens = estimateTokens(messages);
    expect(tokens).toBeGreaterThan(0);
    expect(tokens).toBeLessThan(100);
  });

  test('estimates more tokens for longer content', () => {
    const short: Message[] = [{ id: '1', role: 'user', content: 'Hi', timestamp: Date.now() }];
    const long: Message[] = [{ id: '1', role: 'user', content: 'a'.repeat(1000), timestamp: Date.now() }];
    expect(estimateTokens(long)).toBeGreaterThan(estimateTokens(short));
  });

  test('counts tool call overhead', () => {
    const withoutTools: Message[] = [{
      id: '1',
      role: 'assistant',
      content: 'result',
      timestamp: Date.now(),
    }];
    const withTools: Message[] = [{
      id: '1',
      role: 'assistant',
      content: 'result',
      toolCalls: [{ id: 'tc1', name: 'Bash', arguments: { command: 'ls' } }],
      timestamp: Date.now(),
    }];
    expect(estimateTokens(withTools)).toBeGreaterThan(estimateTokens(withoutTools));
  });

  test('estimates context window for known models', () => {
    expect(estimateContextWindow('gpt-4o')).toBe(128000);
    expect(estimateContextWindow('claude-3-5-sonnet-latest')).toBe(200000);
    expect(estimateContextWindow('deepseek-chat')).toBe(64000);
    expect(estimateContextWindow('unknown-model')).toBe(128000);
  });
});
