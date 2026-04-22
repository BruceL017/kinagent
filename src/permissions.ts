/** Permission system with command injection detection - inspired by Claude Code */
import type { ToolDefinition } from './tools/types.ts';
import type { Session } from './types.ts';
import { grantPermission, loadPermissions } from './db/store.ts';
import { logger } from './logger.ts';
import { isSafeCommand } from './utils/safe-command.ts';

export class PermissionManager {
  private session: Session;
  private allowed: Set<string>;
  private sessionWriteAllowed = false;
  private sessionBashAllowed = false;

  constructor(session: Session) {
    this.session = session;
    this.allowed = loadPermissions(session.id);
  }

  isAllowed(tool: ToolDefinition, input: Record<string, unknown>): boolean {
    if (tool.isReadOnly) return true;
    if (!toolNeedsPermission(tool, input)) return true;
    if ((tool.name === 'FileWrite' || tool.name === 'FileEdit') && this.sessionWriteAllowed) return true;
    if (tool.name === 'Bash' && this.sessionBashAllowed) return true;

    const key = getPermissionKey(tool, input);
    const allowed = this.allowed.has(key);
    logger.debug('Permission check', { tool: tool.name, key, allowed });
    return allowed;
  }

  grant(tool: ToolDefinition, input: Record<string, unknown>): void {
    const key = getPermissionKey(tool, input);
    this.allowed.add(key);
    grantPermission(this.session.id, key);
    logger.info('Permission granted', { tool: tool.name, key, sessionId: this.session.id });

    if (tool.name === 'FileWrite' || tool.name === 'FileEdit') {
      this.sessionWriteAllowed = true;
    }
    if (tool.name === 'Bash') {
      this.sessionBashAllowed = true;
    }
  }

  grantSessionWrite(): void {
    this.sessionWriteAllowed = true;
  }

  grantSessionBash(): void {
    this.sessionBashAllowed = true;
  }

  getAllowedTools(): string[] {
    return Array.from(this.allowed);
  }
}

function toolNeedsPermission(tool: ToolDefinition, input: Record<string, unknown>): boolean {
  if (tool.name === 'Bash') {
    const command = String(input.command || '');
    return !isSafeCommand(command);
  }
  if (tool.name === 'Think' || tool.name === 'MemoryRead') return false;
  return true;
}

function getPermissionKey(tool: ToolDefinition, input: Record<string, unknown>): string {
  if (tool.name === 'Bash') {
    const cmd = String(input.command || '').trim();
    // Extract command prefix for broader permissions
    const firstWord = cmd.split(' ')[0];
    const secondWord = cmd.split(' ')[1];
    if (firstWord === 'git' && secondWord) {
      return `Bash:git ${secondWord}:*`;
    }
    if (firstWord === 'npm' && secondWord) {
      return `Bash:npm ${secondWord}:*`;
    }
    return `Bash:${cmd}`;
  }
  if (tool.name === 'FileWrite' || tool.name === 'FileEdit') {
    return `${tool.name}:${input.file_path || ''}`;
  }
  return tool.name;
}
