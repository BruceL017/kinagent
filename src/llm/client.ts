/** LLM interaction layer with streaming, retry, and timeout support */
import OpenAI from 'openai';
import type { Message, ToolDefinition } from '../types.ts';
import { addCost } from '../cost-tracker.ts';
import { withRetry, LLMRetryableError } from './errors.ts';
import { logger } from '../logger.ts';

export interface LLMConfig {
  apiKey: string;
  baseURL?: string;
  model: string;
  maxTokens?: number;
}

export interface LLMResponse {
  content: string | null;
  toolCalls: Array<{
    id: string;
    name: string;
    arguments: Record<string, unknown>;
  }>;
  usage: {
    promptTokens: number;
    completionTokens: number;
  };
}

export type StreamChunk =
  | { type: 'text'; content: string }
  | { type: 'tool_calls'; toolCalls: LLMResponse['toolCalls'] }
  | { type: 'done'; usage: LLMResponse['usage'] }
  | { type: 'error'; message: string }
  | { type: 'retry'; attempt: number; message: string };

const API_TIMEOUT = 60_000; // 60 seconds
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY = 1000;

export class LLMClient {
  private client: OpenAI;
  private model: string;
  private maxTokens: number;

  constructor(config: LLMConfig) {
    this.client = new OpenAI({
      apiKey: config.apiKey,
      baseURL: config.baseURL,
      timeout: API_TIMEOUT,
      maxRetries: 0, // We handle retries ourselves for better control
    });
    this.model = config.model;
    this.maxTokens = config.maxTokens || 4000;
  }

  toolsToOpenAI(tools: ToolDefinition[]): OpenAI.Chat.Completions.ChatCompletionTool[] {
    return tools.map(t => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema,
      },
    }));
  }

  async chat(
    messages: Message[],
    systemPrompt: string,
    tools?: ToolDefinition[],
  ): Promise<LLMResponse> {
    const apiMessages = this.buildMessages(messages, systemPrompt);
    const apiTools = tools ? this.toolsToOpenAI(tools) : undefined;

    return withRetry(
      async () => {
        logger.debug('LLM chat request', { model: this.model, messageCount: apiMessages.length });
        const response = await this.client.chat.completions.create({
          model: this.model,
          messages: apiMessages,
          tools: apiTools,
          tool_choice: apiTools ? 'auto' : undefined,
          max_tokens: this.maxTokens,
          temperature: 0.1,
        });

        const choice = response.choices[0]!;
        const message = choice.message;

        const result: LLMResponse = {
          content: message.content,
          toolCalls: [],
          usage: {
            promptTokens: response.usage?.prompt_tokens || 0,
            completionTokens: response.usage?.completion_tokens || 0,
          },
        };

        if (message.tool_calls) {
          result.toolCalls = message.tool_calls.map(tc => ({
            id: tc.id,
            name: tc.function.name,
            arguments: JSON.parse(tc.function.arguments),
          }));
        }

        addCost(this.model, result.usage.promptTokens, result.usage.completionTokens);
        logger.info('LLM chat response', { model: this.model, promptTokens: result.usage.promptTokens, completionTokens: result.usage.completionTokens, toolCalls: result.toolCalls.length });
        return result;
      },
      {
        maxRetries: MAX_RETRIES,
        baseDelay: RETRY_BASE_DELAY,
      }
    );
  }

  async *chatStream(
    messages: Message[],
    systemPrompt: string,
    tools?: ToolDefinition[],
  ): AsyncGenerator<StreamChunk, void> {
    const apiMessages = this.buildMessages(messages, systemPrompt);
    const apiTools = tools ? this.toolsToOpenAI(tools) : undefined;

    let lastRetryAttempt = 0;

    try {
      const stream = await withRetry(
        async () => {
        logger.debug('LLM stream request', { model: this.model, messageCount: apiMessages.length });
        return await this.client.chat.completions.create({
            model: this.model,
            messages: apiMessages,
            tools: apiTools,
            tool_choice: apiTools ? 'auto' : undefined,
            max_tokens: this.maxTokens,
            temperature: 0.1,
            stream: true,
          });
        },
        {
          maxRetries: MAX_RETRIES,
          baseDelay: RETRY_BASE_DELAY,
          onRetry: (attempt, _error) => {
            lastRetryAttempt = attempt;
          },
        }
      );

      if (lastRetryAttempt > 0) {
        yield { type: 'retry', attempt: lastRetryAttempt, message: `Retry successful after ${lastRetryAttempt} attempt(s)` };
      }

      let buffer = '';
      let toolCalls: LLMResponse['toolCalls'] = [];
      let usage = { promptTokens: 0, completionTokens: 0 };

      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
          buffer += delta.content;
          yield { type: 'text', content: delta.content };
        }

        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const existing = toolCalls.find(t => t.id === tc.id);
            if (existing) {
              if (tc.function?.name) existing.name += tc.function.name;
              if (tc.function?.arguments) {
                existing.arguments = this.accumulateArguments(existing.arguments, tc.function.arguments);
              }
            } else if (tc.id && tc.function?.name) {
              toolCalls.push({
                id: tc.id,
                name: tc.function.name,
                arguments: tc.function.arguments ? JSON.parse(tc.function.arguments) : {},
              });
            }
          }
        }

        if (chunk.usage) {
          usage.promptTokens = chunk.usage.prompt_tokens || 0;
          usage.completionTokens = chunk.usage.completion_tokens || 0;
        }
      }

      if (toolCalls.length > 0) {
        toolCalls = toolCalls.map(tc => ({
          ...tc,
          arguments: typeof tc.arguments === 'string' ? JSON.parse(tc.arguments) : tc.arguments,
        }));
        yield { type: 'tool_calls', toolCalls };
      }

      addCost(this.model, usage.promptTokens, usage.completionTokens);
      logger.info('LLM stream complete', { model: this.model, promptTokens: usage.promptTokens, completionTokens: usage.completionTokens });
      yield { type: 'done', usage };
    } catch (err: any) {
      logger.error('LLM stream failed', { model: this.model, error: err.message });
      if (err instanceof LLMRetryableError) {
        yield { type: 'error', message: `Failed after ${MAX_RETRIES} retries: ${err.message}` };
      } else {
        yield { type: 'error', message: err.message };
      }
    }
  }

  private buildMessages(
    messages: Message[],
    systemPrompt: string,
  ): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
    const apiMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
    ];

    for (const msg of messages) {
      if (msg.role === 'tool') {
        apiMessages.push({
          role: 'tool',
          tool_call_id: msg.toolCallId || '',
          content: msg.content,
        });
      } else if (msg.role === 'assistant' && msg.toolCalls) {
        apiMessages.push({
          role: 'assistant',
          content: msg.content || null,
          tool_calls: msg.toolCalls.map(tc => ({
            id: tc.id,
            type: 'function',
            function: {
              name: tc.name,
              arguments: JSON.stringify(tc.arguments),
            },
          })),
        });
      } else {
        apiMessages.push({
          role: msg.role,
          content: msg.content,
        });
      }
    }

    return apiMessages;
  }

  private accumulateArguments(
    current: Record<string, unknown>,
    delta: string,
  ): Record<string, unknown> {
    try {
      const parsed = JSON.parse(delta);
      return { ...current, ...parsed };
    } catch {
      return current;
    }
  }
}
