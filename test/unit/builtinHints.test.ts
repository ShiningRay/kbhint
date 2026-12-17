import { describe, expect, it } from 'vitest';
import { loadBuiltinHints } from '../../src/core/builtinHints';
import { VIM_MODES } from '../../src/core/types';

describe('builtin hints', () => {
  const hints = loadBuiltinHints();

  it('loads a curated set for each main mode', () => {
    expect(hints.length).toBeGreaterThan(100);
    for (const mode of ['Normal', 'Insert', 'Visual'] as const) {
      expect(hints.some((h) => h.modes.includes(mode))).toBe(true);
    }
  });

  it('has unique ids and non-empty sequences', () => {
    const ids = hints.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const hint of hints) {
      expect(hint.sequence.length).toBeGreaterThan(0);
      expect(hint.label.length).toBeGreaterThan(0);
      expect(hint.source).toBe('builtin');
    }
  });

  it('only uses known modes', () => {
    for (const hint of hints) {
      for (const mode of hint.modes) {
        expect(VIM_MODES).toContain(mode);
      }
    }
  });

  it('covers the operator-pending and window prefixes', () => {
    expect(hints.some((h) => h.id === 'vim.normal.dd')).toBe(true);
    expect(hints.some((h) => h.id === 'vim.normal.ctrl-w-s')).toBe(true);
    expect(hints.some((h) => h.id === 'vim.insert.escape')).toBe(true);
    expect(hints.some((h) => h.id === 'vim.visual.y')).toBe(true);
  });
});
