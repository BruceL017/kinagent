/** LLM error classification for retry logic */

export class LLMRetryableError extends Error {
  constructor(message: string, public override readonly cause?: unknown) {
    super(message);
    this.name = 'LLMRetryableError';
  }
}

export class LLMFatalError extends Error {
  constructor(message: string, public override readonly cause?: unknown) {
    super(message);
    this.name = 'LLMFatalError';
  }
}


const RETRYABLE_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'ECONNREFUSED',
  'EPIPE',
  'EAI_AGAIN',
]);

export function classifyError(error: any): LLMRetryableError | LLMFatalError {
  // OpenAI SDK errors
  const status = error?.status || error?.statusCode || error?.response?.status;
  const code = error?.code || error?.cause?.code;
  const type = error?.type || error?.error?.type;

  // Rate limit (429) - always retry
  if (status === 429 || type === 'rate_limit_error') {
    return new LLMRetryableError(`Rate limited: ${error.message}`, error);
  }

  // Server errors (5xx) - retry
  if (status && status >= 500 && status < 600) {
    return new LLMRetryableError(`Server error (${status}): ${error.message}`, error);
  }

  // Network errors - retry
  if (code && RETRYABLE_CODES.has(code)) {
    return new LLMRetryableError(`Network error (${code}): ${error.message}`, error);
  }

  // Timeout - retry
  if (type === 'timeout' || error.message?.includes('timeout')) {
    return new LLMRetryableError(`Timeout: ${error.message}`, error);
  }

  // Authentication errors - fatal
  if (status === 401 || type === 'authentication_error') {
    return new LLMFatalError(`Authentication failed: ${error.message}`, error);
  }

  // Invalid request (4xx) - fatal
  if (status && status >= 400 && status < 500) {
    return new LLMFatalError(`Client error (${status}): ${error.message}`, error);
  }

  // Unknown errors - treat as retryable if they look like network issues
  if (error.message?.includes('fetch') || error.message?.includes('network')) {
    return new LLMRetryableError(`Network issue: ${error.message}`, error);
  }

  // Default to fatal for clarity
  return new LLMFatalError(`LLM API error: ${error.message || String(error)}`, error);
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: { maxRetries?: number; baseDelay?: number; onRetry?: (attempt: number, error: Error) => void } = {}
): Promise<T> {
  const { maxRetries = 3, baseDelay = 1000, onRetry } = options;
  let lastError: Error | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error: any) {
      const classified = classifyError(error);
      lastError = classified;

      if (classified instanceof LLMFatalError || attempt >= maxRetries) {
        throw classified;
      }

      const delay = baseDelay * Math.pow(2, attempt);
      onRetry?.(attempt + 1, classified);
      await sleep(delay);
    }
  }

  throw lastError || new Error('Retry exhausted');
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
