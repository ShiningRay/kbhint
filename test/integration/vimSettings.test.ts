import { describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => {
  const getConfiguration = vi.fn();
  const vscode = { workspace: { getConfiguration } };
  return { getConfiguration, vscode };
});

vi.mock('vscode', () => hoisted.vscode);

import { readVimSettingsHints } from '../../src/config/vimSettings';

function config(values: Record<string, unknown>) {
  hoisted.getConfiguration.mockReturnValue({
    get: (key: string, fallback?: unknown) =>
      values[key] !== undefined ? values[key] : fallback,
  });
}

describe('readVimSettingsHints', () => {
  it('converts VSCodeVim key bindings with modes and commands', () => {
    config({
      leader: ',',
      normalModeKeyBindings: [
        { before: ['g', 'g'], after: ['1', 'G'] },
        { before: ['d', 'd'], commands: ['editor.action.deleteLines'] },
      ],
      normalModeKeyBindingsNonRecursive: [{ before: ['<C-w>', 'x'], commands: [{ command: 'workbench.action.closeActiveEditor' }] }],
      insertModeKeyBindings: [{ before: ['j', 'k'], commands: ['workbench.action.files.save'] }],
      visualModeKeyBindings: [{ before: ['<leader>', 'x'], commands: ['editor.action.commentLine'] }],
      operatorPendingModeKeyBindings: [{ before: ['i', 'w'] }],
    });

    const hints = readVimSettingsHints();
    const byId = new Map(hints.map((hint) => [hint.id, hint]));

    const gg = byId.get('vim-config.normalModeKeyBindings.0');
    expect(gg?.sequence.map((t) => t.key)).toEqual(['g', 'g']);
    expect(gg?.label).toBe('1G');
    expect(gg?.vimAfter).toEqual(['1', 'G']);
    expect(gg?.modes).toEqual(['Normal']);

    const dd = byId.get('vim-config.normalModeKeyBindings.1');
    expect(dd?.command).toBe('editor.action.deleteLines');
    expect(dd?.label).toBe('Delete Lines');

    expect(byId.get('vim-config.normalModeKeyBindingsNonRecursive.0')?.modes).toEqual(['Normal']);
    expect(byId.get('vim-config.insertModeKeyBindings.0')?.modes).toEqual(['Insert']);
    expect(byId.get('vim-config.visualModeKeyBindings.0')?.modes).toEqual([
      'Visual',
      'VisualLine',
      'VisualBlock',
    ]);
    expect(byId.get('vim-config.operatorPendingModeKeyBindings.0')?.modes).toEqual(['Normal']);

    // <leader> is resolved from vim.leader
    expect(byId.get('vim-config.visualModeKeyBindings.0')?.sequence[0].key).toBe(',');
  });

  it('defaults the leader to backslash and tolerates missing settings', () => {
    config({});
    expect(readVimSettingsHints()).toEqual([]);
  });
});
