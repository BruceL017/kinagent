import { readFileSync, writeFileSync, existsSync } from 'fs';
import type { ToolDefinition } from './types.ts';
import type { ToolResult } from '../types.ts';
import { resolvePathInWorkspace } from '../utils/workspace-path.ts';

export const NotebookReadTool: ToolDefinition = {
  name: 'NotebookRead',
  description: 'Read a Jupyter notebook (.ipynb) file and return its cells',
  isReadOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      notebook_path: { type: 'string', description: 'Path to the .ipynb file' },
    },
    required: ['notebook_path'],
  },
  async call(input, ctx): Promise<ToolResult> {
    let path: string;
    try {
      path = resolvePathInWorkspace(ctx.cwd, String(input.notebook_path || ''));
    } catch (err: any) {
      return { toolCallId: '', name: 'NotebookRead', content: `Error: ${err.message}`, isError: true };
    }
    if (!existsSync(path)) {
      return { toolCallId: '', name: 'NotebookRead', content: `Error: Notebook not found: ${path}`, isError: true };
    }

    try {
      const notebook = JSON.parse(readFileSync(path, 'utf-8'));
      const cells = notebook.cells || [];
      const output = cells.map((cell: any, i: number) => {
        const type = cell.cell_type || 'code';
        const source = Array.isArray(cell.source) ? cell.source.join('') : cell.source;
        const preview = source.slice(0, 200).replace(/\n/g, '\\n');
        return `[${i}] ${type}: ${preview}${source.length > 200 ? '...' : ''}`;
      }).join('\n');

      return {
        toolCallId: '',
        name: 'NotebookRead',
        content: `Notebook has ${cells.length} cells:\n${output}`,
        isError: false,
      };
    } catch (e: any) {
      return { toolCallId: '', name: 'NotebookRead', content: `Error: ${e.message}`, isError: true };
    }
  },
};

export const NotebookEditTool: ToolDefinition = {
  name: 'NotebookEdit',
  description: 'Edit a cell in a Jupyter notebook',
  isReadOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      notebook_path: { type: 'string', description: 'Path to the .ipynb file' },
      cell_number: { type: 'number', description: '0-indexed cell number' },
      new_source: { type: 'string', description: 'New source content' },
      cell_type: { type: 'string', description: 'cell type: code or markdown', enum: ['code', 'markdown'] },
    },
    required: ['notebook_path', 'cell_number', 'new_source'],
  },
  async call(input, ctx): Promise<ToolResult> {
    let path: string;
    try {
      path = resolvePathInWorkspace(ctx.cwd, String(input.notebook_path || ''));
    } catch (err: any) {
      return { toolCallId: '', name: 'NotebookEdit', content: `Error: ${err.message}`, isError: true };
    }
    const cellNumber = Number(input.cell_number || 0);
    const newSource = String(input.new_source || '');
    const cellType = String(input.cell_type || 'code') as 'code' | 'markdown';

    if (!existsSync(path)) {
      return { toolCallId: '', name: 'NotebookEdit', content: `Error: Notebook not found`, isError: true };
    }

    try {
      const notebook = JSON.parse(readFileSync(path, 'utf-8'));
      const cells = notebook.cells || [];
      if (cellNumber < 0 || cellNumber >= cells.length) {
        return { toolCallId: '', name: 'NotebookEdit', content: `Error: Invalid cell number ${cellNumber}`, isError: true };
      }

      cells[cellNumber].source = newSource.split('\n').map((line: string, i: number, arr: string[]) => i === arr.length - 1 ? line : line + '\n');
      cells[cellNumber].cell_type = cellType;
      writeFileSync(path, JSON.stringify(notebook, null, 2));

      return { toolCallId: '', name: 'NotebookEdit', content: `Updated cell ${cellNumber} in ${path}`, isError: false };
    } catch (e: any) {
      return { toolCallId: '', name: 'NotebookEdit', content: `Error: ${e.message}`, isError: true };
    }
  },
};
