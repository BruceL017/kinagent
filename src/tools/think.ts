import type { ToolDefinition } from './types.ts';
import type { ToolResult } from '../types.ts';

export const ThinkTool: ToolDefinition = {
  name: 'Think',
  description: 'Use this tool to think through complex problems, plan approaches, or reason step-by-step. The thought is logged but not shown to the user.',
  isReadOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      thought: {
        type: 'string',
        description: 'Your detailed thought process',
      },
    },
    required: ['thought'],
  },
  async call(input, _ctx): Promise<ToolResult> {
    const thought = String(input.thought || '');
    return {
      toolCallId: '',
      name: 'Think',
      content: `Thought logged (${thought.length} chars)`,
      isError: false,
    };
  },
};
