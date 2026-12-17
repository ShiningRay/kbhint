import { describe, expect, it, vi } from 'vitest';
import { MappingRegistry, SOURCE_PRIORITY } from '../../src/core/mappingRegistry';
import { hint } from '../helpers';

describe('MappingRegistry', () => {
  it('resolves conflicts by source priority per mode', () => {
    const registry = new MappingRegistry();
    registry.setSourceHints('builtin', [
      hint('builtin.d', 'Normal', 'd', { label: 'builtin' }),
      hint('builtin.h', 'Normal', 'h', { label: 'left' }),
    ]);
    registry.setSourceHints('vim-config', [hint('vim.d', 'Normal', 'd', { label: 'vim' })]);
    registry.setSourceHints('user', [hint('user.d', 'Normal', 'd', { label: 'user' })]);

    const normal = registry.hintsForMode('Normal');
    expect(normal.find((h) => h.label === 'user')).toBeDefined();
    expect(normal.find((h) => h.label === 'vim')).toBeUndefined();
    expect(normal.find((h) => h.label === 'builtin')).toBeUndefined();
    expect(normal.find((h) => h.label === 'left')).toBeDefined();
    expect(SOURCE_PRIORITY.user).toBeGreaterThan(SOURCE_PRIORITY['vim-config']);
    expect(SOURCE_PRIORITY.builtin).toBeGreaterThan(SOURCE_PRIORITY['vscode-user']);
  });

  it('does not treat the same sequence in another mode as a conflict', () => {
    const registry = new MappingRegistry();
    registry.setSourceHints('builtin', [
      hint('normal.h', 'Normal', 'h'),
      { ...hint('insert.h', 'Insert', 'h'), label: 'insert h' },
    ]);
    expect(registry.hintsForMode('Normal')).toHaveLength(1);
    expect(registry.hintsForMode('Insert')).toHaveLength(1);
    expect(registry.hintsForMode('Insert')[0].label).toBe('insert h');
  });

  it('notifies on changes and invalidates the cache', () => {
    const registry = new MappingRegistry();
    const listener = vi.fn();
    const unsubscribe = registry.onChange(listener);

    registry.setSourceHints('builtin', [hint('h', 'Normal', 'h')]);
    expect(registry.hintsForMode('Normal')).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(1);

    registry.clearSource('builtin');
    expect(registry.hintsForMode('Normal')).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    registry.setSourceHints('builtin', []);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('keeps sources independent', () => {
    const registry = new MappingRegistry();
    registry.setSourceHints('builtin', [hint('a', 'Normal', 'a')]);
    registry.setSourceHints('user', [hint('b', 'Normal', 'b')]);
    expect(registry.hintsForSource('user').map((h) => h.id)).toEqual(['b']);
    expect(registry.all().map((h) => h.id)).toEqual(['b', 'a']);
    expect(registry.resolvedCount()).toBe(2);
  });
});
