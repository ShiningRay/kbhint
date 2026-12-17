/**
 * Reads the current VSCodeVim mode through the extension's exported API.
 *
 * All VSCodeVim-specific knowledge lives here so that upstream API changes
 * only affect this adapter.
 */
import * as vscode from 'vscode';
import { VimMode } from '../core/types';

const VIM_EXTENSION_ID = 'vscodevim.vim';

/**
 * VSCodeVim's numeric `Mode` enum (src/mode/mode.ts).
 * Keep in sync with upstream; unknown values degrade to Normal.
 */
const MODE_MAP: Record<number, VimMode> = {
  0: 'Normal',
  1: 'Insert',
  2: 'Visual',
  3: 'VisualBlock',
  4: 'VisualLine',
  5: 'Commandline', // SearchInProgressMode
  6: 'Commandline', // CommandlineInProgress
  7: 'Replace',
  8: 'Normal', // EasyMotionMode
  9: 'Normal', // EasyMotionInputMode
  10: 'Normal', // SurroundInputMode
  11: 'Normal', // OperatorPendingMode (pseudo-mode)
  12: 'Disabled',
};

export type ModeProviderStatus =
  | 'active'
  | 'no-editor'
  | 'not-installed'
  | 'api-unavailable';

export interface ModeProviderChange {
  mode?: VimMode;
  status: ModeProviderStatus;
  detail?: string;
}

interface VimStateLike {
  currentMode?: number;
}

interface ModeHandlerLike {
  vimState?: VimStateLike;
}

interface VimExports {
  getAndUpdateModeHandler?: (forceSyncAndUpdate?: boolean) => Promise<ModeHandlerLike | undefined>;
}

export class VimModeProvider implements vscode.Disposable {
  private exports: VimExports | undefined;
  private modeHandler: ModeHandlerLike | undefined;
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastRefresh = 0;
  private disposables: vscode.Disposable[] = [];
  private listeners = new Set<(change: ModeProviderChange) => void>();

  private mode: VimMode | undefined;
  private status: ModeProviderStatus = 'no-editor';
  private detail: string | undefined;

  constructor(private readonly pollIntervalMs = 100) {}

  onDidChange(listener: (change: ModeProviderChange) => void): vscode.Disposable {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  }

  getMode(): VimMode | undefined {
    return this.mode;
  }

  getStatus(): ModeProviderStatus {
    return this.status;
  }

  async start(): Promise<ModeProviderChange> {
    const extension = vscode.extensions.getExtension<VimExports>(VIM_EXTENSION_ID);
    if (extension === undefined) {
      this.update({ status: 'not-installed', detail: 'VSCodeVim is not installed' });
      return { status: 'not-installed', detail: 'VSCodeVim is not installed' };
    }

    try {
      if (!extension.isActive) {
        await extension.activate();
      }
    } catch (error) {
      const detail = `VSCodeVim failed to activate: ${String(error)}`;
      this.update({ status: 'api-unavailable', detail });
      return { status: 'api-unavailable', detail };
    }

    const exports = extension.exports as VimExports | undefined;
    if (typeof exports?.getAndUpdateModeHandler !== 'function') {
      const detail = 'VSCodeVim does not export getAndUpdateModeHandler()';
      this.update({ status: 'api-unavailable', detail });
      return { status: 'api-unavailable', detail };
    }

    this.exports = exports;
    this.disposables.push(
      vscode.window.onDidChangeActiveTextEditor(() => {
        this.modeHandler = undefined;
        void this.refresh();
      }),
    );
    this.timer = setInterval(() => this.poll(), this.pollIntervalMs);
    await this.refresh();
    return { mode: this.mode, status: this.status, detail: this.detail };
  }

  private poll(): void {
    if (this.modeHandler === undefined) {
      // Retry the (async) handler lookup at most once per second while an
      // editor is open.
      if (Date.now() - this.lastRefresh > 1000) {
        void this.refresh();
      }
      return;
    }
    this.readMode();
  }

  private async refresh(): Promise<void> {
    this.lastRefresh = Date.now();

    if (vscode.window.activeTextEditor === undefined) {
      this.modeHandler = undefined;
      this.update({ status: 'no-editor', detail: 'No active editor' });
      return;
    }

    try {
      this.modeHandler = await this.exports?.getAndUpdateModeHandler?.();
    } catch (error) {
      this.modeHandler = undefined;
      this.update({
        status: 'api-unavailable',
        detail: `getAndUpdateModeHandler() failed: ${String(error)}`,
      });
      return;
    }

    if (this.modeHandler === undefined) {
      this.update({ status: 'no-editor', detail: 'VSCodeVim returned no mode handler' });
      return;
    }

    this.readMode();
  }

  private readMode(): void {
    const numeric = this.modeHandler?.vimState?.currentMode;
    if (typeof numeric !== 'number') {
      this.update({
        status: 'api-unavailable',
        detail: 'vimState.currentMode is not readable',
      });
      return;
    }
    const mode = MODE_MAP[numeric] ?? 'Normal';
    this.update({ mode, status: 'active' });
  }

  private update(change: ModeProviderChange): void {
    const modeChanged = change.mode !== undefined && change.mode !== this.mode;
    const statusChanged = change.status !== this.status || change.detail !== this.detail;
    if (change.mode !== undefined) {
      this.mode = change.mode;
    }
    this.status = change.status;
    this.detail = change.detail;
    if (!modeChanged && !statusChanged) {
      return;
    }
    const event: ModeProviderChange = { status: change.status };
    if (this.mode !== undefined) {
      event.mode = this.mode;
    }
    if (change.detail !== undefined) {
      event.detail = change.detail;
    }
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  dispose(): void {
    if (this.timer !== undefined) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.disposables = [];
    this.listeners.clear();
  }
}
