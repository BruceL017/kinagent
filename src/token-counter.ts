/** Token estimation without external dependencies */
import type { Message } from './types.ts';

const CHARS_PER_TOKEN = 4; // Conservative estimate
const MESSAGE_OVERHEAD = 4; // OpenAI message format overhead
const TOOL_CALL_OVERHEAD = 8;

export function estimateTokens(messages: Message[]): number {
  let total = 0;
  for (const msg of messages) {
    total += MESSAGE_OVERHEAD;
    total += Math.ceil(msg.content.length / CHARS_PER_TOKEN);

    if (msg.toolCalls) {
      for (const tc of msg.toolCalls) {
        total += TOOL_CALL_OVERHEAD;
        total += Math.ceil(tc.name.length / CHARS_PER_TOKEN);
        total += Math.ceil(JSON.stringify(tc.arguments).length / CHARS_PER_TOKEN);
      }
    }
  }
  return total;
}

export function estimateContextWindow(model: string): number {
  // Common context window sizes
  if (model.includes('gpt-4o') || model.includes('gpt-4-turbo')) return 128000;
  if (model.includes('claude-3-opus') || model.includes('claude-3-5-sonnet')) return 200000;
  if (model.includes('claude-3-5-haiku')) return 200000;
  if (model.includes('deepseek')) return 64000;
  if (model.includes('qwen')) return 32000;
  if (model.includes('glm')) return 128000;
  if (model.includes('llama') || model.includes('local')) return 8000;
  // Default conservative estimate
  return 128000;
}
