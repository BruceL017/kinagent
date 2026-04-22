/** Bash tool - execute shell commands with PersistentShell support */
import { PersistentShell } from '../shell/persistent.ts';
import type { ToolDefinition } from './types.ts';
import type { ToolResult } from '../types.ts';

const SAFE_COMMANDS = new Set([
  'git status', 'git diff', 'git log', 'git branch', 'git show', 'git remote',
  'pwd', 'ls', 'tree', 'date', 'which', 'whoami', 'uname', 'echo',
  'cat', 'head', 'tail', 'wc', 'find', 'grep', 'rg', 'fd',
  'tsc', 'node', 'python', 'python3',
  'npm run', 'npm test', 'npm lint', 'npm build', 'npm start',
  'yarn', 'pnpm', 'bun', 'go test', 'cargo test', 'cargo build',
  'make', 'cmake', 'gradle', 'mvn',
]);

export const BashTool: ToolDefinition = {
  name: 'Bash',
  description: 'Execute bash commands in a persistent shell. The shell maintains state (cwd, env vars) across calls.',
  isReadOnly: false,
  inputSchema: {
    type: 'object',
    properties: {
      command: {
        type: 'string',
        description: 'The bash command to execute'
      },
      timeout: {
        type: 'number',
        description: 'Timeout in milliseconds (default: 60000)',
        default: 60000
      }
    },
    required: ['command']
  },
  async call(input, _ctx): Promise<ToolResult> {
    const command = String(input.command || '');
    const timeout = Number(input.timeout || 60000);

    // Use PersistentShell for stateful execution
    const shell = PersistentShell.getInstance();

    try {
      const result = await shell.exec(command, timeout);

      let output = result.stdout;
      if (result.stderr) output += `\n\n[stderr]\n${result.stderr}`;

      // Truncate if too long
      const MAX = 10000;
      if (output.length > MAX) {
        output = output.slice(0, MAX / 2) + `\n\n... [${output.length - MAX} chars truncated] ...\n\n` + output.slice(-MAX / 2);
      }

      return {
        toolCallId: '',
        name: 'Bash',
        content: output || '(no output)',
        isError: result.code !== 0,
      };
    } catch (e: any) {
      return {
        toolCallId: '',
        name: 'Bash',
        content: `Error executing command: ${e.message}`,
        isError: true,
      };
    }
  },
};

export function isSafeCommand(command: string): boolean {
  const trimmed = command.trim();
  for (const safe of SAFE_COMMANDS) {
    if (trimmed.startsWith(safe)) return true;
  }
  const dangerous = ['rm -rf /', 'mkfs', 'dd if=', '> /dev/', 'curl | sh', 'wget | sh', ':(){ :|:& };:'];
  for (const d of dangerous) {
    if (trimmed.includes(d)) return false;
  }
  return false;
}
