/** Structured logging with file rotation */
import { appendFileSync, existsSync, renameSync, statSync, mkdirSync } from 'fs';

const LOG_DIR = `${process.env.HOME}/.kinagent`;
const LOG_FILE = `${LOG_DIR}/log.txt`;
const MAX_LOG_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_BACKUPS = 3;

const DEBUG = process.env.DEBUG === '1' || process.env.SKILLS_AGENT_DEBUG === '1';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

function ensureLogDir(): void {
  if (!existsSync(LOG_DIR)) mkdirSync(LOG_DIR, { recursive: true });
}

function rotateIfNeeded(): void {
  try {
    if (!existsSync(LOG_FILE)) return;
    const stats = statSync(LOG_FILE);
    if (stats.size < MAX_LOG_SIZE) return;

    // Rotate: log.txt -> log.txt.1, log.txt.1 -> log.txt.2, etc.
    for (let i = MAX_BACKUPS - 1; i >= 1; i--) {
      const oldFile = `${LOG_FILE}.${i}`;
      const newFile = `${LOG_FILE}.${i + 1}`;
      if (existsSync(oldFile)) {
        renameSync(oldFile, newFile);
      }
    }
    renameSync(LOG_FILE, `${LOG_FILE}.1`);
  } catch {
    // Ignore rotation errors
  }
}

function writeLog(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  ensureLogDir();
  rotateIfNeeded();

  const timestamp = new Date().toISOString();
  const metaStr = meta ? ` ${JSON.stringify(meta)}` : '';
  const line = `[${timestamp}] [${level.toUpperCase()}] ${message}${metaStr}\n`;

  try {
    appendFileSync(LOG_FILE, line);
  } catch {
    // If file logging fails, silently ignore
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => {
    if (DEBUG) writeLog('debug', message, meta);
  },
  info: (message: string, meta?: Record<string, unknown>) => {
    writeLog('info', message, meta);
  },
  warn: (message: string, meta?: Record<string, unknown>) => {
    writeLog('warn', message, meta);
  },
  error: (message: string, meta?: Record<string, unknown>) => {
    writeLog('error', message, meta);
  },
};

export function isDebugEnabled(): boolean {
  return DEBUG;
}
