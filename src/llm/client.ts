/** LLM interaction layer with OpenAI-compatible + Anthropic chat support */
import OpenAI from 'openai';
import type { Message, ToolDefinition } from '../types.ts';
import { addCost } from '../cost-tracker.ts';
import { withRetry, LLMRetryableError } from './errors.ts';
import { logger } from '../logger.ts';
import type { LLMProvider } from './model-config.ts';

export interface LLMConfig {
  apiKey: string;
  baseURL?: string;
  model: string;
  maxTokens?: number;
  provider?: LLMProvider;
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

interface AnthropicTextBlock {
  type: 'text';
  text: string;
}

interface AnthropicToolUseBlock {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
}

interface AnthropicToolResultBlock {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
  is_error?: boolean;
}

type AnthropicContentBlock = AnthropicTextBlock | AnthropicToolUseBlock | AnthropicToolResultBlock;

interface AnthropicMessage {
  role: 'user' | 'assistant';
  content: string | AnthropicContentBlock[];
}

const API_TIMEOUT = 60_000; // 60 seconds
const MAX_RETRIES = 3;
const RETRY_BASE_DELAY = 1000;

export class LLMClient {
  private client?: OpenAI;
  private model: string;
  private maxTokens: number;
  private provider: LLMProvider;
  private apiKey: string;
  private baseURL?: string;

