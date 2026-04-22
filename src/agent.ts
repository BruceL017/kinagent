import type { Message, ToolCall, ToolResult } from './types.ts';
import type { Session } from './types.ts';
import { LLMClient, type LLMConfig } from './llm/client.ts';
import { PermissionManager } from './permissions.ts';
import { getToolByName, ALL_TOOLS } from './tools/index.ts';
import { saveMessage } from './db/store.ts';
import { getContext } from './context.ts';
import { getCostSummary } from './cost-tracker.ts';
import { estimateTokens, estimateContextWindow } from './token-counter.ts';
import { getConfigValue } from './config.ts';
import { logger } from './logger.ts';

export interface AgentConfig {
  llm: LLMConfig;
  systemPrompt: string;
  session: Session;
}

export interface AgentEvent {
  type: 'text' | 'tool_use' | 'tool_result' | 'error' | 'done' | 'cost_update' | 'warning' | 'retry';
  content?: string;
  toolCall?: ToolCall;
  toolResult?: ToolResult;
  costSummary?: string;
}

export class Agent {
  private llm: LLMClient;
  private systemPrompt: string;
  private session: Session;
  private permissions: PermissionManager;
  private maxIterations = 20;
  private useStreaming = true;
  private contextCompactThreshold: number;
  private contextWarningThreshold: number;

  constructor(config: AgentConfig) {
    this.llm = new LLMClient(config.llm);
    this.systemPrompt = config.systemPrompt;
    this.session = config.session;
    this.permissions = new PermissionManager(config.session);

    const contextWindow = estimateContextWindow(config.llm.model);
    this.contextCompactThreshold = getConfigValue('contextCompactThreshold', Math.floor(contextWindow * 0.7)) as number;
    this.contextWarningThreshold = getConfigValue('contextWarningThreshold', Math.floor(contextWindow * 0.5)) as number;
  }

  async *run(userPrompt: string): AsyncGenerator<AgentEvent, void> {
    logger.info('Agent run started', { sessionId: this.session.id, model: this.llm['model'] });
    const messages: Message[] = [
      {
        id: crypto.randomUUID(),
        role: 'user',
        content: userPrompt,
        timestamp: Date.now(),
      },
    ];

    saveMessage(this.session.id, messages[0]!);

    const tools = ALL_TOOLS;
    const ctx = { cwd: process.cwd(), allowedTools: new Set<string>() };

    // Auto context is opt-in because it may include sensitive project metadata.
    const autoContextEnabled = getConfigValue('autoContextEnabled', false) as boolean;
    const contextData = autoContextEnabled ? await getContext(this.llm['model']) : {};
    const contextBlock = Object.entries(contextData)
      .map(([k, v]) => `<${k}>\n${v}\n</${k}>`)
      .join('\n\n');
    const fullSystemPrompt = contextBlock
      ? `${this.systemPrompt}\n\n${contextBlock}`
      : this.systemPrompt;

    for (let i = 0; i < this.maxIterations; i++) {
      logger.debug(`Iteration ${i + 1}/${this.maxIterations}`, { sessionId: this.session.id });

      // Check and compact context before each LLM call
      const tokenCount = estimateTokens(messages);
      if (tokenCount > this.contextCompactThreshold) {
        this.compactMessages(messages);
        const newCount = estimateTokens(messages);
        logger.info('Context compacted', { before: tokenCount, after: newCount, sessionId: this.session.id });
        yield {
          type: 'warning',
          content: `Context compacted: ${tokenCount} → ${newCount} tokens`,
        };
      } else if (tokenCount > this.contextWarningThreshold) {
        yield {
          type: 'warning',
          content: `Context warning: ${tokenCount} tokens (threshold: ${this.contextWarningThreshold})`,
        };
      }

      let responseContent = '';
      let responseToolCalls: ToolCall[] = [];
      const _usage = { promptTokens: 0, completionTokens: 0 };

      logger.debug('Calling LLM', { iteration: i + 1, messageCount: messages.length });

      try {
        if (this.useStreaming) {
          for await (const chunk of this.llm.chatStream(messages, fullSystemPrompt, tools)) {
            if (chunk.type === 'text') {
              responseContent += chunk.content;
              yield { type: 'text', content: chunk.content };
            } else if (chunk.type === 'tool_calls') {
              responseToolCalls = chunk.toolCalls;
            } else if (chunk.type === 'done') {
              _usage.promptTokens = chunk.usage.promptTokens;
              _usage.completionTokens = chunk.usage.completionTokens;
            } else if (chunk.type === 'error') {
              yield { type: 'error', content: chunk.message };
              yield { type: 'done' };
              return;
            } else if (chunk.type === 'retry') {
              yield { type: 'retry', content: chunk.message };
            }
          }
        } else {
          const response = await this.llm.chat(messages, fullSystemPrompt, tools);
          responseContent = response.content || '';
          responseToolCalls = response.toolCalls;
          _usage.promptTokens = response.usage.promptTokens;
          _usage.completionTokens = response.usage.completionTokens;
          if (responseContent) yield { type: 'text', content: responseContent };
        }
      } catch (e: any) {
        logger.error('LLM call failed', { error: e.message, iteration: i + 1 });
        yield { type: 'error', content: e.message };
        yield { type: 'done' };
        return;
      }

      const assistantMsg: Message = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: responseContent,
        toolCalls: responseToolCalls.length > 0 ? responseToolCalls : undefined,
        timestamp: Date.now(),
      };
      messages.push(assistantMsg);
      saveMessage(this.session.id, assistantMsg);

      yield { type: 'cost_update', costSummary: getCostSummary(this.llm['model']) };

      if (responseToolCalls.length === 0) {
        logger.info('Agent run completed', { iterations: i + 1, sessionId: this.session.id });
        yield { type: 'done' };
        return;
      }

      // Determine concurrency
      const canConcurrent = responseToolCalls.every(tc => {
        const tool = getToolByName(tc.name);
        return tool?.isReadOnly ?? false;
      });

      // Yield tool_use events
      for (const tc of responseToolCalls) {
        yield { type: 'tool_use', toolCall: tc };
      }

      // Execute tools
      let results: ToolResult[];
      logger.debug('Executing tools', { toolNames: responseToolCalls.map(tc => tc.name), concurrent: canConcurrent });
      if (canConcurrent) {
        results = await Promise.all(
          responseToolCalls.map(tc => this.executeTool(tc, ctx))
        );
      } else {
        results = [];
        for (const tc of responseToolCalls) {
          results.push(await this.executeTool(tc, ctx));
        }
      }

      // Yield results
      for (const result of results) {
        yield { type: 'tool_result', toolResult: result };
      }

      // Add tool results to messages
      for (const result of results) {
        const toolMsg: Message = {
          id: crypto.randomUUID(),
          role: 'tool',
          content: result.content,
          toolCallId: result.toolCallId,
          isError: result.isError,
          timestamp: Date.now(),
        };
        messages.push(toolMsg);
        saveMessage(this.session.id, toolMsg);
      }
    }

