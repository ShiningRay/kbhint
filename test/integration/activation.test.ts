import { describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => {
  const state = {
    settings: {
      enabled: true,
      layout: 'ansi60',
      showOnlyMapped: false,
      prefixTimeout: 1000,
      nativeListener: 'off',
      maxHelperRestarts: 0,
      vimModePollInterval: 1000,
      'import.vimSettings': false,
      'import.vscodeKeybindings': true,
      mappings: [] as unknown[],
      defaultModifiers: [] as string[],
    } as Record<string, unknown>,
    vimSettings: {} as Record<string, unknown>,
    commandHandlers: new Map<string, (...args: unknown[]) => unknown>(),
    posted: [] as Array<{ type: string; [key: string]: unknown }>,
    messageListener: undefined as ((message: unknown) => void) | undefined,
    webviewProvider: undefined as
      | { resolveWebviewView(view: unknown): void }
      | undefined,
    webviewOptions: undefined as unknown,
    configListener: undefined as
      | ((event: { affectsConfiguration(section: string): boolean }) => unknown)
      | undefined,
    outputLines: [] as string[],
  };

  const executeCommand = vi.fn(async () => undefined);
  const statusBar = {
    name: '',
    command: '',
    text: '',
    tooltip: '',
    show: vi.fn(),
    hide: vi.fn(),
    dispose: vi.fn(),
  };

  const configuration = (values: Record<string, unknown>) => ({
    get: (key: string, fallback?: unknown) =>
      values[key] !== undefined ? values[key] : fallback,
  });

  const vscode = {
    Uri: {
      parse: (value: string) => ({ toString: () => value }),
      joinPath: (base: { toString(): string }, ...parts: string[]) => ({
        toString: () => `${base.toString()}/${parts.join('/')}`,
      }),
    },
    StatusBarAlignment: { Left: 1, Right: 2 },
    env: { openExternal: vi.fn(async () => true) },
    extensions: {
      getExtension: vi.fn(() => undefined),
      all: [
        {
          id: 'demo.keys',
          packageJSON: {
            contributes: {
              keybindings: [{ key: 'ctrl+shift+k', command: 'demo.command' }],
            },
          },
        },
      ],
    },
    commands: {
      registerCommand: vi.fn((id: string, handler: (...args: unknown[]) => unknown) => {
        state.commandHandlers.set(id, handler);
        return { dispose: vi.fn() };
      }),
      executeCommand,
      getCommands: vi.fn(async () => [...state.commandHandlers.keys()]),
    },
    window: {
      activeTextEditor: undefined,
      createOutputChannel: vi.fn(() => ({
        appendLine: (line: string) => state.outputLines.push(line),
        dispose: vi.fn(),
      })),
      registerWebviewViewProvider: vi.fn(
        (id: string, provider: typeof state.webviewProvider, options: unknown) => {
          state.webviewProvider = provider;
          state.webviewOptions = options;
          return { dispose: vi.fn() };
        },
      ),
      createStatusBarItem: vi.fn(() => statusBar),
      onDidChangeWindowState: vi.fn(() => ({ dispose: vi.fn() })),
      onDidChangeActiveTextEditor: vi.fn(() => ({ dispose: vi.fn() })),
      showInformationMessage: vi.fn(async () => undefined),
      showWarningMessage: vi.fn(async () => undefined),
      showErrorMessage: vi.fn(async () => undefined),
      setStatusBarMessage: vi.fn(() => ({ dispose: vi.fn() })),
    },
    workspace: {
      getConfiguration: vi.fn((section: string) =>
        configuration(section === 'kbhint' ? state.settings : state.vimSettings),
      ),
      onDidChangeConfiguration: vi.fn((listener: typeof state.configListener) => {
        state.configListener = listener;
        return { dispose: vi.fn() };
      }),
    },
  };

  return { state, vscode, executeCommand, statusBar };
});

vi.mock('vscode', () => hoisted.vscode);

