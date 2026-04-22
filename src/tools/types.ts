import type { ToolResult } from '../types.ts';

export interface ToolContext {
  cwd: string;
  allowedTools: Set<string>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  isReadOnly: boolean;
  call(input: Record<string, unknown>, ctx: ToolContext): Promise<ToolResult>;
}
