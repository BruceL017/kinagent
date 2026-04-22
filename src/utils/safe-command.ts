const SAFE_SINGLE_COMMANDS = new Set([
  'pwd',
  'ls',
  'tree',
  'date',
  'which',
  'whoami',
  'uname',
  'echo',
  'cat',
  'head',
  'tail',
  'wc',
  'find',
  'grep',
  'rg',
  'fd',
  'tsc',
  'node',
  'python',
  'python3',
  'yarn',
  'pnpm',
  'bun',
  'make',
  'cmake',
  'gradle',
  'mvn',
]);

const SAFE_TWO_TOKEN_PREFIXES = new Set([
  'git status',
  'git diff',
  'git log',
  'git branch',
  'git show',
  'git remote',
  'npm run',
  'npm test',
  'npm lint',
  'npm build',
  'npm start',
  'go test',
  'cargo test',
  'cargo build',
]);

const SHELL_CONTROL_PATTERN = /[;&|`<>]|\$\(|\r|\n/;

export function isSafeCommand(command: string): boolean {
  const trimmed = command.trim();
  if (!trimmed) return false;

  // Any shell control character means the command must go through approval.
  if (SHELL_CONTROL_PATTERN.test(trimmed)) return false;

  const parts = trimmed.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return false;

  const first = parts[0]!;
  const second = parts[1];

  if (second && SAFE_TWO_TOKEN_PREFIXES.has(`${first} ${second}`)) {
    return true;
  }

  return SAFE_SINGLE_COMMANDS.has(first);
}
