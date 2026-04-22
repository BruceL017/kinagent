import { describe, expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { join, resolve } from 'path';
import { tmpdir } from 'os';
import { resolvePathInWorkspace } from '../utils/workspace-path.ts';

describe('resolvePathInWorkspace', () => {
  test('allows normal paths inside workspace', () => {
    const root = mkdtempSync(join(tmpdir(), 'kinagent-workspace-'));
    try {
      const expected = resolve(root, 'src/index.ts');
      expect(resolvePathInWorkspace(root, 'src/index.ts')).toBe(expected);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('blocks parent directory traversal', () => {
    const root = mkdtempSync(join(tmpdir(), 'kinagent-workspace-'));
    try {
      expect(() => resolvePathInWorkspace(root, '../secret.txt')).toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('blocks symlink escape from workspace', () => {
    const workspace = mkdtempSync(join(tmpdir(), 'kinagent-workspace-'));
    const outside = mkdtempSync(join(tmpdir(), 'kinagent-outside-'));

    try {
      mkdirSync(join(workspace, 'safe'), { recursive: true });
      writeFileSync(join(outside, 'secret.txt'), 'secret');
      symlinkSync(outside, join(workspace, 'safe', 'jump'));

      expect(() => resolvePathInWorkspace(workspace, 'safe/jump/secret.txt')).toThrow();
    } finally {
      rmSync(workspace, { recursive: true, force: true });
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
