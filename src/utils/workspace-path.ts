import { existsSync, realpathSync } from 'fs';
import { dirname, isAbsolute, relative, resolve } from 'path';

function isSubPath(basePath: string, targetPath: string): boolean {
  const rel = relative(basePath, targetPath);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function getExistingAncestor(path: string): string | null {
  let current = path;

  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) return null;
    current = parent;
  }

  return current;
}

export function resolvePathInWorkspace(workspaceRoot: string, inputPath: string): string {
  const rootAbs = resolve(workspaceRoot);
  const targetAbs = resolve(rootAbs, inputPath);

  if (!isSubPath(rootAbs, targetAbs)) {
    throw new Error(`Path escapes workspace: ${inputPath}`);
  }

  const rootReal = existsSync(rootAbs) ? realpathSync(rootAbs) : rootAbs;
  const anchor = existsSync(targetAbs) ? targetAbs : getExistingAncestor(targetAbs);

  if (anchor) {
    const anchorReal = realpathSync(anchor);
    if (!isSubPath(rootReal, anchorReal)) {
      throw new Error(`Path escapes workspace via symlink: ${inputPath}`);
    }
  }

  return targetAbs;
}
