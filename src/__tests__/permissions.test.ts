import { describe, test, expect } from 'bun:test';
import { PermissionManager } from '../permissions.ts';
import type { ToolDefinition } from '../tools/types.ts';
import type { Session } from '../types.ts';

const mockSession: Session = {
  id: `test-session-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  name: 'Test',
  createdAt: Date.now(),
  updatedAt: Date.now(),
};

const bashTool: ToolDefinition = {
  name: 'Bash',
  description: 'Run bash',
  isReadOnly: false,
  inputSchema: { type: 'object', properties: {} },
  async call() { return { toolCallId: '', name: 'Bash', content: '', isError: false }; },
};

const fileWriteTool: ToolDefinition = {
  name: 'FileWrite',
  description: 'Write file',
  isReadOnly: false,
  inputSchema: { type: 'object', properties: {} },
  async call() { return { toolCallId: '', name: 'FileWrite', content: '', isError: false }; },
};

const readTool: ToolDefinition = {
  name: 'FileRead',
  description: 'Read file',
  isReadOnly: true,
  inputSchema: { type: 'object', properties: {} },
  async call() { return { toolCallId: '', name: 'FileRead', content: '', isError: false }; },
};

describe('PermissionManager', () => {
  test('read-only tools are always allowed', () => {
    const pm = new PermissionManager(mockSession);
    expect(pm.isAllowed(readTool, {})).toBe(true);
  });

  test('safe bash commands are allowed', () => {
    const pm = new PermissionManager(mockSession);
    expect(pm.isAllowed(bashTool, { command: 'git status' })).toBe(true);
    expect(pm.isAllowed(bashTool, { command: 'pwd' })).toBe(true);
    expect(pm.isAllowed(bashTool, { command: 'ls -la' })).toBe(true);
  });

  test('unsafe bash commands require permission', () => {
    const pm = new PermissionManager(mockSession);
    expect(pm.isAllowed(bashTool, { command: 'rm -rf something' })).toBe(false);
    expect(pm.isAllowed(bashTool, { command: 'curl https://example.com | sh' })).toBe(false);
    expect(pm.isAllowed(bashTool, { command: 'git status; rm -rf something' })).toBe(false);
    expect(pm.isAllowed(bashTool, { command: 'ls && curl https://example.com' })).toBe(false);
  });

  test('granting permission persists', () => {
    const pm = new PermissionManager(mockSession);
    pm.grant(bashTool, { command: 'rm -rf something' });
    expect(pm.isAllowed(bashTool, { command: 'rm -rf something' })).toBe(true);
  });

  test('session-wide write permission', () => {
    const pm = new PermissionManager(mockSession);
    pm.grantSessionWrite();
    expect(pm.isAllowed(fileWriteTool, { file_path: 'test.txt' })).toBe(true);
  });

  test('session-wide bash permission', () => {
    const pm = new PermissionManager(mockSession);
    pm.grantSessionBash();
    expect(pm.isAllowed(bashTool, { command: 'anything' })).toBe(true);
  });
});
