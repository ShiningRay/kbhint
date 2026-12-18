/**
 * kbhint extension entry point.
 *
 * Wires the VSCodeVim mode adapter, the passive native key listener, the
 * mapping registry and the keyboard webview together. The extension is
 * read-only: it never intercepts, simulates or persists keystrokes.
 */
import * as path from 'path';
import * as vscode from 'vscode';
import ansi60Layout from '../data/layouts/ansi60.json';
import colemakLayout from '../data/layouts/colemak.json';
import { extensionKeybindings, importVSCodeKeybindings } from './config/importKeybindings';
import { keybindingsToHints } from './config/vscodeKeybindings';
import { readSettings } from './config/settings';
import { parseUserMappings } from './config/userMappings';
import { readVimSettingsHints } from './config/vimSettings';
import { loadBuiltinHints } from './core/builtinHints';
import { InputStateMachine } from './core/inputStateMachine';
import { canonicalizeRawEvent, formatToken } from './core/keyCanonicalizer';
import {
  capKeyForToken,
  createLayoutMap,
  RawLayoutDefinition,
  resolveLayout,
} from './core/keyboardLayout';
import { MappingRegistry } from './core/mappingRegistry';
import { VimModeProvider } from './core/modeProvider';
import { HintSource, KeyboardLayout, VimMode } from './core/types';
import { NativeHelperClient } from './native/helperClient';
import { RawKeyEvent } from './core/types';
import { KeyboardPanel } from './webview/keyboardPanel';

const LAYOUT_DEFINITIONS: Record<string, RawLayoutDefinition> = {
  ansi60: ansi60Layout as unknown as RawLayoutDefinition,
  colemak: colemakLayout as unknown as RawLayoutDefinition,
};

