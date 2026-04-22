/** AgentTool - Launch sub-agent tasks, inspired by Claude Code's AgentTool */
import type { ToolDefinition } from './types.ts';
import type { ToolResult, Message } from '../types.ts';
import { LLMClient } from '../llm/client.ts';
import { getModelConfig } from '../llm/model-config.ts';
import { PermissionManager } from '../permissions.ts';
import { getToolByName, ALL_TOOLS } from './index.ts';

import { createSession } from '../db/store.ts';
import { getCostSummary } from '../cost-tracker.ts';

export const AgentTool: ToolDefinition = {
  name: 'Agent',
  description: `Launch a sub-agent to perform an independent task. The sub-agent has access to file exploration tools (Bash, LS, FileRead, Glob, Grep) and will return a summary of its findings. Use this when you need to explore a large codebase or perform research while you continue with other tasks.`,
  isReadOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description: 'The task for the agent to perform. Be specific about what you want it to find or do.',
      },
    },
    required: ['prompt'],
  },
  async call(input, ctx): Promise<ToolResult> {
    const prompt = String(input.prompt || '');
    let modelConfig;
    try {
      modelConfig = getModelConfig();
    } catch {
      return { toolCallId: '', name: 'Agent', content: 'Error: No model configured. Set LLM_MODEL environment variable or config.', isError: true };
    }
    const { apiKey, baseURL, model, provider } = modelConfig;

    if (!apiKey) {
      return { toolCallId: '', name: 'Agent', content: 'Error: No API key configured for sub-agent', isError: true };
    }

    // Sub-agent only gets read-only exploration tools
    const explorationTools = ALL_TOOLS.filter(t =>
      ['Bash', 'LS', 'FileRead', 'Glob', 'Grep', 'Think'].includes(t.name)
    );

    const llm = new LLMClient({ apiKey, model, baseURL, provider });
    const session = createSession('Sub-agent: ' + prompt.slice(0, 40));
    new PermissionManager(session); // preload permissions
    const systemPrompt = `You are a research agent. Your task is to explore the codebase and gather information.
You have access to read-only tools only. Do not make any changes.
Be thorough but concise. Return a summary of your findings.`;

    const messages: Message[] = [{
      id: crypto.randomUUID(),
      role: 'user',
      content: prompt,
      timestamp: Date.now(),
    }];

    const maxIterations = 10;
    const toolResults: string[] = [];

    try {
      for (let i = 0; i < maxIterations; i++) {
        const response = await llm.chat(messages, systemPrompt, explorationTools);

        if (response.content) {
          messages.push({
            id: crypto.randomUUID(),
            role: 'assistant',
            content: response.content,
            toolCalls: response.toolCalls.length > 0 ? response.toolCalls : undefined,
            timestamp: Date.now(),
          });
        }

        if (response.toolCalls.length === 0) {
          break;
        }

        for (const tc of response.toolCalls) {
          const tool = getToolByName(tc.name);
          if (!tool) continue;

          // Auto-grant read-only tools for sub-agent
          if (tool.isReadOnly || !toolNeedsPermission(tool, tc.arguments)) {
            const result = await tool.call(tc.arguments, ctx);
            toolResults.push(`${tool.name}: ${result.content.slice(0, 500)}`);
            messages.push({
              id: crypto.randomUUID(),
              role: 'tool',
              content: result.content,
              toolCallId: tc.id,
              timestamp: Date.now(),
            });
          }
        }
      }

      const lastMsg = messages[messages.length - 1];
      const summary = lastMsg?.role === 'assistant' ? lastMsg.content : 'Task completed';
      const result = [
        `## Sub-agent Result`,
        summary,
        '',
        `**Tools used:** ${toolResults.length}`,
        `**Cost:** ${getCostSummary(model)}`,
      ].join('\n');

      return { toolCallId: '', name: 'Agent', content: result, isError: false };
    } catch (e: any) {
      return { toolCallId: '', name: 'Agent', content: `Error: ${e.message}`, isError: true };
    }
  },
};

function toolNeedsPermission(tool: ToolDefinition, input: Record<string, unknown>): boolean {
  if (tool.name === 'Bash') {
    const command = String(input.command || '');
    const safe = ['git status', 'git diff', 'git log', 'git branch', 'ls', 'pwd', 'cat', 'head', 'tail', 'find', 'grep', 'rg'];
    return !safe.some(p => command.trim().startsWith(p));
  }
  return false;
}
