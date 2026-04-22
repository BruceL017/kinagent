import { describe, test, expect } from 'bun:test';
import { classifyError, LLMRetryableError, LLMFatalError, withRetry } from '../llm/errors.ts';

describe('Error classification', () => {
  test('429 rate limit is retryable', () => {
    const error = { status: 429, message: 'Rate limited' };
    const result = classifyError(error);
    expect(result).toBeInstanceOf(LLMRetryableError);
  });

  test('5xx errors are retryable', () => {
    const error = { status: 503, message: 'Service unavailable' };
    const result = classifyError(error);
    expect(result).toBeInstanceOf(LLMRetryableError);
  });

  test('401 auth error is fatal', () => {
    const error = { status: 401, message: 'Unauthorized' };
    const result = classifyError(error);
    expect(result).toBeInstanceOf(LLMFatalError);
  });

  test('400 bad request is fatal', () => {
    const error = { status: 400, message: 'Bad request' };
    const result = classifyError(error);
    expect(result).toBeInstanceOf(LLMFatalError);
  });

  test('network errors are retryable', () => {
    const error = { code: 'ECONNRESET', message: 'Connection reset' };
    const result = classifyError(error);
    expect(result).toBeInstanceOf(LLMRetryableError);
  });

  test('timeout errors are retryable', () => {
    const error = { message: 'Request timeout', type: 'timeout' };
    const result = classifyError(error);
    expect(result).toBeInstanceOf(LLMRetryableError);
  });
});

describe('withRetry', () => {
  test('succeeds on first attempt', async () => {
    const fn = () => Promise.resolve('success');
    const result = await withRetry(fn, { maxRetries: 2, baseDelay: 10 });
    expect(result).toBe('success');
  });

  test('retries on retryable error then succeeds', async () => {
    let attempts = 0;
    const fn = () => {
      attempts++;
      if (attempts < 2) {
        return Promise.reject({ status: 503, message: 'Unavailable' });
      }
      return Promise.resolve('success');
    };
    const result = await withRetry(fn, { maxRetries: 2, baseDelay: 10 });
    expect(result).toBe('success');
    expect(attempts).toBe(2);
  });

  test('throws fatal error immediately', async () => {
    let attempts = 0;
    const fn = () => {
      attempts++;
      return Promise.reject({ status: 401, message: 'Unauthorized' });
    };
    await expect(withRetry(fn, { maxRetries: 2, baseDelay: 10 })).rejects.toBeInstanceOf(LLMFatalError);
    expect(attempts).toBe(1);
  });
});