  constructor(config: LLMConfig) {
    this.provider = config.provider || 'openai-compatible';
    this.model = config.model;
    this.maxTokens = config.maxTokens || 4000;
    this.apiKey = config.apiKey;
    this.baseURL = config.baseURL;

    if (this.provider === 'openai-compatible') {
      this.client = new OpenAI({
        apiKey: config.apiKey,
        baseURL: config.baseURL,
        timeout: API_TIMEOUT,
        maxRetries: 0, // We handle retries ourselves for better control
      });
    }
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

  toolsToAnthropic(tools: ToolDefinition[]): Array<{ name: string; description: string; input_schema: Record<string, unknown> }> {
    return tools.map(t => ({
      name: t.name,
      description: t.description,
      input_schema: t.inputSchema,
    }));
  }

  async chat(
    messages: Message[],
    systemPrompt: string,
    tools?: ToolDefinition[],
  ): Promise<LLMResponse> {
    if (this.provider === 'anthropic-chat') {
      return this.chatAnthropic(messages, systemPrompt, tools);
    }

    return this.chatOpenAI(messages, systemPrompt, tools);
  }

  async *chatStream(
    messages: Message[],
    systemPrompt: string,
    tools?: ToolDefinition[],
  ): AsyncGenerator<StreamChunk, void> {
    if (this.provider === 'anthropic-chat') {
      // Anthropic path currently uses non-streaming call to keep tool-call handling stable.
      try {
        const response = await this.chatAnthropic(messages, systemPrompt, tools);
        if (response.content) yield { type: 'text', content: response.content };
        if (response.toolCalls.length > 0) yield { type: 'tool_calls', toolCalls: response.toolCalls };
        yield { type: 'done', usage: response.usage };
      } catch (err: any) {
        logger.error('LLM stream failed', { model: this.model, provider: this.provider, error: err.message });
        if (err instanceof LLMRetryableError) {
          yield { type: 'error', message: `Failed after ${MAX_RETRIES} retries: ${err.message}` };
        } else {
          yield { type: 'error', message: err.message };
        }
      }
      return;
    }

    yield* this.chatStreamOpenAI(messages, systemPrompt, tools);
  }

  private async chatOpenAI(
    messages: Message[],
    systemPrompt: string,
    tools?: ToolDefinition[],
  ): Promise<LLMResponse> {
    const client = this.requireOpenAIClient();
    const apiMessages = this.buildMessages(messages, systemPrompt);
    const apiTools = tools ? this.toolsToOpenAI(tools) : undefined;

    return withRetry(
      async () => {
        logger.debug('LLM chat request', { model: this.model, provider: this.provider, messageCount: apiMessages.length });
        const response = await client.chat.completions.create({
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
        logger.info('LLM chat response', {
          model: this.model,
          provider: this.provider,
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          toolCalls: result.toolCalls.length,
        });
        return result;
      },
      {
        maxRetries: MAX_RETRIES,
        baseDelay: RETRY_BASE_DELAY,
      }
    );
  }

  private async chatAnthropic(
    messages: Message[],
    systemPrompt: string,
    tools?: ToolDefinition[],
  ): Promise<LLMResponse> {
    const anthropicMessages = this.buildAnthropicMessages(messages);
    const endpoint = this.getAnthropicEndpoint();

    return withRetry(
      async () => {
        logger.debug('LLM chat request', { model: this.model, provider: this.provider, messageCount: anthropicMessages.length });

        const payload: Record<string, unknown> = {
          model: this.model,
          system: systemPrompt,
          messages: anthropicMessages,
          max_tokens: this.maxTokens,
          temperature: 0.1,
        };

        if (tools && tools.length > 0) {
          payload.tools = this.toolsToAnthropic(tools);
        }

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-api-key': this.apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify(payload),
        });

        const body = await response.json().catch(() => ({}));

        if (!response.ok) {
          const message = (body as any)?.error?.message || (body as any)?.message || `Anthropic API error (${response.status})`;
          const err = new Error(message) as Error & { status?: number };
          err.status = response.status;
          throw err;
        }

        const contentBlocks = Array.isArray((body as any)?.content) ? (body as any).content : [];
        const textParts = contentBlocks
          .filter((b: any) => b?.type === 'text')
          .map((b: any) => String(b.text || ''));

        const toolCalls = contentBlocks
          .filter((b: any) => b?.type === 'tool_use')
          .map((b: any) => ({
            id: String(b.id || crypto.randomUUID()),
            name: String(b.name || ''),
            arguments: (b.input || {}) as Record<string, unknown>,
          }));

        const usage = {
          promptTokens: Number((body as any)?.usage?.input_tokens || 0),
          completionTokens: Number((body as any)?.usage?.output_tokens || 0),
        };

        const result: LLMResponse = {
          content: textParts.join('') || null,
          toolCalls,
          usage,
        };

        addCost(this.model, result.usage.promptTokens, result.usage.completionTokens);
        logger.info('LLM chat response', {
          model: this.model,
          provider: this.provider,
          promptTokens: result.usage.promptTokens,
          completionTokens: result.usage.completionTokens,
          toolCalls: result.toolCalls.length,
        });

        return result;
      },
      {
        maxRetries: MAX_RETRIES,
        baseDelay: RETRY_BASE_DELAY,
      }
    );
  }

  private async *chatStreamOpenAI(
    messages: Message[],
    systemPrompt: string,
    tools?: ToolDefinition[],
  ): AsyncGenerator<StreamChunk, void> {
    const client = this.requireOpenAIClient();
    const apiMessages = this.buildMessages(messages, systemPrompt);
    const apiTools = tools ? this.toolsToOpenAI(tools) : undefined;

    let lastRetryAttempt = 0;

    try {
      const stream = await withRetry(
        async () => {
          logger.debug('LLM stream request', { model: this.model, provider: this.provider, messageCount: apiMessages.length });
          return await client.chat.completions.create({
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
          onRetry: (attempt) => {
            lastRetryAttempt = attempt;
          },
        }
      );

      if (lastRetryAttempt > 0) {
        yield { type: 'retry', attempt: lastRetryAttempt, message: `Retry successful after ${lastRetryAttempt} attempt(s)` };
      }

      let toolCalls: LLMResponse['toolCalls'] = [];
      let usage = { promptTokens: 0, completionTokens: 0 };

      for await (const chunk of stream) {
        const delta = chunk.choices[0]?.delta;
        if (!delta) continue;

        if (delta.content) {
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
      logger.info('LLM stream complete', {
        model: this.model,
        provider: this.provider,
        promptTokens: usage.promptTokens,
        completionTokens: usage.completionTokens,
      });
      yield { type: 'done', usage };
    } catch (err: any) {
      logger.error('LLM stream failed', { model: this.model, provider: this.provider, error: err.message });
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

  private buildAnthropicMessages(messages: Message[]): AnthropicMessage[] {
    const anthropicMessages: AnthropicMessage[] = [];

    for (const msg of messages) {
      if (msg.role === 'user') {
        anthropicMessages.push({ role: 'user', content: msg.content });
        continue;
      }

      if (msg.role === 'assistant') {
        if (msg.toolCalls && msg.toolCalls.length > 0) {
          const blocks: AnthropicContentBlock[] = [];
          if (msg.content?.trim()) {
            blocks.push({ type: 'text', text: msg.content });
          }
          for (const tc of msg.toolCalls) {
            blocks.push({
              type: 'tool_use',
              id: tc.id,
              name: tc.name,
              input: tc.arguments,
            });
          }
          anthropicMessages.push({ role: 'assistant', content: blocks });
        } else {
          anthropicMessages.push({ role: 'assistant', content: msg.content });
        }
        continue;
      }

      if (msg.role === 'tool') {
        if (msg.toolCallId) {
          anthropicMessages.push({
            role: 'user',
            content: [{
              type: 'tool_result',
              tool_use_id: msg.toolCallId,
              content: msg.content,
              is_error: !!msg.isError,
            }],
          });
        } else {
          anthropicMessages.push({ role: 'user', content: msg.content });
        }
      }
    }

    return anthropicMessages;
  }

  private getAnthropicEndpoint(): string {
    const configured = (this.baseURL || 'https://api.anthropic.com').replace(/\/+$/, '');
    const root = configured.endsWith('/v1') ? configured.slice(0, -3) : configured;
    return `${root}/v1/messages`;
  }

  private requireOpenAIClient(): OpenAI {
    if (!this.client) {
      throw new Error('OpenAI client is not initialized for current provider');
    }
    return this.client;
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