    yield { type: 'text', content: '\n(Reached maximum iteration limit)' };
    yield { type: 'done' };
  }

  private compactMessages(messages: Message[]): void {
    const preserveCount = 6; // Keep last 6 messages
    if (messages.length <= preserveCount) return;

    const oldMessages = messages.slice(0, -preserveCount);
    const preserved = messages.slice(-preserveCount);

    // Summarize old messages: collect user intents and tool results
    const userParts: string[] = [];
    for (const msg of oldMessages) {
      if (msg.role === 'user') {
        userParts.push(msg.content.slice(0, 80));
      }
    }

    const summary = userParts.length > 0
      ? `[Context compacted] Earlier topics: ${userParts.join('; ').slice(0, 400)}`
      : '[Context compacted]';

    messages.length = 0;
    messages.push({
      id: crypto.randomUUID(),
      role: 'user',
      content: summary,
      timestamp: Date.now(),
    });
    messages.push(...preserved);
  }

  private async executeTool(toolCall: ToolCall, ctx: { cwd: string; allowedTools: Set<string> }): Promise<ToolResult> {
    const tool = getToolByName(toolCall.name);
    if (!tool) {
      return {
        toolCallId: toolCall.id,
        name: toolCall.name,
        content: `Error: Unknown tool: ${toolCall.name}`,
        isError: true,
      };
    }

    if (!this.permissions.isAllowed(tool, toolCall.arguments)) {
      return {
        toolCallId: toolCall.id,
        name: tool.name,
        content: `Permission denied: ${tool.name} requires user approval. Use /approve to manage permissions.`,
        isError: true,
      };
    }

    try {
      const result = await tool.call(toolCall.arguments, ctx);
      result.toolCallId = toolCall.id;
      result.name = tool.name;
      return result;
    } catch (err: any) {
      return {
        toolCallId: toolCall.id,
        name: tool.name,
        content: `Error: ${err.message}`,
        isError: true,
      };
    }
  }
}
