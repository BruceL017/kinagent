import { readFileSync, writeFileSync, existsSync, statSync, mkdirSync } from 'fs';
import { dirname } from 'path';
import type { ToolDefinition } from './types.ts';
import type { ToolResult } from '../types.ts';
import { resolvePathInWorkspace } from '../utils/workspace-path.ts';

export const FileReadTool: ToolDefinition = {
  name: 'FileRead',
  description: 'Read the contents of a file with optional line offset and limit',
  isReadOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      file_path: { type: 'string', description: 'Path to the file' },
      offset: { type: 'number', description: 'Line offset (1-indexed)', default: 1 },
      limit: { type: 'number', description: 'Max lines to read', default: 100 },
    },
    required: ['file_path'],
  },
  async call(input, ctx): Promise<ToolResult> {
    const filePath = String(input.file_path || '');
    const offset = Math.max(1, Number(input.offset || 1));
    const limit = Math.max(1, Number(input.limit || 100));

    let fullPath: string;
    try {
      fullPath = resolvePathInWorkspace(ctx.cwd, filePath);
    } catch (err: any) {
      return { toolCallId: '', name: 'FileRead', content: `Error: ${err.message}`, isError: true };
    }
    
    if (!existsSync(fullPath)) {
      return { toolCallId: '', name: 'FileRead', content: `Error: File not found: ${filePath}`, isError: true };
    }
    
    const stat = statSync(fullPath);
    if (!stat.isFile()) {
      return { toolCallId: '', name: 'FileRead', content: `Error: Not a file: ${filePath}`, isError: true };
    }
    
    const content = readFileSync(fullPath, 'utf-8');
    const lines = content.split('\n');
    const start = offset - 1;
    const end = Math.min(lines.length, start + limit);
    const selected = lines.slice(start, end);
    
    const numbered = selected.map((line, i) => `${String(start + i + 1).padStart(4)} | ${line}`);
    let result = numbered.join('\n');
    
    if (lines.length > limit) {
      result = `[Lines ${start + 1}-${end} of ${lines.length}]\n${result}`;
    }
    
    return { toolCallId: '', name: 'FileRead', content: result, isError: false };
  },
};

export const FileWriteTool: ToolDefinition = {
  name: 'FileWrite',
  description: 'Write content to a file (creates or overwrites)',
  isReadOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      file_path: { type: 'string', description: 'Path to the file' },
      content: { type: 'string', description: 'Content to write' },
    },
    required: ['file_path', 'content'],
  },
  async call(input, ctx): Promise<ToolResult> {
    const filePath = String(input.file_path || '');
    const content = String(input.content || '');

    let fullPath: string;
    try {
      fullPath = resolvePathInWorkspace(ctx.cwd, filePath);
    } catch (err: any) {
      return { toolCallId: '', name: 'FileWrite', content: `Error: ${err.message}`, isError: true };
    }
    
    try {
      mkdirSync(dirname(fullPath), { recursive: true });
      const existed = existsSync(fullPath);
      writeFileSync(fullPath, content, 'utf-8');
      
      return {
        toolCallId: '',
        name: 'FileWrite',
        content: `${existed ? 'Updated' : 'Created'} ${filePath} (${content.length} chars)`,
        isError: false,
      };
    } catch (err: any) {
      return { toolCallId: '', name: 'FileWrite', content: `Error: ${err.message}`, isError: true };
    }
  },
};

export const FileEditTool: ToolDefinition = {
  name: 'FileEdit',
  description: 'Edit a file by replacing all occurrences of old_string with new_string',
  isReadOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      file_path: { type: 'string', description: 'Path to the file' },
      old_string: { type: 'string', description: 'String to replace' },
      new_string: { type: 'string', description: 'Replacement string' },
    },
    required: ['file_path', 'old_string', 'new_string'],
  },
  async call(input, ctx): Promise<ToolResult> {
    const filePath = String(input.file_path || '');
    const oldStr = String(input.old_string || '');
    const newStr = String(input.new_string || '');

    let fullPath: string;
    try {
      fullPath = resolvePathInWorkspace(ctx.cwd, filePath);
    } catch (err: any) {
      return { toolCallId: '', name: 'FileEdit', content: `Error: ${err.message}`, isError: true };
    }
    
    if (!existsSync(fullPath)) {
      return { toolCallId: '', name: 'FileEdit', content: `Error: File not found: ${filePath}`, isError: true };
    }
    
    const content = readFileSync(fullPath, 'utf-8');
    
    if (!content.includes(oldStr)) {
      return { toolCallId: '', name: 'FileEdit', content: `Error: old_string not found in file`, isError: true };
    }
    
    const newContent = content.split(oldStr).join(newStr);
    writeFileSync(fullPath, newContent, 'utf-8');
    
    const count = (content.match(new RegExp(oldStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
    
    return {
      toolCallId: '',
      name: 'FileEdit',
      content: `Replaced ${count} occurrence(s) in ${filePath}`,
      isError: false,
    };
  },
};
