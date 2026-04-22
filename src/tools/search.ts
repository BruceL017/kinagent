import { readdirSync, statSync, readFileSync } from 'fs';
import { resolve, relative } from 'path';
import { spawnSync } from 'child_process';
import type { ToolDefinition } from './types.ts';
import type { ToolResult } from '../types.ts';
import { commandExists } from '../utils/command-exists.ts';
import { resolvePathInWorkspace } from '../utils/workspace-path.ts';

// ---------------------------------------------------------------------------
// GlobTool
// ---------------------------------------------------------------------------

export const GlobTool: ToolDefinition = {
  name: 'Glob',
  description: 'Find files matching a glob pattern (e.g. "*.py", "src/**/*.ts")',
  isReadOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Glob pattern' },
      path: { type: 'string', description: 'Directory to search', default: '.' },
    },
    required: ['pattern'],
  },
  async call(input, ctx): Promise<ToolResult> {
    const pattern = String(input.pattern || '');
    let searchPath: string;
    try {
      searchPath = resolvePathInWorkspace(ctx.cwd, String(input.path || '.'));
    } catch (err: any) {
      return { toolCallId: '', name: 'Glob', content: `Error: ${err.message}`, isError: true };
    }

    try {
      let matches: string[];

      if (commandExists('fd')) {
        matches = globWithFd(pattern, searchPath);
      } else if (commandExists('find')) {
        matches = globWithFind(pattern, searchPath);
      } else {
        matches = globWithNode(pattern, searchPath);
      }

      matches.sort();

      if (matches.length === 0) {
        return { toolCallId: '', name: 'Glob', content: `No files matching '${pattern}'`, isError: false };
      }

      const preview = matches.slice(0, 50).join('\n');
      const suffix = matches.length > 50 ? `\n... and ${matches.length - 50} more` : '';
      return { toolCallId: '', name: 'Glob', content: `Found ${matches.length} file(s):\n${preview}${suffix}`, isError: false };
    } catch (err: any) {
      return { toolCallId: '', name: 'Glob', content: `Error: ${err.message}`, isError: true };
    }
  },
};

function globWithFd(pattern: string, searchPath: string): string[] {
  const args = ['--type', 'f'];
  if (!isRegexPattern(pattern)) {
    args.push('--glob', pattern, '.');
  } else {
    args.push(pattern, '.');
  }

  const result = runCommand('fd', args, searchPath);
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(result.stderr?.trim() || `fd exited with status ${result.status ?? 'unknown'}`);
  }

  const output = result.stdout.trim();
  if (!output) return [];

  return output.split('\n').filter(Boolean).map(p => relative(searchPath, resolve(searchPath, p)));
}

function globWithFind(pattern: string, searchPath: string): string[] {
  const result = runCommand('find', [searchPath, '-type', 'f']);
  if (result.status !== 0 && !result.stdout.trim()) {
    throw new Error(result.stderr?.trim() || `find exited with status ${result.status ?? 'unknown'}`);
  }

  const output = result.stdout.trim();
  if (!output) return [];

  return output
    .split('\n')
    .filter(Boolean)
    .map(p => relative(searchPath, p))
    .filter(p => matchGlob(p, pattern));
}

function globWithNode(pattern: string, searchPath: string): string[] {
  const matches: string[] = [];
  const ignoreDirs = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'venv', 'dist', 'build']);

  function walk(dir: string, rel: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const entryRel = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!ignoreDirs.has(entry.name)) walk(resolve(dir, entry.name), entryRel);
      } else {
        if (matchGlob(entry.name, pattern) || matchGlob(entryRel, pattern)) {
          matches.push(entryRel);
        }
      }
    }
  }

  walk(searchPath, '');
  return matches;
}

// ---------------------------------------------------------------------------
// GrepTool
// ---------------------------------------------------------------------------

export const GrepTool: ToolDefinition = {
  name: 'Grep',
  description: 'Search file contents with regular expressions (uses ripgrep when available)',
  isReadOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      pattern: { type: 'string', description: 'Regex pattern' },
      path: { type: 'string', description: 'Directory or file', default: '.' },
      include: { type: 'string', description: 'File glob to include', default: '*' },
    },
    required: ['pattern'],
  },
  async call(input, ctx): Promise<ToolResult> {
    const pattern = String(input.pattern || '');
    let searchPath: string;
    try {
      searchPath = resolvePathInWorkspace(ctx.cwd, String(input.path || '.'));
    } catch (err: any) {
      return { toolCallId: '', name: 'Grep', content: `Error: ${err.message}`, isError: true };
    }
    const include = String(input.include || '*');

    try {
      let matches: string[];

      if (commandExists('rg')) {
        matches = grepWithRg(pattern, searchPath, include);
      } else {
        matches = grepWithNode(pattern, searchPath, include);
      }

      if (matches.length === 0) {
        return { toolCallId: '', name: 'Grep', content: `No matches for '${pattern}'`, isError: false };
      }
      return { toolCallId: '', name: 'Grep', content: matches.join('\n'), isError: false };
    } catch (err: any) {
      return { toolCallId: '', name: 'Grep', content: `Error: ${err.message}`, isError: true };
    }
  },
};

interface RgMatch {
  type: 'match';
  data: {
    path?: { text: string };
    lines?: { text: string };
    line_number?: number;
  };
}

