import { describe, expect, it } from 'vitest';
import { keybindingsToHints, platformKey, RawKeybinding } from '../../src/config/vscodeKeybindings';

describe('platformKey', () => {
  const binding: RawKeybinding = { key: 'ctrl+k', mac: 'cmd+k', win: 'ctrl+k', linux: 'ctrl+k' };

  it('selects the platform override', () => {
    expect(platformKey(binding, 'darwin')).toBe('cmd+k');
    expect(platformKey(binding, 'win32')).toBe('ctrl+k');
    expect(platformKey(binding, 'linux')).toBe('ctrl+k');
  });

  it('falls back to key', () => {
    expect(platformKey({ key: 'ctrl+p' }, 'darwin')).toBe('ctrl+p');
    expect(platformKey({ mac: 'cmd+p' }, 'darwin')).toBe('cmd+p');
    expect(platformKey({ mac: 'cmd+p' }, 'linux')).toBeUndefined();
  });
});

describe('keybindingsToHints', () => {
  const bindings: RawKeybinding[] = [
    { key: 'ctrl+a', command: 'first.command' },
    { key: 'a', command: 'plain.character' },
    { key: 'ctrl+a', command: 'second.command' },
    { key: 'ctrl+shift+p', command: 'workbench.action.showCommands', when: 'editorTextFocus' },
    { command: 'no.key' },
  ];

  const hints = keybindingsToHints(bindings, {
    source: 'vscode-user',
    idPrefix: 'test',
    confidence: (binding) => (binding.when !== undefined ? 'approximate' : 'exact'),
    platform: 'darwin',
    modes: ['Normal'],
  });

  it('skips plain characters and incomplete entries', () => {
    expect(hints.some((h) => h.label === 'Plain Character')).toBe(false);
    expect(hints.some((h) => h.command === 'no.key')).toBe(false);
  });

  it('keeps the last binding for a duplicate sequence', () => {
    const ctrlA = hints.filter((h) => h.sequence.length === 1 && h.sequence[0].key === 'a');
    expect(ctrlA).toHaveLength(1);
    expect(ctrlA[0].command).toBe('second.command');
  });

  it('marks conditional bindings as approximate', () => {
    const palette = hints.find((h) => h.command === 'workbench.action.showCommands');
    expect(palette?.confidence).toBe('approximate');
    expect(palette?.description).toContain('when: editorTextFocus');
    expect(palette?.modes).toEqual(['Normal']);
  });

  it('uses exact confidence when no when clause exists', () => {
    expect(hints.find((h) => h.command === 'second.command')?.confidence).toBe('exact');
  });
});
