import { BashTool } from './bash.ts';
import { FileReadTool, FileWriteTool, FileEditTool } from './file.ts';
import { GlobTool, GrepTool, LSTool } from './search.ts';
import { ThinkTool } from './think.ts';
import { NotebookReadTool, NotebookEditTool } from './notebook.ts';
import { MemoryReadTool, MemoryWriteTool } from './memory.ts';
import { AgentTool } from './agent.ts';
import { ArchitectTool } from './architect.ts';
import type { ToolDefinition } from './types.ts';

export const ALL_TOOLS: ToolDefinition[] = [
  BashTool,
  FileReadTool,
  FileWriteTool,
  FileEditTool,
  GlobTool,
  GrepTool,
  LSTool,
  ThinkTool,
  NotebookReadTool,
  NotebookEditTool,
  MemoryReadTool,
  MemoryWriteTool,
  AgentTool,
  ArchitectTool,
];

export function getToolByName(name: string): ToolDefinition | undefined {
  return ALL_TOOLS.find(t => t.name === name);
}

export function getReadOnlyTools(): ToolDefinition[] {
  return ALL_TOOLS.filter(t => t.isReadOnly);
}