function grepWithRg(pattern: string, searchPath: string, include: string): string[] {
  const matches: string[] = [];
  const maxCount = 100;

  const args = ['--json', '-n', '--max-count', String(maxCount), '-i'];
  if (include !== '*') args.push('-g', include);
  args.push(pattern, searchPath);

  const result = runCommand('rg', args);
  if (result.status !== 0 && result.status !== 1) {
    throw new Error(result.stderr?.trim() || `rg exited with status ${result.status ?? 'unknown'}`);
  }

  const output = result.stdout.trim();
  if (!output) return [];

  for (const line of output.split('\n')) {
    if (!line.trim()) continue;
    try {
      const event = JSON.parse(line) as RgMatch | { type: string };
      if (event.type === 'match') {
        const m = event as RgMatch;
        const path = m.data.path?.text || 'unknown';
        const lineNum = m.data.line_number || 0;
        const text = (m.data.lines?.text || '').replace(/\n$/, '').slice(0, 200);
        matches.push(`${path}:${lineNum}: ${text}`);
      }
    } catch {
      // Skip malformed JSON lines
    }
  }

  return matches;
}

function grepWithNode(pattern: string, searchPath: string, include: string): string[] {
  let regex: RegExp;
  try {
    regex = new RegExp(pattern, 'i');
  } catch (e: any) {
    return [`Invalid regex: ${e.message}`];
  }

  const matches: string[] = [];
  const ignoreDirs = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'venv', 'dist', 'build']);
  const binaryExts = new Set(['.png', '.jpg', '.jpeg', '.gif', '.ico', '.woff', '.woff2', '.ttf', '.eot', '.pdf', '.zip', '.tar', '.gz', '.wasm', '.mp3', '.mp4']);

  function walk(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = resolve(dir, entry.name);
      if (entry.isDirectory()) {
        if (!ignoreDirs.has(entry.name)) walk(fullPath);
      } else if (!binaryExts.has(entry.name.slice(entry.name.lastIndexOf('.')))) {
        if (include !== '*' && !matchGlob(entry.name, include)) continue;
        try {
          const content = readFileSync(fullPath, 'utf-8');
          const lines = content.split('\n');
          const relPath = relative(process.cwd(), fullPath);
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i] ?? '';
            if (regex.test(line)) {
              matches.push(`${relPath}:${i + 1}: ${line.slice(0, 200)}`);
              if (matches.length >= 100) return;
            }
          }
        } catch {}
      }
    }
  }

  try {
    const stat = statSync(searchPath);
    if (stat.isDirectory()) {
      walk(searchPath);
    } else {
      const content = readFileSync(searchPath, 'utf-8');
      const lines = content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i] ?? '';
        if (regex.test(line)) {
          matches.push(`${relative(process.cwd(), searchPath)}:${i + 1}: ${line.slice(0, 200)}`);
        }
      }
    }
  } catch (err: any) {
    return [`Error: ${err.message}`];
  }

  return matches;
}

// ---------------------------------------------------------------------------
// LSTool
// ---------------------------------------------------------------------------

export const LSTool: ToolDefinition = {
  name: 'LS',
  description: 'List directory contents',
  isReadOnly: true,
  inputSchema: {
    type: 'object',
    properties: {
      path: { type: 'string', description: 'Directory path', default: '.' },
    },
    required: [],
  },
  async call(input, ctx): Promise<ToolResult> {
    let dirPath: string;
    try {
      dirPath = resolvePathInWorkspace(ctx.cwd, String(input.path || '.'));
    } catch (err: any) {
      return { toolCallId: '', name: 'LS', content: `Error: ${err.message}`, isError: true };
    }

    try {
      const stat = statSync(dirPath);
      if (!stat.isDirectory()) {
        return { toolCallId: '', name: 'LS', content: `${input.path} is a file (${stat.size} bytes)`, isError: false };
      }

      const entries = readdirSync(dirPath, { withFileTypes: true });
      entries.sort((a, b) => {
        const aDir = a.isDirectory() ? 0 : 1;
        const bDir = b.isDirectory() ? 0 : 1;
        if (aDir !== bDir) return aDir - bDir;
        return a.name.localeCompare(b.name);
      });

      const lines = entries.map(e => {
        const icon = e.isDirectory() ? '📁' : '📄';
        let size = '';
        if (e.isFile()) {
          try {
            const s = statSync(resolve(dirPath, e.name)).size;
            size = s < 1024 ? ` ${s}B` : s < 1024 * 1024 ? ` ${Math.floor(s / 1024)}KB` : ` ${Math.floor(s / (1024 * 1024))}MB`;
          } catch {}
        }
        return `${icon} ${e.name}${size}`;
      });

      return { toolCallId: '', name: 'LS', content: `Contents of ${input.path || '.'}:\n${lines.join('\n')}`, isError: false };
    } catch (err: any) {
      return { toolCallId: '', name: 'LS', content: `Error: ${err.message}`, isError: true };
    }
  },
};

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function isRegexPattern(pattern: string): boolean {
  // Simple heuristic: if it contains regex metacharacters not used in globs
  return /[\^$+|()]/.test(pattern);
}

// Simple glob matching (supports * only)
function matchGlob(filename: string, pattern: string): boolean {
  const parts = pattern.split('*');
  if (parts.length === 1) return filename === pattern;

  let pos = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]!;
    if (part === '') continue;
    const idx = filename.indexOf(part, pos);
    if (idx === -1) return false;
    if (i === 0 && idx !== 0) return false;
    pos = idx + part.length;
  }
  if (parts[parts.length - 1] !== '' && pos !== filename.length) return false;
  return true;
}

function runCommand(command: string, args: string[], cwd?: string) {
  const result = spawnSync(command, args, {
    cwd,
    encoding: 'utf-8',
    maxBuffer: 50 * 1024 * 1024,
  });

  if (result.error) {
    throw result.error;
  }

  return result;
}
