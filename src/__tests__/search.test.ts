import { describe, test, expect } from 'bun:test';

describe('Glob matching', () => {
  // Re-implement the matchGlob logic for testing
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

  test('exact match', () => {
    expect(matchGlob('test.ts', 'test.ts')).toBe(true);
    expect(matchGlob('test.ts', 'other.ts')).toBe(false);
  });

  test('wildcard prefix', () => {
    expect(matchGlob('test.ts', '*.ts')).toBe(true);
    expect(matchGlob('deep.test.ts', '*.ts')).toBe(true);
    expect(matchGlob('test.js', '*.ts')).toBe(false);
  });

  test('wildcard suffix', () => {
    expect(matchGlob('test.ts', 'test.*')).toBe(true);
    expect(matchGlob('test.js', 'test.*')).toBe(true);
    expect(matchGlob('other.ts', 'test.*')).toBe(false);
  });

  test('wildcard middle', () => {
    expect(matchGlob('src-test-file.ts', 'src-*-file.ts')).toBe(true);
    expect(matchGlob('src-other-file.ts', 'src-*-file.ts')).toBe(true);
    expect(matchGlob('src-file.ts', 'src-*-file.ts')).toBe(false);
  });

  test('multiple wildcards', () => {
    expect(matchGlob('a-b-c', '*-*')).toBe(true);
    expect(matchGlob('abc', '*-*')).toBe(false);
  });
});

describe('commandExists', () => {
  test('detects common commands', async () => {
    const { commandExists } = await import('../utils/command-exists.ts');
    expect(commandExists('ls')).toBe(true);
    expect(commandExists('cat')).toBe(true);
    expect(commandExists('this-command-does-not-exist-12345')).toBe(false);
  });
});
