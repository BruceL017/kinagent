import { execSync } from 'child_process';

const cache = new Map<string, boolean>();

export function commandExists(cmd: string): boolean {
  if (cache.has(cmd)) return cache.get(cmd)!;
  try {
    execSync(`command -v ${cmd}`, { stdio: 'ignore' });
    cache.set(cmd, true);
    return true;
  } catch {
    cache.set(cmd, false);
    return false;
  }
}

export function clearCommandCache(): void {
  cache.clear();
}
