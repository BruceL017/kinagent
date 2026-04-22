/** Shared types for the Skills Agent */

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: ToolCall[];
  toolCallId?: string;
  isError?: boolean;
  timestamp: number;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
}

export interface ToolResult {
  toolCallId: string;
  name: string;
  content: string;
  isError: boolean;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  isReadOnly: boolean;
  call(input: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}

export interface ToolContext {
  cwd: string;
  allowedTools: Set<string>;
}

export interface Skill {
  name: string;
  description: string;
  path: string;
  version: string;
  userInvocable: boolean;
  content: string;
}

export interface Session {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
}
