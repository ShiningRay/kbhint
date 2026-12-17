import { describe, expect, it } from 'vitest';
import {
  parseVSCodeKeybinding,
  parseVimKeySequence,
} from '../../src/core/keySequenceParser';
import { formatToken } from '../../src/core/keyCanonicalizer';

function format(sequence: ReturnType<typeof parseVimKeySequence>): string[] {
  return sequence.map(formatToken);
}

describe('parseVimKeySequence', () => {
  it('parses plain characters', () => {
    expect(format(parseVimKeySequence('gg'))).toEqual(['g', 'g']);
    expect(format(parseVimKeySequence('dd'))).toEqual(['d', 'd']);
    expect(format(parseVimKeySequence('G'))).toEqual(['G']);
  });

  it('parses angle notation', () => {
    expect(format(parseVimKeySequence('<C-w>s'))).toEqual(['<C-w>', 's']);
    expect(format(parseVimKeySequence('<Esc>'))).toEqual(['<Esc>']);
    expect(format(parseVimKeySequence('<CR>'))).toEqual(['<CR>']);
    expect(format(parseVimKeySequence('<S-Tab>'))).toEqual(['<S-Tab>']);
    expect(format(parseVimKeySequence('<C-S-p>'))).toEqual(['<C-p>']);
  });

  it('accepts VSCodeVim before arrays', () => {
    expect(format(parseVimKeySequence(['g', 'g']))).toEqual(['g', 'g']);
    expect(format(parseVimKeySequence(['<C-w>', 'v']))).toEqual(['<C-w>', 'v']);
  });

  it('resolves <leader> from options', () => {
    expect(format(parseVimKeySequence('<leader>d'))).toEqual(['\\', 'd']);
    expect(format(parseVimKeySequence('<leader>d', { leader: ',' }))).toEqual([',', 'd']);
  });

  it('treats unknown angle text literally', () => {
    expect(format(parseVimKeySequence('<nope>'))).toEqual(['<', 'n', 'o', 'p', 'e', '>']);
  });
});

describe('parseVSCodeKeybinding', () => {
  it('parses modifier chords', () => {
    expect(format(parseVSCodeKeybinding('ctrl+shift+p'))).toEqual(['<C-p>']);
    expect(format(parseVSCodeKeybinding('cmd+k'))).toEqual(['<M-k>']);
    expect(format(parseVSCodeKeybinding('alt+left'))).toEqual(['<A-Left>']);
    expect(format(parseVSCodeKeybinding('shift+escape'))).toEqual(['<S-Esc>']);
  });

  it('parses chorded bindings', () => {
    expect(format(parseVSCodeKeybinding('ctrl+k ctrl+s'))).toEqual(['<C-k>', '<C-s>']);
  });

  it('parses punctuation and OEM names', () => {
    expect(format(parseVSCodeKeybinding('ctrl+;'))).toEqual(['<C-;>']);
    expect(format(parseVSCodeKeybinding('ctrl+oem_1'))).toEqual(['<C-;>']);
  });

  it('drops unknown chords', () => {
    expect(format(parseVSCodeKeybinding('nope+x'))).toEqual([]);
  });
});
