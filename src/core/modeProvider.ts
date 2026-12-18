/**
 * Reads the current VSCodeVim mode through the extension's exported API.
 *
 * All VSCodeVim-specific knowledge lives here so that upstream API changes
 * only affect this adapter.
 *
 * Verified against VSCodeVim 1.33.1 on VS Code 1.151: `activate()` returns
 * `undefined`, so `extension.exports` is empty even though the extension
 * module itself exports `getAndUpdateModeHandler`. VS Code loads CJS
 * extensions through Node's module loader, so requiring the same main module
 * returns the activated instance and its closure over the extension context
 * still works. That is the fallback path below.
 */
import { createRequire } from 'module';
import * as path from 'path';
import * as vscode from 'vscode';
import { VimMode } from '../core/types';

const VIM_EXTENSION_ID = 'vscodevim.vim';

export type VimModuleLoader = (modulePath: string) => unknown;

/**
 * Load VSCodeVim's main module through the extension host's own `require`.
 * VS Code keeps extension modules in its own loader cache, so this returns the
 * already-activated instance; `createRequire` would load a second copy with a
 * separate ModeHandlerMap that never receives key events.
 */
function defaultModuleLoader(modulePath: string): unknown {
  if (typeof require === 'function') {
    return (require as NodeRequire)(modulePath);
  }
  const base =
    typeof __filename === 'string' ? __filename : path.join(process.cwd(), 'extension.js');
  return createRequire(base)(modulePath);
}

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
  private polling = false;
  private disposables: vscode.Disposable[] = [];
  private listeners = new Set<(change: ModeProviderChange) => void>();

  private mode: VimMode | undefined;
  private status: ModeProviderStatus = 'no-editor';
  private detail: string | undefined;
  private source: 'exports' | 'module' | undefined;
  private debugLog: string[] = [];
  private lastLogSignature = '';

  constructor(
    private readonly pollIntervalMs = 100,
    private readonly moduleLoader: VimModuleLoader = defaultModuleLoader,
  ) {}

  onDidChange(listener: (change: ModeProviderChange) => void): vscode.Disposable {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  }

  getMode(): VimMode | undefined {
    return this.mode;
  }

  /** Raw numeric mode for diagnostics; undefined when no handler is cached. */
  getRawMode(): number | undefined {
    const value = this.modeHandler?.vimState?.currentMode;
    return typeof value === 'number' ? value : undefined;
  }

  /** Document behind the resolved handler, for diagnostics. */
  getHandlerDocument(): string | undefined {
    const document = (this.modeHandler?.vimState as { document?: { uri?: { toString(): string } } })
      ?.document;
    return document?.uri?.toString();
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
    if (typeof exports?.getAndUpdateModeHandler === 'function') {
      this.exports = exports;
      this.source = 'exports';
    } else {
      const fallback = this.loadVimModule(extension);
      if (fallback === undefined) {
        const detail = extension.exports === undefined
          ? 'VSCodeVim activate() did not return an API; module fallback failed'
          : 'VSCodeVim does not export getAndUpdateModeHandler()';
        this.update({ status: 'api-unavailable', detail });
        return { status: 'api-unavailable', detail };
      }
      this.exports = fallback;
      this.source = 'module';
    }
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

  /**
   * Load VSCodeVim's main module when `activate()` returned no API. VS Code
   * loads CommonJS extensions through Node's module loader, so requiring the
   * same file resolves to the already-loaded instance.
   */
  private loadVimModule(extension: vscode.Extension<unknown>): VimExports | undefined {
    const main = (extension.packageJSON as { main?: string } | undefined)?.main;
    if (typeof main !== 'string' || main.length === 0) {
      return undefined;
    }
    try {
      const modulePath = path.join(extension.extensionPath, main);
      const loaded = this.moduleLoader(modulePath) as VimExports | undefined;
      return typeof loaded?.getAndUpdateModeHandler === 'function' ? loaded : undefined;
    } catch (error) {
      this.detail = `module fallback failed: ${String(error)}`;
      return undefined;
    }
  }

  /** Where the mode API came from, for diagnostics. */
  getSource(): 'exports' | 'module' | undefined {
    return this.source;
  }

  /**
   * Poll the active editor's mode.
   *
   * The handler is re-resolved on every tick instead of being cached: VS Code
   * can hand out a transient editor instance while a document is opening, and
   * VSCodeVim keys its `ModeHandlerMap` by the `Uri` object, so a handler
   * resolved during that window would never receive key events. Re-resolving
   * costs one map lookup and always returns the handler VSCodeVim itself uses.
   */
  private poll(): void {
    if (this.exports === undefined || this.polling) {
      return;
    }
    if (this.modeHandler === undefined && Date.now() - this.lastRefresh < this.pollIntervalMs) {
      return;
    }
    this.polling = true;
    void this.refresh().finally(() => {
      this.polling = false;
    });
  }

  private log(line: string): void {
    this.debugLog.push(`${Date.now()} ${line}`);
    if (this.debugLog.length > 20) {
      this.debugLog.shift();
    }
  }

  getDebugLog(): string[] {
    return [...this.debugLog];
  }

  private async refresh(): Promise<void> {
    this.lastRefresh = Date.now();

    if (vscode.window.activeTextEditor === undefined) {
      this.modeHandler = undefined;
      this.log('refresh: no active editor');
      this.update({ status: 'no-editor', detail: 'No active editor' });
      return;
    }

    const editorUri = vscode.window.activeTextEditor.document.uri.toString();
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
      this.log(`refresh: editor=${editorUri} handler=undefined`);
      this.update({ status: 'no-editor', detail: 'VSCodeVim returned no mode handler' });
      return;
    }

    const handlerUri = (
      this.modeHandler.vimState as { document?: { uri?: { toString(): string } } } | undefined
    )?.document?.uri?.toString();
    const signature = `editor=${editorUri} handler=${handlerUri ?? '?'}`;
    if (signature !== this.lastLogSignature) {
      this.lastLogSignature = signature;
      this.log(`refresh: ${signature}`);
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
