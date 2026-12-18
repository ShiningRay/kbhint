import * as path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => {
  const handlers: {
    activeEditor?: unknown;
    onActiveEditor?: (editor: unknown) => void;
  } = {};
  const getExtension = vi.fn();
  const vscode = {
    extensions: { getExtension },
    window: {
      get activeTextEditor() {
        return handlers.activeEditor;
      },
      onDidChangeActiveTextEditor: vi.fn((listener: (editor: unknown) => void) => {
        handlers.onActiveEditor = listener;
        return { dispose: vi.fn() };
      }),
    },
  };
  return { handlers, getExtension, vscode };
});

vi.mock('vscode', () => hoisted.vscode);

import { VimModeProvider, ModeProviderChange } from '../../src/core/modeProvider';

const fakeEditor = { document: { uri: { toString: () => 'file:///x.ts' } } };

afterEach(() => {
  hoisted.getExtension.mockReset();
  hoisted.handlers.activeEditor = undefined;
  vi.useRealTimers();
});

describe('VimModeProvider', () => {
  it('reports not-installed when VSCodeVim is missing', async () => {
    hoisted.getExtension.mockReturnValue(undefined);
    const provider = new VimModeProvider(100);
    const result = await provider.start();
    expect(result.status).toBe('not-installed');
    expect(provider.getStatus()).toBe('not-installed');
    provider.dispose();
  });

  it('reads and maps the numeric Vim mode', async () => {
    vi.useFakeTimers();
    const vimState = { currentMode: 0 };
    const handler = { vimState };
    const getAndUpdateModeHandler = vi.fn(async () => handler);
    hoisted.getExtension.mockReturnValue({
      isActive: true,
      exports: { getAndUpdateModeHandler },
    });
    hoisted.handlers.activeEditor = fakeEditor;

    const provider = new VimModeProvider(100);
    const changes: ModeProviderChange[] = [];
    provider.onDidChange((change) => changes.push(change));
    await provider.start();
    expect(provider.getMode()).toBe('Normal');
    expect(provider.getStatus()).toBe('active');

    vimState.currentMode = 1;
    await vi.advanceTimersByTimeAsync(100);
    expect(provider.getMode()).toBe('Insert');

    vimState.currentMode = 4;
    await vi.advanceTimersByTimeAsync(100);
    expect(provider.getMode()).toBe('VisualLine');

    vimState.currentMode = 6;
    await vi.advanceTimersByTimeAsync(100);
    expect(provider.getMode()).toBe('Commandline');

    vimState.currentMode = 12;
    await vi.advanceTimersByTimeAsync(100);
    expect(provider.getMode()).toBe('Disabled');

    // Polling an unchanged mode must not emit (no idle rendering churn).
    const emitted = changes.length;
    await vi.advanceTimersByTimeAsync(500);
    expect(changes.length).toBe(emitted);

    expect(changes.map((c) => c.mode)).toEqual(['Normal', 'Insert', 'VisualLine', 'Commandline', 'Disabled']);
    provider.dispose();
  });

  it('falls back to api-unavailable when the export is missing', async () => {
    hoisted.getExtension.mockReturnValue({
      isActive: true,
      exports: {},
      extensionPath: '/ext/vim',
      packageJSON: { main: './dist/extension' },
    });
    hoisted.handlers.activeEditor = fakeEditor;
    const provider = new VimModeProvider(100, () => {
      throw new Error('module not cached');
    });
    const result = await provider.start();
    expect(result.status).toBe('api-unavailable');
    provider.dispose();
  });

  it('loads the VSCodeVim module when activate() returns no API', async () => {
    const vimState = { currentMode: 0 };
    const moduleLoader = vi.fn(() => ({
      getAndUpdateModeHandler: vi.fn(async () => ({ vimState })),
    }));
    hoisted.getExtension.mockReturnValue({
      isActive: true,
      exports: undefined,
      extensionPath: '/ext/vim',
      packageJSON: { main: './dist/extension' },
    });
    hoisted.handlers.activeEditor = fakeEditor;

    const provider = new VimModeProvider(100, moduleLoader);
    const result = await provider.start();
    expect(result.status).toBe('active');
    expect(provider.getMode()).toBe('Normal');
    expect(provider.getSource()).toBe('module');
    expect(moduleLoader).toHaveBeenCalledWith(path.join('/ext/vim', 'dist', 'extension'));
    provider.dispose();
  });

  it('prefers the activate() export and never loads the module', async () => {
    const moduleLoader = vi.fn();
    hoisted.getExtension.mockReturnValue({
      isActive: true,
      exports: { getAndUpdateModeHandler: vi.fn(async () => ({ vimState: { currentMode: 1 } })) },
      extensionPath: '/ext/vim',
      packageJSON: { main: './dist/extension' },
    });
    hoisted.handlers.activeEditor = fakeEditor;

    const provider = new VimModeProvider(100, moduleLoader);
    await provider.start();
    expect(provider.getSource()).toBe('exports');
    expect(provider.getMode()).toBe('Insert');
    expect(moduleLoader).not.toHaveBeenCalled();
    provider.dispose();
  });

  it('falls back when getAndUpdateModeHandler throws', async () => {
    hoisted.getExtension.mockReturnValue({
      isActive: true,
      exports: { getAndUpdateModeHandler: vi.fn(async () => Promise.reject(new Error('boom'))) },
    });
    hoisted.handlers.activeEditor = fakeEditor;
    const provider = new VimModeProvider(100);
    const result = await provider.start();
    expect(result.status).toBe('api-unavailable');
    expect(result.detail).toContain('boom');
    provider.dispose();
  });

  it('does not call into VSCodeVim without an active editor', async () => {
    const getAndUpdateModeHandler = vi.fn();
    hoisted.getExtension.mockReturnValue({
      isActive: true,
      exports: { getAndUpdateModeHandler },
    });
    hoisted.handlers.activeEditor = undefined;
    const provider = new VimModeProvider(100);
    const result = await provider.start();
    expect(result.status).toBe('no-editor');
    expect(getAndUpdateModeHandler).not.toHaveBeenCalled();
    provider.dispose();
  });

  it('activates VSCodeVim when it is not active yet', async () => {
    const activate = vi.fn(async () => undefined);
    hoisted.getExtension.mockReturnValue({
      isActive: false,
      activate,
      exports: { getAndUpdateModeHandler: vi.fn(async () => ({ vimState: { currentMode: 2 } })) },
    });
    hoisted.handlers.activeEditor = fakeEditor;
    const provider = new VimModeProvider(100);
    await provider.start();
    expect(activate).toHaveBeenCalledTimes(1);
    expect(provider.getMode()).toBe('Visual');
    provider.dispose();
  });
});
