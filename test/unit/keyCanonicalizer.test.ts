import { describe, expect, it } from 'vitest';
import {
  baseKeyFromCode,
  canonicalizeRawEvent,
  foldShift,
  formatToken,
  normalizeModifiers,
  sameModifiers,
  tokenId,
} from '../../src/core/keyCanonicalizer';
import { RawKeyEvent } from '../../src/core/types';

function raw(code: string, modifiers: RawKeyEvent['modifiers'] = []): RawKeyEvent {
  return { type: 'keydown', code, key: '', modifiers, time: 0 };
}

describe('baseKeyFromCode', () => {
  it('maps letters, digits and punctuation', () => {
    expect(baseKeyFromCode('KeyA')).toBe('a');
    expect(baseKeyFromCode('Digit1')).toBe('1');
    expect(baseKeyFromCode('Backquote')).toBe('`');
    expect(baseKeyFromCode('Semicolon')).toBe(';');
  });

  it('maps special and modifier keys', () => {
    expect(baseKeyFromCode('Escape')).toBe('escape');
    expect(baseKeyFromCode('ArrowLeft')).toBe('left');
    expect(baseKeyFromCode('ControlLeft')).toBe('control');
    expect(baseKeyFromCode('F5')).toBe('f5');
    expect(baseKeyFromCode('Numpad7')).toBe('numpad7');
  });
});

describe('normalizeModifiers', () => {
  it('dedupes and orders modifiers', () => {
    expect(normalizeModifiers(['Shift', 'Ctrl', 'Shift'])).toEqual(['Ctrl', 'Shift']);
  });

  it('compares modifier sets', () => {
    expect(sameModifiers(['Shift', 'Ctrl'], ['Ctrl', 'Shift'])).toBe(true);
    expect(sameModifiers(['Ctrl'], ['Ctrl', 'Alt'])).toBe(false);
  });
});

describe('foldShift', () => {
  it('folds shift into letters, digits and punctuation', () => {
    expect(foldShift('g', ['Shift'])).toEqual({ key: 'G', modifiers: [] });
    expect(foldShift('1', ['Shift'])).toEqual({ key: '!', modifiers: [] });
    expect(foldShift(';', ['Shift'])).toEqual({ key: ':', modifiers: [] });
  });

  it('keeps shift for non-printable keys', () => {
    expect(foldShift('tab', ['Shift'])).toEqual({ key: 'tab', modifiers: ['Shift'] });
  });

  it('keeps other modifiers', () => {
    expect(foldShift('p', ['Ctrl', 'Shift'])).toEqual({ key: 'p', modifiers: ['Ctrl'] });
  });
});

describe('canonicalizeRawEvent', () => {
  it('never carries input text and folds shift for letters', () => {
    const event = canonicalizeRawEvent(raw('KeyG', ['Shift']));
    expect(event).toEqual({ code: 'KeyG', key: 'G', modifiers: [] });
  });

  it('normalizes left/right modifiers away', () => {
    const event = canonicalizeRawEvent(raw('ControlLeft', ['Shift']));
    expect(event).toEqual({ code: 'ControlLeft', key: 'control', modifiers: [] });
  });

  it('keeps Alt and Meta', () => {
    expect(canonicalizeRawEvent(raw('KeyX', ['Alt', 'Meta'])).modifiers).toEqual([
      'Alt',
      'Meta',
    ]);
  });

  it('keeps shift on special keys', () => {
    expect(canonicalizeRawEvent(raw('Tab', ['Shift']))).toEqual({
      code: 'Tab',
      key: 'tab',
      modifiers: ['Shift'],
    });
  });
});

describe('formatToken', () => {
  it('formats plain and modified keys', () => {
    expect(formatToken({ code: 'KeyD', key: 'd', modifiers: [] })).toBe('d');
    expect(formatToken({ code: 'KeyG', key: 'G', modifiers: [] })).toBe('G');
    expect(formatToken({ code: 'KeyW', key: 'w', modifiers: ['Ctrl'] })).toBe('<C-w>');
    expect(formatToken({ code: 'KeyP', key: 'P', modifiers: ['Ctrl'] })).toBe('<C-P>');
    expect(formatToken({ code: 'Escape', key: 'escape', modifiers: [] })).toBe('<Esc>');
    expect(formatToken({ code: 'Tab', key: 'tab', modifiers: ['Shift'] })).toBe('<S-Tab>');
    expect(formatToken({ code: 'ArrowLeft', key: 'left', modifiers: ['Ctrl'] })).toBe(
      '<C-Left>',
    );
  });

  it('builds stable token ids', () => {
    expect(tokenId({ code: 'x', key: 'w', modifiers: ['Shift', 'Ctrl'] })).toBe('Ctrl+Shift+w');
    expect(tokenId({ code: 'x', key: 'd', modifiers: [] })).toBe('d');
  });
});
