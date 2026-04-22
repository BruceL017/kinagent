/** PersistentShell - maintains shell state across commands */
import { spawn, type ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import { join, resolve } from 'path';
import { homedir } from 'os';
import { existsSync } from 'fs';
import { logger } from '../logger.ts';

const TEMPFILE_PREFIX = os.tmpdir() + '/kinagent-';
const DEFAULT_TIMEOUT = 30 * 60 * 1000;
const SIGTERM_CODE = 143;

interface ExecResult {
  stdout: string;
  stderr: string;
  code: number;
  interrupted: boolean;
}

interface QueuedCommand {
  command: string;
  timeout?: number;
  resolve: (result: ExecResult) => void;
  reject: (error: Error) => void;
}

const SHELL_CONFIGS: Record<string, string> = {
  '/bin/bash': '.bashrc',
  '/bin/zsh': '.zshrc',
  '/usr/bin/zsh': '.zshrc',
};

export class PersistentShell {
  private queue: QueuedCommand[] = [];
  private isExecuting = false;
  private shell: ChildProcess;
  private isAlive = true;
  private interrupted = false;
  private statusFile: string;
  private stdoutFile: string;
  private stderrFile: string;
  private cwdFile: string;
  private cwd: string;
  private binShell: string;

  constructor(cwd: string) {
    this.binShell = process.env.SHELL || '/bin/bash';
    this.shell = spawn(this.binShell, ['-l'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      cwd,
      env: { ...process.env, GIT_EDITOR: 'true' },
    });

    this.cwd = cwd;

    this.shell.on('exit', () => {
      for (const file of [this.statusFile, this.stdoutFile, this.stderrFile, this.cwdFile]) {
        try { fs.unlinkSync(file); } catch {}
      }
      this.isAlive = false;
    });

    const id = Math.floor(Math.random() * 0x10000).toString(16).padStart(4, '0');
    this.statusFile = TEMPFILE_PREFIX + id + '-status';
    this.stdoutFile = TEMPFILE_PREFIX + id + '-stdout';
    this.stderrFile = TEMPFILE_PREFIX + id + '-stderr';
    this.cwdFile = TEMPFILE_PREFIX + id + '-cwd';

    for (const file of [this.statusFile, this.stdoutFile, this.stderrFile]) {
      fs.writeFileSync(file, '');
    }
    fs.writeFileSync(this.cwdFile, cwd);

    const configFile = SHELL_CONFIGS[this.binShell];
    if (configFile) {
      const configPath = join(homedir(), configFile);
      if (existsSync(configPath)) {
        this.send(`source ${configPath}`);
      }
    }
  }

  private static instance: PersistentShell | null = null;

  static getInstance(): PersistentShell {
    if (!PersistentShell.instance || !PersistentShell.instance.isAlive) {
      PersistentShell.instance = new PersistentShell(process.cwd());
    }
    return PersistentShell.instance;
  }

  static restart(): void {
    if (PersistentShell.instance) {
      PersistentShell.instance.close();
      PersistentShell.instance = null;
    }
  }

  exec(command: string, timeout?: number): Promise<ExecResult> {
    logger.debug('Shell exec queued', { command: command.slice(0, 100) });
    return new Promise((resolve, reject) => {
      this.queue.push({ command, timeout, resolve, reject });
      this.processQueue();
    });
  }

  private async processQueue(): Promise<void> {
    if (this.isExecuting || this.queue.length === 0) return;
    this.isExecuting = true;

    const { command, timeout, resolve, reject } = this.queue.shift()!;

    try {
      const result = await this.execDirect(command, timeout);
      logger.debug('Shell exec completed', { code: result.code, interrupted: result.interrupted, stdoutLen: result.stdout.length, stderrLen: result.stderr.length });
      resolve(result);
    } catch (error: any) {
      logger.error('Shell exec error', { error: error.message });
      reject(error);
    } finally {
      this.isExecuting = false;
      this.processQueue();
    }
  }

  private execDirect(command: string, timeout?: number): Promise<ExecResult> {
    const quoted = command.replace(/'/g, "'\\''");
    const parts = [
      `eval '${quoted}' < /dev/null > ${this.stdoutFile} 2> ${this.stderrFile}`,
      `EXEC_EXIT_CODE=$?`,
      `pwd > ${this.cwdFile}`,
      `echo $EXEC_EXIT_CODE > ${this.statusFile}`,
    ];

    this.interrupted = false;
    this.send(parts.join('\n'));

    const commandTimeout = timeout || DEFAULT_TIMEOUT;
    const start = Date.now();

    return new Promise((resolve) => {
      const check = setInterval(() => {
        try {
          const statusSize = fs.existsSync(this.statusFile) ? fs.statSync(this.statusFile).size : 0;

          if (statusSize > 0 || Date.now() - start > commandTimeout || this.interrupted) {
            clearInterval(check);

            const stdout = fs.existsSync(this.stdoutFile) ? fs.readFileSync(this.stdoutFile, 'utf8') : '';
            let stderr = fs.existsSync(this.stderrFile) ? fs.readFileSync(this.stderrFile, 'utf8') : '';
            let code: number;

            if (statusSize > 0) {
              code = Number(fs.readFileSync(this.statusFile, 'utf8'));
            } else {
              logger.warn('Shell command timed out', { command: command.slice(0, 100) });
              this.killChildren();
              code = SIGTERM_CODE;
              stderr += (stderr ? '\n' : '') + 'Command execution timed out';
            }

            resolve({ stdout, stderr, code, interrupted: this.interrupted });
          }
        } catch {}
      }, 10);
    });
  }

  private send(command: string): void {
    this.shell.stdin?.write(command + '\n');
  }

  killChildren(): void {
    logger.debug('Killing shell children', { pid: this.shell.pid });
    const parentPid = this.shell.pid;
    try {
      const childPids = require('child_process').execSync(`pgrep -P ${parentPid}`)
        .toString()
        .trim()
        .split('\n')
        .filter(Boolean);
      childPids.forEach((pid: string) => {
        try { process.kill(Number(pid), 'SIGTERM'); } catch {}
      });
    } catch {}
    this.interrupted = true;
  }

  pwd(): string {
    try {
      const newCwd = fs.readFileSync(this.cwdFile, 'utf8').trim();
      if (newCwd) this.cwd = newCwd;
    } catch {}
    return this.cwd;
  }

  async cd(dir: string): Promise<void> {
    const target = resolve(this.pwd(), dir);
    if (!existsSync(target)) throw new Error(`Path "${target}" does not exist`);
    await this.exec(`cd "${target}"`);
  }

  close(): void {
    this.shell.stdin?.end();
    this.shell.kill();
  }
}