function resolveLayoutById(id: string): KeyboardLayout {
  try {
    return resolveLayout(LAYOUT_DEFINITIONS, id);
  } catch (error) {
    console.warn(`kbhint: falling back to ansi60 (${String(error)})`);
    return resolveLayout(LAYOUT_DEFINITIONS, 'ansi60');
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function openAccessibilitySettings(): Promise<void> {
  if (process.platform === 'darwin') {
    await vscode.env.openExternal(
      vscode.Uri.parse(
        'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
      ),
    );
  } else {
    void vscode.window.showInformationMessage(
      'kbhint: no system Accessibility settings on this platform.',
    );
  }
}

export interface KbhintDiagnostics {
  mode: VimMode;
  manualMode: VimMode | null;
  modeProviderStatus: string;
  modeProviderSource: string | null;
  layout: string;
  rawMode: number | undefined;
  handlerDocument: string | undefined;
  helperStatus: string;
  hintCounts: Partial<Record<HintSource, number>>;
  resolvedHintCount: number;
  panelResolved: boolean;
  webviewMessages: number;
  listeningRequested: boolean;
  modeProviderLog: string[];
}

export interface KbhintApi {
  getState(): ReturnType<InputStateMachine['getState']>;
  getView(): ReturnType<InputStateMachine['getView']>;
  getDiagnostics(): KbhintDiagnostics;
  /** Press a keyboard cap exactly as a webview click would (used by e2e tests). */
  pressKey(key: string): Promise<void>;
}

export async function activate(context: vscode.ExtensionContext): Promise<KbhintApi> {
  const output = vscode.window.createOutputChannel('kbhint');
  context.subscriptions.push(output);

  let current = readSettings();

  const registry = new MappingRegistry();
  let layout = resolveLayoutById(current.layout);
  let layoutMap = createLayoutMap(layout);
  const stateMachine = new InputStateMachine({
    registry,
    prefixTimeoutMs: current.prefixTimeout,
    capKeyForToken: (token) => capKeyForToken(layoutMap, token),
  });
  registry.setSourceHints('builtin', loadBuiltinHints());
  stateMachine.setPinnedModifiers(current.defaultModifiers);

  const replayVimKeys = async (keys: string[]): Promise<boolean> => {
    if (vscode.extensions.getExtension('vscodevim.vim') === undefined) {
      void vscode.window.showWarningMessage(
        'kbhint: executing Vim keys requires the VSCodeVim extension.',
      );
      return false;
    }
    try {
      await vscode.commands.executeCommand('vim.remap', { after: keys });
      return true;
    } catch (error) {
      void vscode.window.showWarningMessage(
        `kbhint: could not replay Vim keys (${String(error)}).`,
      );
      return false;
    }
  };

  const pressKey = async (capKey: string): Promise<void> => {
    const cap = stateMachine.getView().caps[capKey];
    if (cap === undefined) {
      return;
    }

    switch (cap.key) {
      case 'control':
        stateMachine.toggleManualModifier('Ctrl');
        return;
      case 'alt':
        stateMachine.toggleManualModifier('Alt');
        return;
      case 'shift':
        stateMachine.toggleManualModifier('Shift');
        return;
      case 'meta':
        stateMachine.toggleManualModifier('Meta');
        return;
      default:
        break;
    }

    // Prefix caps stay navigable: press the token instead of running a leaf.
    if (cap.state === 'prefix' && cap.token !== undefined) {
      if (await replayVimKeys([formatToken(cap.token)])) {
        stateMachine.keyDown(cap.token);
        stateMachine.keyUp(cap.token);
      }
      return;
    }

    if (cap.vimAfter !== undefined && cap.vimAfter.length > 0) {
      if (!(await replayVimKeys(cap.vimAfter))) {
        return;
      }
    }

    if (cap.command !== undefined) {
      await vscode.commands.executeCommand(cap.command);
      if (cap.state === 'next') {
        stateMachine.clearPrefix();
      }
      return;
    }

    if (cap.vimAfter !== undefined) {
      if (cap.state === 'next') {
        stateMachine.clearPrefix();
      }
      return;
    }

    if (cap.token === undefined) {
      return;
    }
    if (await replayVimKeys([formatToken(cap.token)])) {
      stateMachine.keyDown(cap.token);
      stateMachine.keyUp(cap.token);
    }
  };

  const panel = new KeyboardPanel(
    context.extensionUri,
    stateMachine,
    layout,
    current.showOnlyMapped,
    (key) => {
      void pressKey(key);
    },
  );
  context.subscriptions.push(panel);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(KeyboardPanel.viewType, panel, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  );

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.name = 'kbhint';
  statusBar.command = 'kbhint.showKeyboard';
  context.subscriptions.push(statusBar);

  const updateStatusBar = (): void => {
    const view = stateMachine.getView();
    const prefix = view.prefix.length > 0 ? ` ${view.prefix.join(' ')}` : '';
    statusBar.text = `$(keyboard) ${view.mode}${prefix}`;
    statusBar.tooltip = `kbhint: ${view.mode}${view.manualMode ? ' (manual)' : ''} · listener ${view.helperStatus}`;
    statusBar.show();
  };

  stateMachine.onChange((view) => {
    panel.update(view);
    updateStatusBar();
  });

  // ------------------------------------------------------------- mappings

  const applyUserMappings = (mappings: unknown[], notify: boolean): void => {
    const result = parseUserMappings(mappings);
    registry.setSourceHints('user', result.hints);
    if (result.errors.length > 0) {
      output.appendLine(`kbhint.mappings: ${result.errors.join('; ')}`);
      if (notify) {
        void vscode.window.showWarningMessage(`kbhint.mappings: ${result.errors[0]}`);
      }
    }
  };

  const applyVimSettings = (notify: boolean): void => {
    if (!current.importVimSettings) {
      registry.clearSource('vim-config');
      return;
    }
    try {
      const hints = readVimSettingsHints();
      registry.setSourceHints('vim-config', hints);
      if (notify) {
        void vscode.window.showInformationMessage(
          `kbhint: imported ${hints.length} VSCodeVim key mappings.`,
        );
      }
    } catch (error) {
      output.appendLine(`[vim-settings] ${String(error)}`);
    }
  };

  applyUserMappings(current.userMappings, false);
  applyVimSettings(false);

  // --------------------------------------------------------- mode provider

  let modeProvider: VimModeProvider | undefined;
  let modeProviderDisposables: vscode.Disposable[] = [];

  const startModeProvider = async (interval: number): Promise<void> => {
    for (const disposable of modeProviderDisposables) {
      disposable.dispose();
    }
    modeProviderDisposables = [];
    modeProvider?.dispose();

    const provider = new VimModeProvider(interval);
    modeProvider = provider;
    modeProviderDisposables.push(
      provider.onDidChange((change) => {
        if (change.mode !== undefined) {
          stateMachine.setMode(change.mode);
        }
        if (change.status !== 'active') {
          output.appendLine(
            `[vscodevim] ${change.status}${change.detail !== undefined ? `: ${change.detail}` : ''}`,
          );
        }
        updateStatusBar();
      }),
    );
    const result = await provider.start();
    if (result.status === 'not-installed') {
      // Without VSCodeVim there is no Vim mode: default to VIM OFF so VS Code
      // keybindings (not Vim hints) drive the keyboard. The mode selector can
      // still switch to a Vim mode manually.
      stateMachine.setMode('Disabled');
      if (current.importVSCodeKeybindings) {
        const imported = keybindingsToHints(extensionKeybindings(), {
          source: 'vscode-extension',
          idPrefix: 'vscode.extension',
          confidence: (binding) => (binding.when !== undefined ? 'approximate' : 'exact'),
        });
        registry.setSourceHints('vscode-extension', imported);
      }
      panel.showNotice(
        'info',
        'VSCodeVim not found: showing VS Code keybindings. Run "kbhint: Import VS Code Keybindings" for user and default bindings, or pick a Vim mode manually.',
      );
    } else if (result.status !== 'active' && result.status !== 'no-editor') {
      panel.showNotice(
        'info',
        'VSCodeVim mode is unavailable. Use the mode selector or the manual buttons below.',
      );
    }
  };

  if (current.enabled) {
    await startModeProvider(current.pollInterval);
  } else {
    panel.showNotice(
      'info',
      'kbhint is disabled by kbhint.enabled. Enable it and reload the window.',
    );
  }

  // ---------------------------------------------------------- native helper

  const helper = new NativeHelperClient({
    helperPath: context.asAbsolutePath(path.join('dist', 'native-helper.js')),
    maxRestarts: current.maxHelperRestarts,
  });
  let listeningRequested = false;
  let permissionNoticeShown = false;
  context.subscriptions.push({ dispose: () => helper.dispose() });

  helper.on('event', (raw: RawKeyEvent) => {
    const token = canonicalizeRawEvent(raw, layoutMap);
    if (raw.type === 'keydown') {
      stateMachine.keyDown(token);
    } else {
      stateMachine.keyUp(token);
    }
  });
  helper.on('status', (status, detail) => {
    stateMachine.setHelperStatus(status);
    if (detail !== undefined) {
      output.appendLine(`[helper] ${status}: ${detail}`);
    }
    if (status === 'permission-required' && !permissionNoticeShown) {
      permissionNoticeShown = true;
      panel.showNotice(
        'warn',
        'Global modifier listening needs the macOS Accessibility permission. Manual modifier buttons still work.',
      );
      void vscode.window
        .showWarningMessage(
          'kbhint: grant Accessibility permission to VS Code to track Ctrl / Alt / Shift while the editor is focused.',
          'Open Accessibility Settings',
          'Use Manual Buttons',
        )
        .then((choice) => {
          if (choice === 'Open Accessibility Settings') {
            return openAccessibilitySettings();
          }
          return undefined;
        });
    }
    updateStatusBar();
  });
  helper.on('stderr', (text: string) => {
    output.appendLine(`[helper] ${text}`);
  });

  if (current.nativeListener === 'off' || !current.enabled) {
    stateMachine.setHelperStatus('stopped');
  } else {
    listeningRequested = true;
    helper.start();
  }

  // ------------------------------------------------------------ focus/blur

  context.subscriptions.push(
    vscode.window.onDidChangeWindowState((state) => {
      if (!state.focused) {
        stateMachine.handleBlur();
      }
    }),
  );

  // -------------------------------------------------------------- commands

  const diagnoseHelper = async (): Promise<void> => {
    if (current.nativeListener === 'off') {
      void vscode.window.showInformationMessage(
        'kbhint: global listening is disabled (kbhint.nativeListener = off).',
      );
      return;
    }

    let keyEvents = 0;
    const listener = (event: RawKeyEvent): void => {
      if (event.type === 'keydown') {
        keyEvents += 1;
      }
    };
    helper.on('event', listener);
    vscode.window.setStatusBarMessage(
      'kbhint: press any key within 5 seconds to test the global listener…',
      5000,
    );
    await delay(5000);
    helper.off('event', listener);

    if (keyEvents > 0) {
      stateMachine.setHelperStatus('ok');
      void vscode.window.showInformationMessage(
        `kbhint: global listener works (${keyEvents} key events).`,
      );
      return;
    }

    const status = process.platform === 'darwin' ? 'permission-required' : 'unavailable';
    stateMachine.setHelperStatus(status);
    const actions =
      process.platform === 'darwin'
        ? ['Open Accessibility Settings', 'Use Manual Buttons']
        : ['Use Manual Buttons'];
    const choice = await vscode.window.showWarningMessage(
      `kbhint: no key events received. ${
        process.platform === 'darwin'
          ? 'Grant Accessibility permission to VS Code (and restart VS Code).'
          : 'The native listener is unavailable; manual buttons still work.'
      }`,
      ...actions,
    );
    if (choice === 'Open Accessibility Settings') {
      await openAccessibilitySettings();
    }
  };

  const importKeybindings = async (): Promise<void> => {
    if (!current.importVSCodeKeybindings) {
      void vscode.window.showInformationMessage(
        'kbhint: VS Code keybinding import is disabled by kbhint.import.vscodeKeybindings.',
      );
      return;
    }
    const result = await importVSCodeKeybindings();
    const sources: HintSource[] = ['vscode-user', 'vscode-extension', 'vscode-default'];
    for (const source of sources) {
      if (result.counts[source] !== undefined) {
        registry.setSourceHints(
          source,
          result.hints.filter((hint) => hint.source === source),
        );
      }
    }

    const summary = sources
      .map((source) => `${source}: ${result.counts[source] ?? 0}`)
      .join(', ');
    output.appendLine(`[import] ${summary}`);
    for (const warning of result.warnings) {
      output.appendLine(`[import] ${warning}`);
    }
    panel.showNotice(
      result.warnings.length > 0 ? 'warn' : 'info',
      `Imported VS Code keybindings (${summary})${
        result.warnings.length > 0 ? ` · ${result.warnings.length} warning(s)` : ''
      }`,
    );
    void vscode.window.showInformationMessage(`kbhint: imported VS Code keybindings (${summary}).`);
  };

  const cycleManualMode = (): void => {
    const order: Array<VimMode | null> = [
      null,
      'Normal',
      'Insert',
      'Visual',
      'VisualLine',
      'VisualBlock',
      'Replace',
      'Commandline',
      'Disabled',
    ];
    const index = order.indexOf(stateMachine.getManualMode());
    const next = order[(index + 1) % order.length];
    stateMachine.setManualMode(next);
    void vscode.window.setStatusBarMessage(
      `kbhint: manual mode ${next === null ? 'off (auto)' : next}`,
      2000,
    );
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('kbhint.showKeyboard', async () => {
      try {
        await vscode.commands.executeCommand(`${KeyboardPanel.viewType}.focus`);
      } catch (error) {
        void vscode.window.showErrorMessage(
          `kbhint: could not open the keyboard panel (${String(error)}).`,
        );
      }
    }),
    vscode.commands.registerCommand('kbhint.importKeybindings', importKeybindings),
    vscode.commands.registerCommand('kbhint.importVimSettings', () => applyVimSettings(true)),
    vscode.commands.registerCommand('kbhint.diagnoseNativeHelper', diagnoseHelper),
    vscode.commands.registerCommand('kbhint.openAccessibilitySettings', openAccessibilitySettings),
    vscode.commands.registerCommand('kbhint.toggleListening', () => {
      if (helper.isRunning()) {
        listeningRequested = false;
        helper.stop();
        void vscode.window.showInformationMessage('kbhint: global listener stopped.');
      } else {
        listeningRequested = true;
        helper.start();
        void vscode.window.showInformationMessage('kbhint: global listener started.');
      }
    }),
    vscode.commands.registerCommand('kbhint.cycleManualMode', cycleManualMode),
  );

  // ------------------------------------------------------ configuration

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(async (event) => {
      if (!event.affectsConfiguration('kbhint')) {
        return;
      }
      current = readSettings();
      stateMachine.setPrefixTimeout(current.prefixTimeout);
      panel.setShowOnlyMapped(current.showOnlyMapped);

      if (event.affectsConfiguration('kbhint.layout')) {
        layout = resolveLayoutById(current.layout);
        layoutMap = createLayoutMap(layout);
        stateMachine.setCapKeyResolver((token) => capKeyForToken(layoutMap, token));
        panel.setLayout(layout);
      }

      if (event.affectsConfiguration('kbhint.enabled')) {
        void vscode.window.showInformationMessage(
          'kbhint: reload the window to apply kbhint.enabled.',
        );
      }
      if (event.affectsConfiguration('kbhint.defaultModifiers')) {
        stateMachine.setPinnedModifiers(current.defaultModifiers);
      }
      if (event.affectsConfiguration('kbhint.mappings')) {
        applyUserMappings(current.userMappings, true);
      }
      if (event.affectsConfiguration('kbhint.import.vimSettings')) {
        applyVimSettings(false);
      }
      if (event.affectsConfiguration('kbhint.vimModePollInterval') && current.enabled) {
        await startModeProvider(current.pollInterval);
      }
      if (event.affectsConfiguration('kbhint.nativeListener')) {
        if (current.nativeListener === 'off' || !current.enabled) {
          listeningRequested = false;
          helper.stop();
        } else if (!helper.isRunning()) {
          listeningRequested = true;
          helper.start();
        }
      }
    }),
  );

  updateStatusBar();

  return {
    getState: () => stateMachine.getState(),
    getView: () => stateMachine.getView(),
    getDiagnostics: () => {
      const hintCounts: Partial<Record<HintSource, number>> = {};
      for (const source of registry.sources()) {
        hintCounts[source] = registry.hintsForSource(source).length;
      }
      return {
        mode: stateMachine.getState().mode,
        manualMode: stateMachine.getManualMode(),
        modeProviderStatus: modeProvider?.getStatus() ?? 'not-installed',
        modeProviderSource: modeProvider?.getSource() ?? null,
        layout: layout.id,
        rawMode: modeProvider?.getRawMode(),
        handlerDocument: modeProvider?.getHandlerDocument(),
        helperStatus: stateMachine.getState().helperStatus,
        hintCounts,
        resolvedHintCount: registry.resolvedCount(),
        panelResolved: panel.isResolved(),
        webviewMessages: panel.getPostedCount(),
        listeningRequested,
        modeProviderLog: modeProvider?.getDebugLog() ?? [],
      };
    },
    pressKey,
  };
}
