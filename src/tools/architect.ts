/** ArchitectTool - Design/architecture analysis tool */
import type { ToolDefinition } from './types.ts';
import type { ToolResult, Message } from '../types.ts';
import { LLMClient } from '../llm/client.ts';
import { getModelConfig } from '../llm/model-config.ts';

import { ALL_TOOLS } from './index.ts';

const EXPLORATION_TOOLS = ['Bash', 'LS', 'FileRead', 'Glob', 'Grep', 'Think'];

export const ArchitectTool: ToolDefinition = {
  name: 'Architect',
  description: `Analyze the codebase architecture and provide design recommendations.
Use this tool when you need to understand high-level code structure, evaluate design patterns, or plan refactoring.
The architect only has read-only file exploration tools.`,
  isReadOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      prompt: {
        type: 'string',
        description: 'The technical request or coding task to analyze',
      },
      context: {
        type: 'string',
        description: 'Optional context from previous conversation',
      },
    },
    required: ['prompt'],
  },
  async call(input, ctx): Promise<ToolResult> {
    const prompt = String(input.prompt || '');
    const contextStr = String(input.context || '');
    let modelConfig;
    try {
      modelConfig = getModelConfig();
    } catch {
      return { toolCallId: '', name: 'Architect', content: 'Error: No model configured. Set LLM_MODEL environment variable or config.', isError: true };
    }
    const { apiKey, baseURL, model, provider } = modelConfig;

    if (!apiKey) {
      return { toolCallId: '', name: 'Architect', content: 'Error: No API key configured', isError: true };
    }

    const explorationTools = ALL_TOOLS.filter(t => EXPLORATION_TOOLS.includes(t.name));
    const llm = new LLMClient({ apiKey, model, baseURL, provider });

    const fullPrompt = contextStr ? `<context>${contextStr}</context>\n\n${prompt}` : prompt;

    const messages: Message[] = [{
      id: crypto.randomUUID(),
      role: 'user',
      content: fullPrompt,
      timestamp: Date.now(),
    }];

    const systemPrompt = `You are an expert software architect. Your task is to analyze codebases and provide design recommendations.
You have access to read-only file exploration tools. Do not make any changes.
Be thorough but concise. Focus on architecture, patterns, and design decisions.`;

    try {
      const response = await llm.chat(messages, systemPrompt, explorationTools);
      let result = response.content || '';

      // If the model made tool calls, execute them and get final response
      if (response.toolCalls.length > 0) {
        for (const tc of response.toolCalls) {
          const tool = explorationTools.find(t => t.name === tc.name);
          if (tool) {
            const tr = await tool.call(tc.arguments, ctx);
            messages.push({
              id: crypto.randomUUID(),
              role: 'tool',
              content: tr.content,
              toolCallId: tc.id,
              timestamp: Date.now(),
            });
          }
        }
        const final = await llm.chat(messages, systemPrompt, explorationTools);
        result = final.content || result;
      }

      return { toolCallId: '', name: 'Architect', content: result, isError: false };
    } catch (e: any) {
      return { toolCallId: '', name: 'Architect', content: `Error: ${e.message}`, isError: true };
    }
  },
};
