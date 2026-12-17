/**
 * Supervises the native helper process: spawns it, parses JSONL, restarts it
 * with exponential backoff and never lets its failures affect VS Code input.
 */
import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import { EventEmitter } from 'events';
import { HelperStatus, RawKeyEvent } from '../core/types';
import { HelperToHostMessage } from './protocol';

export interface NativeHelperClientOptions {
  helperPath: string;
  /** Executable used to run the helper (defaults to the current process). */
  nodePath?: string;
  maxRestarts?: number;
  restartBaseDelayMs?: number;
  /** Consider the helper stable after this long without a crash. */
  stableAfterMs?: number;
  spawnFn?: typeof spawn;
  env?: NodeJS.ProcessEnv;
}

export interface NativeHelperClientEvents {
  event: (event: RawKeyEvent) => void;
  status: (status: HelperStatus, detail?: string) => void;
  stderr: (text: string) => void;
}

export class NativeHelperClient extends EventEmitter {
  private child: ChildProcessWithoutNullStreams | undefined;
  private buffer = '';
  private restarts = 0;
  private restartTimer: ReturnType<typeof setTimeout> | undefined;
  private stabilityTimer: ReturnType<typeof setTimeout> | undefined;
  private stopped = true;
  private permissionBlocked = false;
  private status: HelperStatus = 'stopped';
  private statusDetail: string | undefined;

  private readonly spawnFn: typeof spawn;

  constructor(private readonly options: NativeHelperClientOptions) {
    super();
    this.spawnFn = options.spawnFn ?? spawn;
  }

  getStatus(): HelperStatus {
    return this.status;
  }

  isRunning(): boolean {
    return this.child !== undefined;
  }

  start(): void {
    if (!this.stopped) {
      return;
    }
    this.stopped = false;
    this.restarts = 0;
    this.permissionBlocked = false;
    this.spawnHelper();
  }

  stop(): void {
    this.stopped = true;
    this.clearTimers();
    const child = this.child;
    this.child = undefined;
    if (child !== undefined) {
      try {
        child.stdin.write('shutdown\n');
      } catch {
        // The helper may already be gone.
      }
      child.kill('SIGTERM');
    }
    this.setStatus('stopped');
  }

  restart(): void {
    this.stop();
    this.start();
  }

  private spawnHelper(): void {
    if (this.stopped) {
      return;
    }

    let child: ChildProcessWithoutNullStreams;
    try {
      child = this.spawnFn(this.options.nodePath ?? process.execPath, [this.options.helperPath], {
        env: { ...process.env, ...this.options.env, ELECTRON_RUN_AS_NODE: '1' },
        stdio: ['pipe', 'pipe', 'pipe'],
      }) as ChildProcessWithoutNullStreams;
    } catch (error) {
      this.handleCrash(`spawn failed: ${String(error)}`);
      return;
    }

    this.child = child;
    this.buffer = '';

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => this.handleStdout(chunk));
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      const text = String(chunk).trim();
      if (text.length > 0) {
        this.emit('stderr', text);
        if (/accessibility|permission|denied/i.test(text)) {
          // Starting the hook without Accessibility permission aborts the
          // helper process on macOS. Do not restart it in a loop.
          this.permissionBlocked = true;
          this.setStatus('permission-required', text);
        }
      }
    });
    child.on('error', (error) => {
      this.handleCrash(`process error: ${error.message}`);
    });
    child.on('exit', (code, signal) => {
      if (this.child === child) {
        this.child = undefined;
      }
      this.handleCrash(`helper exited (code=${String(code)}, signal=${String(signal)})`);
    });
  }

  private handleStdout(chunk: string): void {
    this.buffer += chunk;
    let newline = this.buffer.indexOf('\n');
    while (newline !== -1) {
      const line = this.buffer.slice(0, newline).trim();
      this.buffer = this.buffer.slice(newline + 1);
      if (line.length > 0) {
        this.handleLine(line);
      }
      newline = this.buffer.indexOf('\n');
    }
  }

  private handleLine(line: string): void {
    let message: HelperToHostMessage;
    try {
      message = JSON.parse(line) as HelperToHostMessage;
    } catch {
      this.emit('stderr', `invalid helper output: ${line.slice(0, 200)}`);
      return;
    }

    switch (message.type) {
      case 'started':
        this.setStatus('ok', `helper started on ${message.platform}`);
        this.scheduleStabilityReset();
        break;
      case 'event':
        this.emit('event', message.event);
        break;
      case 'error':
        this.setStatus('unavailable', message.message);
        break;
      default:
        break;
    }
  }

  private handleCrash(detail: string): void {
    this.clearStabilityTimer();
    if (this.stopped) {
      return;
    }

    if (this.permissionBlocked) {
      this.setStatus('permission-required', `${detail}; Accessibility permission required`);
      this.stopped = true;
      return;
    }

    if (this.restarts >= (this.options.maxRestarts ?? 3)) {
      this.setStatus('unavailable', `${detail}; giving up after ${this.restarts} restarts`);
      this.stopped = true;
      return;
    }

    this.restarts += 1;
    const delay = (this.options.restartBaseDelayMs ?? 500) * 2 ** (this.restarts - 1);
    this.setStatus('unavailable', `${detail}; restarting in ${delay}ms`);
    this.restartTimer = setTimeout(() => {
      this.restartTimer = undefined;
      this.spawnHelper();
    }, delay);
  }

  private scheduleStabilityReset(): void {
    this.clearStabilityTimer();
    this.stabilityTimer = setTimeout(() => {
      this.stabilityTimer = undefined;
      this.restarts = 0;
    }, this.options.stableAfterMs ?? 10_000);
  }

  private setStatus(status: HelperStatus, detail?: string): void {
    if (status === this.status && detail === this.statusDetail) {
      return;
    }
    this.status = status;
    this.statusDetail = detail;
    this.emit('status', status, detail);
  }

  private clearStabilityTimer(): void {
    if (this.stabilityTimer !== undefined) {
      clearTimeout(this.stabilityTimer);
      this.stabilityTimer = undefined;
    }
  }

  private clearTimers(): void {
    if (this.restartTimer !== undefined) {
      clearTimeout(this.restartTimer);
      this.restartTimer = undefined;
    }
    this.clearStabilityTimer();
  }

  dispose(): void {
    this.stop();
    this.removeAllListeners();
  }
}
