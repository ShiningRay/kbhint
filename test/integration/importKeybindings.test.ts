import { describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => {
  const USER_JSON = `[
    // user bindings
    { "key": "ctrl+shift+p", "command": "workbench.action.showCommands", "when": "editorTextFocus" },
    { "key": "ctrl+k ctrl+s", "command": "workbench.action.files.save" },
    { "key": "a", "command": "plain.character" },
  ]`;
  const DEFAULT_JSON = `[
    { "key": "escape", "command": "workbench.action.focusActivityBar" },
    { "key": "ctrl+\`", "command": "workbench.action.terminal.toggleTerminal" },
  ]`;

  const state: {
    activeEditor?: {
      document: { uri: { toString(): string }; getText(): string };
    };
  } = {};

  const makeEditor = (uri: string, text: string) => ({
    document: { uri: { toString: () => uri }, getText: () => text },
  });

  const executeCommand = vi.fn(async (command: string) => {
    if (command === 'workbench.action.openGlobalKeybindingsFile') {
      state.activeEditor = makeEditor('vscode-userdata:/User/keybindings.json', USER_JSON);
    } else if (command === 'workbench.action.openDefaultKeybindingsFile') {
      state.activeEditor = makeEditor('vscode-userdata:/User/default.json', DEFAULT_JSON);
    } else if (command === 'workbench.action.closeActiveEditor') {
      state.activeEditor = undefined;
    }
  });

  const extensions = [
    {
      id: 'a.b',
      packageJSON: {
        contributes: {
          keybindings: [
            { key: 'ctrl+k', command: 'ext.plain' },
            { key: 'ctrl+m', mac: 'cmd+k', command: 'ext.mac' },
            { key: 'ctrl+j', command: 'ext.conditional', when: 'editorTextFocus' },
          ],
        },
      },
    },
    { id: 'c.d', packageJSON: { contributes: {} } },
    { id: 'e.f' },
  ];

  const vscode = {
    commands: { executeCommand },
    window: {
      get activeTextEditor() {
        return state.activeEditor;
      },
    },
    extensions: { all: extensions },
  };

  return { USER_JSON, DEFAULT_JSON, state, executeCommand, extensions, vscode, makeEditor };
});

vi.mock('vscode', () => hoisted.vscode);

import { importVSCodeKeybindings } from '../../src/config/importKeybindings';

describe('importVSCodeKeybindings', () => {
  it('reads and merges the user, extension and default sources', async () => {
    hoisted.state.activeEditor = undefined;
    hoisted.executeCommand.mockClear();

    const result = await importVSCodeKeybindings();

    expect(result.warnings).toEqual([]);
    expect(result.counts).toEqual({
      'vscode-user': 2,
      'vscode-extension': 3,
      'vscode-default': 2,
    });

    const user = result.hints.filter((h) => h.source === 'vscode-user');
    const palette = user.find((h) => h.command === 'workbench.action.showCommands');
    expect(palette?.confidence).toBe('approximate');
    expect(palette?.description).toContain('editorTextFocus');
    const save = user.find((h) => h.command === 'workbench.action.files.save');
    expect(save?.sequence).toHaveLength(2);
    expect(save?.confidence).toBe('exact');

    const extensionHints = result.hints.filter((h) => h.source === 'vscode-extension');
    expect(extensionHints.some((h) => h.command === 'ext.mac')).toBe(true);
    expect(extensionHints.find((h) => h.command === 'ext.conditional')?.confidence).toBe(
      'approximate',
    );

    const defaults = result.hints.filter((h) => h.source === 'vscode-default');
    expect(defaults.every((h) => h.confidence === 'inferred')).toBe(true);

    // The documents were opened and closed by us.
    expect(hoisted.executeCommand).toHaveBeenCalledWith('workbench.action.openGlobalKeybindingsFile');
    expect(hoisted.executeCommand).toHaveBeenCalledWith('workbench.action.openDefaultKeybindingsFile');
    expect(hoisted.executeCommand).toHaveBeenCalledWith('workbench.action.closeActiveEditor');
  });

  it('does not close a keybindings document that was already open', async () => {
    hoisted.state.activeEditor = hoisted.makeEditor(
      'vscode-userdata:/User/keybindings.json',
      hoisted.USER_JSON,
    );
    hoisted.executeCommand.mockClear();

    await importVSCodeKeybindings();
    const closes = hoisted.executeCommand.mock.calls.filter(
      ([command]) => command === 'workbench.action.closeActiveEditor',
    );
    // Only the default document is closed; the user document stays open.
    expect(closes).toHaveLength(1);
  });

  it('warns instead of throwing on invalid JSONC', async () => {
    hoisted.state.activeEditor = undefined;
    hoisted.executeCommand.mockImplementationOnce(async () => {
      hoisted.state.activeEditor = hoisted.makeEditor('vscode-userdata:/User/keybindings.json', '[ nope');
    });

    const result = await importVSCodeKeybindings();
    expect(result.warnings.some((warning) => warning.includes('invalid JSONC'))).toBe(true);
  });
});
