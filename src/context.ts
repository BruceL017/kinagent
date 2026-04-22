/** Context gathering system - inspired by Claude Code's context.ts */
import { readFileSync, existsSync, readdirSync } from 'fs';
import { resolve, join } from 'path';
import { spawnSync } from 'child_process';

export interface EnvInfo {
  cwd: string;
  isGit: boolean;
  platform: string;
  date: string;
  model: string;
}

export async function getEnvInfo(model: string): Promise<EnvInfo> {
  return {
    cwd: process.cwd(),
    isGit: existsSync(join(process.cwd(), '.git')),
    platform: `${process.platform} ${process.arch}`,
    date: new Date().toLocaleDateString(),
    model,
  };
}

export function getGitStatus(): string | null {
  try {
    if (!existsSync(join(process.cwd(), '.git'))) return null;

    const branch = execGit(['branch', '--show-current']);
    const mainBranch = execGit(['rev-parse', '--abbrev-ref', 'origin/HEAD']).replace('origin/', '');
    const status = execGit(['status', '--short']);
    const log = execGit(['log', '--oneline', '-n', '5']);
    const authorEmail = execGit(['config', 'user.email']);
    const authorLog = authorEmail ? execGit(['log', '--oneline', '-n', '5', '--author', authorEmail]) : '';

    const statusLines = status.split('\n').length;
    const truncatedStatus = statusLines > 200
      ? status.split('\n').slice(0, 200).join('\n') + '\n... (truncated, run "git status" for full output)'
      : status;

    return `Current branch: ${branch}\nMain branch: ${mainBranch}\nStatus:\n${truncatedStatus || '(clean)'}\n\nRecent commits:\n${log}\n\nYour recent commits:\n${authorLog || '(no recent commits)'}`;
  } catch {
    return null;
  }
}

export function getDirectoryStructure(): string | null {
  try {
    const result = listDirectory('.', 2);
    return result || null;
  } catch {
    return null;
  }
}

export function getReadme(): string | null {
  try {
    const paths = ['README.md', 'readme.md', 'Readme.md'];
    for (const p of paths) {
      const full = join(process.cwd(), p);
      if (existsSync(full)) {
        return readFileSync(full, 'utf-8').slice(0, 3000);
      }
    }
    return null;
  } catch {
    return null;
  }
}

export function getClaudeMd(): string | null {
  try {
    const files = findFiles(process.cwd(), 'CLAUDE.md', 3);
    if (files.length === 0) return null;
    return `Additional CLAUDE.md files found:\n${files.map(f => `- ${f}`).join('\n')}`;
  } catch {
    return null;
  }
}

export async function getContext(model: string): Promise<Record<string, string>> {
  const [gitStatus, dirStructure, readme, claudeMd] = await Promise.all([
    Promise.resolve(getGitStatus()),
    Promise.resolve(getDirectoryStructure()),
    Promise.resolve(getReadme()),
    Promise.resolve(getClaudeMd()),
  ]);

  const ctx: Record<string, string> = {};
  if (gitStatus) ctx.gitStatus = gitStatus;
  if (dirStructure) ctx.directoryStructure = dirStructure;
  if (readme) ctx.readme = readme;
  if (claudeMd) ctx.claudeFiles = claudeMd;
  ctx.envInfo = JSON.stringify(await getEnvInfo(model), null, 2);

  return ctx;
}

function execGit(args: string[]): string {
  const result = spawnSync('git', args, { encoding: 'utf-8', cwd: process.cwd() });
  return result.stdout.trim();
}

function listDirectory(dir: string, maxDepth: number, currentDepth = 0): string {
  if (currentDepth >= maxDepth) return '';

  const ignore = new Set(['.git', 'node_modules', '__pycache__', '.venv', 'venv', 'dist', 'build', '.next', '.turbo', 'coverage']);
  const entries: string[] = [];

  try {
    for (const entry of readdirSync(resolve(process.cwd(), dir), { withFileTypes: true })) {
      if (ignore.has(entry.name) || entry.name.startsWith('.')) continue;
      const prefix = '  '.repeat(currentDepth);
      if (entry.isDirectory()) {
        entries.push(`${prefix}📁 ${entry.name}/`);
        if (currentDepth < maxDepth - 1) {
          const sub = listDirectory(join(dir, entry.name), maxDepth, currentDepth + 1);
          if (sub) entries.push(sub);
        }
      } else {
        entries.push(`${prefix}📄 ${entry.name}`);
      }
    }
  } catch {
    return '';
  }

  return entries.join('\n');
}

function findFiles(dir: string, pattern: string, maxDepth: number, currentDepth = 0): string[] {
  if (currentDepth >= maxDepth) return [];
  const results: string[] = [];
  try {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const fullPath = join(dir, entry.name, pattern);
      if (existsSync(fullPath)) results.push(fullPath);
      if (entry.name !== 'node_modules' && !entry.name.startsWith('.')) {
        results.push(...findFiles(join(dir, entry.name), pattern, maxDepth, currentDepth + 1));
      }
    }
  } catch {}
  return results;
}
