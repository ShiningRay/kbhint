import { describe, expect, it } from 'vitest';
import { PrefixMatcher } from '../../src/core/prefixMatcher';
import { tokenId } from '../../src/core/keyCanonicalizer';
import { hint } from '../helpers';

const hints = [
  hint('h', 'Normal', 'h'),
  hint('d', 'Normal', 'd'),
  hint('dd', 'Normal', 'dd'),
  hint('dw', 'Normal', 'dw'),
  hint('cw', 'Normal', '<C-w>'),
  hint('cws', 'Normal', '<C-w>s'),
];

describe('PrefixMatcher', () => {
  const matcher = new PrefixMatcher(hints);

  it('matches an exact hint', () => {
    const result = matcher.match(hints[0].sequence);
    expect(result).toEqual({ kind: 'exact', hintIds: ['h'] });
  });

  it('returns next tokens for a prefix', () => {
    const result = matcher.match(hints[1].sequence);
    expect(result.kind).toBe('prefix');
    if (result.kind === 'prefix') {
      expect(result.hintIds).toEqual(['d']);
      expect(result.nextTokenIds).toEqual([tokenId(hints[2].sequence[1]), tokenId(hints[3].sequence[1])]);
    }
  });

  it('matches modifier prefixes', () => {
    const result = matcher.match(hints[4].sequence);
    expect(result.kind).toBe('prefix');
    if (result.kind === 'prefix') {
      expect(result.nextTokenIds).toEqual(['s']);
    }
  });

  it('returns none for unknown sequences', () => {
    expect(matcher.match([{ code: 'KeyX', key: 'x', modifiers: [] }])).toEqual({ kind: 'none' });
    expect(matcher.match([])).toEqual({ kind: 'prefix', hintIds: [], nextTokenIds: [tokenId(hints[0].sequence[0]), tokenId(hints[1].sequence[0]), tokenId(hints[4].sequence[0])] });
  });

  it('lists hints under a prefix and finds the shortest', () => {
    const under = matcher.hintsWithPrefix(hints[1].sequence);
    expect(under.map((h) => h.id).sort()).toEqual(['d', 'dd', 'dw']);
    expect(matcher.shortestHintWithPrefix(hints[1].sequence)?.id).toBe('d');
  });

  it('rebuilds cleanly', () => {
    const local = new PrefixMatcher(hints);
    local.rebuild([hint('x', 'Normal', 'x')]);
    expect(local.size).toBe(1);
    expect(local.match([{ code: 'KeyX', key: 'x', modifiers: [] }]).kind).toBe('exact');
  });
});
