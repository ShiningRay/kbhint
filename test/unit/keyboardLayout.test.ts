import { describe, expect, it } from 'vitest';
import ansi60 from '../../data/layouts/ansi60.json';
import colemak from '../../data/layouts/colemak.json';
import { canonicalizeRawEvent } from '../../src/core/keyCanonicalizer';
import {
  capKeyForToken,
  createLayoutMap,
  labelForCode,
  RawLayoutDefinition,
  resolveLayout,
} from '../../src/core/keyboardLayout';
import { KeyToken, RawKeyEvent } from '../../src/core/types';

const definitions: Record<string, RawLayoutDefinition> = {
  ansi60: ansi60 as unknown as RawLayoutDefinition,
  colemak: colemak as unknown as RawLayoutDefinition,
};

const usLayout = resolveLayout(definitions, 'ansi60');
const colemakLayout = resolveLayout(definitions, 'colemak');
const us = createLayoutMap(usLayout);
const cole = createLayoutMap(colemakLayout);

function raw(code: string, modifiers: RawKeyEvent['modifiers'] = []): RawKeyEvent {
  return { type: 'keydown', code, key: '', modifiers, time: 0 };
}

function token(key: string, code = key): KeyToken {
  return { code, key, modifiers: [] };
}

describe('resolveLayout', () => {
  it('inherits rows from the extended layout', () => {
    expect(colemakLayout.name).toBe('Colemak (ANSI 60%)');
    expect(colemakLayout.rows).toEqual(usLayout.rows);
  });

  it('rejects unknown layouts', () => {
    expect(() => resolveLayout(definitions, 'nope')).toThrow(/unknown keyboard layout/);
  });
});

describe('createLayoutMap (US)', () => {
  it('keeps the existing US mapping', () => {
    expect(us.baseForCode('KeyQ')).toBe('q');
    expect(us.baseForCode('KeyN')).toBe('n');
    expect(us.baseForCode('Semicolon')).toBe(';');
    expect(us.shiftedForBase('g')).toBe('G');
    expect(us.shiftedForBase('4')).toBe('$');
    expect(us.codeForBase('n')).toBe('KeyN');
    expect(us.codeForShifted('$')).toBe('Digit4');
    expect(us.labelForCode('KeyK')).toBe('K');
    expect(us.labelForCode('Escape')).toBe('Esc');
  });
});

describe('createLayoutMap (Colemak)', () => {
  it('maps physical codes to Colemak letters', () => {
    expect(cole.baseForCode('KeyE')).toBe('f');
    expect(cole.baseForCode('KeyR')).toBe('p');
    expect(cole.baseForCode('KeyN')).toBe('k');
    expect(cole.baseForCode('KeyP')).toBe(';');
    expect(cole.baseForCode('Semicolon')).toBe('o');
  });

  it('keeps unmoved keys on their US letters', () => {
    expect(cole.baseForCode('KeyQ')).toBe('q');
    expect(cole.baseForCode('KeyA')).toBe('a');
    expect(cole.baseForCode('KeyH')).toBe('h');
    expect(cole.baseForCode('Digit1')).toBe('1');
    expect(cole.baseForCode('Escape')).toBe('escape');
  });

  it('resolves shifted characters', () => {
    expect(cole.shiftedForBase('f')).toBe('F');
    expect(cole.shiftedForBase(';')).toBe(':');
    expect(cole.shiftedForBase('o')).toBe('O');
    expect(cole.shiftedForBase('4')).toBe('$');
  });

  it('reverses letters and symbols back to physical codes', () => {
    expect(cole.codeForBase('f')).toBe('KeyE');
    expect(cole.codeForBase('k')).toBe('KeyN');
    expect(cole.codeForBase('o')).toBe('Semicolon');
    expect(cole.codeForBase('a')).toBe('KeyA');
    expect(cole.codeForShifted('F')).toBe('KeyE');
    expect(cole.codeForShifted(':')).toBe('KeyP');
    expect(cole.codeForShifted('O')).toBe('Semicolon');
    expect(cole.codeForShifted('$')).toBe('Digit4');
  });

  it('labels caps with layout legends', () => {
    expect(labelForCode(colemakLayout, 'KeyE')).toBe('F');
    expect(labelForCode(colemakLayout, 'KeyN')).toBe('K');
    expect(labelForCode(colemakLayout, 'KeyP')).toBe(';');
    expect(labelForCode(colemakLayout, 'KeyA')).toBe('A');
    expect(labelForCode(colemakLayout, 'Digit4')).toBe('4');
    expect(labelForCode(colemakLayout, 'Escape')).toBe('Esc');
  });
});

describe('canonicalizeRawEvent with a layout', () => {
  it('translates Colemak codes to the characters they produce', () => {
    expect(canonicalizeRawEvent(raw('KeyN'), cole)).toMatchObject({ key: 'k', modifiers: [] });
    expect(canonicalizeRawEvent(raw('KeyE', ['Shift']), cole)).toMatchObject({
      key: 'F',
      modifiers: [],
    });
    expect(canonicalizeRawEvent(raw('KeyP', ['Shift']), cole)).toMatchObject({
      key: ':',
      modifiers: [],
    });
    expect(canonicalizeRawEvent(raw('Semicolon', ['Shift']), cole)).toMatchObject({
      key: 'O',
      modifiers: [],
    });
  });

  it('keeps Ctrl semantics for shifted letters', () => {
    expect(canonicalizeRawEvent(raw('KeyE', ['Ctrl', 'Shift']), cole)).toMatchObject({
      key: 'f',
      modifiers: ['Ctrl'],
    });
  });

  it('does not affect special keys', () => {
    expect(canonicalizeRawEvent(raw('Escape'), cole)).toMatchObject({ key: 'escape' });
    expect(canonicalizeRawEvent(raw('Tab', ['Shift']), cole)).toMatchObject({
      key: 'tab',
      modifiers: ['Shift'],
    });
  });
});

describe('capKeyForToken', () => {
  it('places Vim hints on the keys that produce the letter', () => {
    expect(capKeyForToken(cole, token('k', 'KeyK'))).toBe('n');
    expect(capKeyForToken(cole, token('h', 'KeyH'))).toBe('h');
    expect(capKeyForToken(cole, token('j', 'KeyJ'))).toBe('y');
    expect(capKeyForToken(cole, token('l', 'KeyL'))).toBe('u');
    expect(capKeyForToken(cole, token('n', 'KeyJ'))).toBe('j');
    expect(capKeyForToken(cole, token('G', 'KeyG'))).toBe('t');
    expect(capKeyForToken(cole, token(':', 'Semicolon'))).toBe('p');
    expect(capKeyForToken(cole, token('o', 'KeyO'))).toBe(';');
  });

  it('keeps modifier caps in place', () => {
    expect(capKeyForToken(cole, token('control', 'ControlLeft'))).toBe('control');
    expect(capKeyForToken(cole, token('escape', 'Escape'))).toBe('escape');
  });

  it('falls back to the physical code for unknown keys', () => {
    expect(capKeyForToken(cole, token('f13', 'F13'))).toBe('f13');
  });
});
