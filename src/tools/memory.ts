import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { resolve } from 'path';
import type { ToolDefinition } from './types.ts';
import type { ToolResult } from '../types.ts';

const MEMORY_DIR = `${process.env.HOME}/.kinagent/memory`;

function ensureMemoryDir() {
  if (!existsSync(MEMORY_DIR)) mkdirSync(MEMORY_DIR, { recursive: true });
}

function getMemoryPath(name: string): string {
  return resolve(MEMORY_DIR, `${name}.md`);
}

export const MemoryReadTool: ToolDefinition = {
  name: 'MemoryRead',
  description: 'Read a memory file from the agent\'s memory bank',
  isReadOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      memory_name: { type: 'string', description: 'Name of the memory to read' },
    },
    required: ['memory_name'],
  },
  async call(input, _ctx): Promise<ToolResult> {
    const name = String(input.memory_name || '');
    ensureMemoryDir();
    const path = getMemoryPath(name);

    if (!existsSync(path)) {
      return { toolCallId: '', name: 'MemoryRead', content: `Memory '${name}' not found`, isError: false };
    }

    try {
      const content = readFileSync(path, 'utf-8');
      return { toolCallId: '', name: 'MemoryRead', content, isError: false };
    } catch (e: any) {
      return { toolCallId: '', name: 'MemoryRead', content: `Error: ${e.message}`, isError: true };
    }
  },
};

export const MemoryWriteTool: ToolDefinition = {
  name: 'MemoryWrite',
  description: 'Write or update a memory file in the agent\'s memory bank',
  isReadOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      memory_name: { type: 'string', description: 'Name of the memory' },
      content: { type: 'string', description: 'Content to store' },
    },
    required: ['memory_name', 'content'],
  },
  async call(input, _ctx): Promise<ToolResult> {
    const name = String(input.memory_name || '');
    const content = String(input.content || '');
    ensureMemoryDir();
    const path = getMemoryPath(name);

    try {
      writeFileSync(path, content, 'utf-8');
      return { toolCallId: '', name: 'MemoryWrite', content: `Memory '${name}' saved (${content.length} chars)`, isError: false };
    } catch (e: any) {
      return { toolCallId: '', name: 'MemoryWrite', content: `Error: ${e.message}`, isError: true };
    }
  },
};