import { activate } from '../../src/extension';

function makeContext() {
  return {
    subscriptions: [] as Array<{ dispose(): void }>,
    extensionUri: { toString: () => '/fake/extension' },
    asAbsolutePath: (relative: string) => `/fake/extension/${relative}`,
  };
}

async function flush(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('extension activation', () => {
  it('wires commands, status bar, webview and configuration together', async () => {
    const { state } = hoisted;
    const context = makeContext();
    await activate(context as never);

    // Commands from the manifest are registered.
    for (const id of [
      'kbhint.showKeyboard',
      'kbhint.importKeybindings',
      'kbhint.importVimSettings',
      'kbhint.diagnoseNativeHelper',
      'kbhint.openAccessibilitySettings',
      'kbhint.toggleListening',
      'kbhint.cycleManualMode',
    ]) {
      expect(state.commandHandlers.has(id)).toBe(true);
    }

    // Without VSCodeVim the panel defaults to VIM OFF so VS Code keybindings
    // drive the keyboard; the mode selector can still switch manually.
    expect(hoisted.statusBar.text).toContain('Disabled');
    expect(hoisted.statusBar.show).toHaveBeenCalled();

    // The webview view provider is registered for the panel view.
    expect(hoisted.vscode.window.registerWebviewViewProvider).toHaveBeenCalledWith(
      'kbhint.keyboard',
      expect.anything(),
      { webviewOptions: { retainContextWhenHidden: true } },
    );
    expect(state.webviewOptions).toEqual({ webviewOptions: { retainContextWhenHidden: true } });

    // Resolve the webview and exchange the initial messages.
    const webview = {
      options: undefined as unknown,
      html: '',
      cspSource: 'vscode-webview://test',
      asWebviewUri: (uri: unknown) => uri,
      postMessage: vi.fn(async (message: (typeof state.posted)[number]) => {
        state.posted.push(message);
        return true;
      }),
      onDidReceiveMessage: vi.fn((listener: (message: unknown) => void) => {
        state.messageListener = listener;
        return { dispose: vi.fn() };
      }),
    };
    const webviewView = {
      webview,
      onDidDispose: vi.fn(() => ({ dispose: vi.fn() })),
    };
    state.webviewProvider?.resolveWebviewView(webviewView);

    expect(webview.html).toContain('Content-Security-Policy');
    expect(webview.html).toContain('webview.js');
    expect(webview.html).toContain('keyboard.css');

    state.messageListener?.({ type: 'ready' });
    expect(state.posted.map((m) => m.type)).toEqual(['layout', 'options', 'view', 'notice']);

    // Manual fallback controls flow back into the state machine.
    state.messageListener?.({ type: 'toggleManualModifier', modifier: 'Ctrl' });
    let last = state.posted.at(-1);
    expect(last?.type).toBe('view');
    expect((last?.view as { modifiers: string[] }).modifiers).toContain('Ctrl');

    state.messageListener?.({ type: 'setManualMode', mode: 'Insert' });
    last = state.posted.at(-1);
    expect((last?.view as { mode: string }).mode).toBe('Insert');
    expect((last?.view as { manualMode: boolean }).manualMode).toBe(true);

    // Configuration changes re-import user mappings.
    state.messageListener?.({ type: 'toggleManualModifier', modifier: 'Ctrl' });
    state.messageListener?.({ type: 'setManualMode', mode: 'Normal' });
    state.settings.mappings = [
      { keys: 'x', label: '测试', command: 'test.command' },
    ];
    await state.configListener?.({
      affectsConfiguration: (section: string) =>
        section === 'kbhint' || section === 'kbhint.mappings',
    });
    await flush();
    last = state.posted.at(-1);
    expect((last?.view as { caps: Record<string, { label?: string }> }).caps.x.label).toBe('测试');

    // Clicking a command hint runs the VS Code command.
    hoisted.executeCommand.mockClear();
    state.messageListener?.({ type: 'pressKey', key: 'x' });
    await flush();
    expect(hoisted.executeCommand).toHaveBeenCalledWith('test.command');

    // Clicking a Vim hint replays the key and mirrors it locally.
    hoisted.vscode.extensions.getExtension.mockReturnValue({ id: 'vscodevim.vim' });
    hoisted.executeCommand.mockClear();
    state.messageListener?.({ type: 'pressKey', key: 'h' });
    await flush();
    expect(hoisted.executeCommand).toHaveBeenCalledWith('vim.remap', { after: ['h'] });
    expect(
      (state.posted.at(-1)?.view as { caps: Record<string, { state: string }> }).caps.h.state,
    ).toBe('active');

    hoisted.executeCommand.mockClear();
    state.messageListener?.({ type: 'pressKey', key: 'd' });
    await flush();
    expect(hoisted.executeCommand).toHaveBeenCalledWith('vim.remap', { after: ['d'] });
    expect((state.posted.at(-1)?.view as { prefix: string[] }).prefix).toEqual(['d']);

    hoisted.executeCommand.mockClear();
    state.messageListener?.({ type: 'pressKey', key: 'w' });
    await flush();
    expect(hoisted.executeCommand).toHaveBeenCalledWith('vim.remap', { after: ['w'] });
    expect((state.posted.at(-1)?.view as { prefix: string[] }).prefix).toEqual([]);

    // Clicking a modifier cap toggles the manual modifier instead of typing it.
    hoisted.executeCommand.mockClear();
    state.messageListener?.({ type: 'pressKey', key: 'control' });
    expect((state.posted.at(-1)?.view as { modifiers: string[] }).modifiers).toContain('Ctrl');
    expect(hoisted.executeCommand).not.toHaveBeenCalled();
    state.messageListener?.({ type: 'pressKey', key: 'control' });

    // Pinned modifiers from kbhint.defaultModifiers.
    state.settings.defaultModifiers = ['Alt'];
    await state.configListener?.({
      affectsConfiguration: (section: string) =>
        section === 'kbhint' || section === 'kbhint.defaultModifiers',
    });
    last = state.posted.at(-1);
    expect((last?.view as { modifiers: string[] }).modifiers).toContain('Alt');
    expect((last?.view as { pinnedModifiers: string[] }).pinnedModifiers).toEqual(['Alt']);
    state.settings.defaultModifiers = [];
    await state.configListener?.({
      affectsConfiguration: (section: string) =>
        section === 'kbhint' || section === 'kbhint.defaultModifiers',
    });

    // Auto-imported extension keybinding shows on the Ctrl+Shift layer.
    state.messageListener?.({ type: 'toggleManualModifier', modifier: 'Ctrl' });
    state.messageListener?.({ type: 'toggleManualModifier', modifier: 'Shift' });
    last = state.posted.at(-1);
    expect((last?.view as { caps: Record<string, { label?: string }> }).caps.k.label).toBe(
      'Command',
    );
    state.messageListener?.({ type: 'toggleManualModifier', modifier: 'Ctrl' });
    state.messageListener?.({ type: 'toggleManualModifier', modifier: 'Shift' });

    // Manual mode cycling.
    state.messageListener?.({ type: 'setManualMode', mode: null });
    state.commandHandlers.get('kbhint.cycleManualMode')?.();
    expect(hoisted.statusBar.text).toContain('Normal');
    state.commandHandlers.get('kbhint.cycleManualMode')?.();
    expect(hoisted.statusBar.text).toContain('Insert');

    // Panel focus command.
    await state.commandHandlers.get('kbhint.showKeyboard')?.();
    expect(hoisted.executeCommand).toHaveBeenCalledWith('kbhint.keyboard.focus');

    // Native listener is off, so no helper process was spawned; the status
    // remains the manual-friendly "stopped" state.
    expect(state.outputLines.some((line) => line.includes('vscodevim'))).toBe(true);
  });
});
