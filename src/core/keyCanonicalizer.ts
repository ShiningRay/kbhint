/**
 * Canonical key handling.
 *
 * Everything here is layout- and platform-independent and free of `vscode`
 * imports so it can run in the extension host, the helper and the webview.
 */
import { KeyToken, Modifier, MODIFIER_ORDER, RawKeyEvent } from './types';

/** Sort and de-duplicate a modifier list. */
export function normalizeModifiers(modifiers: readonly Modifier[]): Modifier[] {
  const set = new Set(modifiers);
  return MODIFIER_ORDER.filter((modifier) => set.has(modifier));
}

/** True when both modifier lists describe the same set. */
export function sameModifiers(a: readonly Modifier[], b: readonly Modifier[]): boolean {
  const left = normalizeModifiers(a);
  const right = normalizeModifiers(b);
  return left.length === right.length && left.every((modifier, index) => modifier === right[index]);
}

/** Stable identity for a token, used by the prefix trie. */
export function tokenId(token: KeyToken): string {
  const modifiers = normalizeModifiers(token.modifiers);
  return modifiers.length === 0 ? token.key : `${modifiers.join('+')}+${token.key}`;
}

/** Stable identity for a whole sequence. */
export function sequenceId(sequence: readonly KeyToken[]): string {
  return sequence.map(tokenId).join(' ');
}

const SHIFTED_DIGITS: Record<string, string> = {
  '1': '!',
  '2': '@',
  '3': '#',
  '4': '$',
  '5': '%',
  '6': '^',
  '7': '&',
  '8': '*',
  '9': '(',
  '0': ')',
};

const SHIFTED_PUNCTUATION: Record<string, string> = {
  '`': '~',
  '-': '_',
  '=': '+',
  '[': '{',
  ']': '}',
  '\\': '|',
  ';': ':',
  "'": '"',
  ',': '<',
  '.': '>',
  '/': '?',
};

const CODE_TO_BASE: Record<string, string> = {
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Space: 'space',
  Enter: 'enter',
  NumpadEnter: 'enter',
  Tab: 'tab',
  Escape: 'escape',
  Backspace: 'backspace',
  CapsLock: 'capslock',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  Home: 'home',
  End: 'end',
  PageUp: 'pageup',
  PageDown: 'pagedown',
  Insert: 'insert',
  Delete: 'delete',
  ControlLeft: 'control',
  ControlRight: 'control',
  AltLeft: 'alt',
  AltRight: 'alt',
  ShiftLeft: 'shift',
  ShiftRight: 'shift',
  MetaLeft: 'meta',
  MetaRight: 'meta',
  OSLeft: 'meta',
  OSRight: 'meta',
};

/** Derive the canonical base key from a physical code. */
export function baseKeyFromCode(code: string): string {
  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3).toLowerCase();
  }
  if (/^Digit[0-9]$/.test(code)) {
    return code.slice(5);
  }
  if (/^Numpad[0-9]$/.test(code)) {
    return `numpad${code.slice(6)}`;
  }
  if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) {
    return code.toLowerCase();
  }
  const known = CODE_TO_BASE[code];
  if (known !== undefined) {
    return known;
  }
  return code.toLowerCase();
}

const BASE_TO_CODE: Record<string, string> = Object.fromEntries(
  Object.entries(CODE_TO_BASE).map(([code, base]) => [base, code]),
);

/**
 * Physical DOM-style code for a canonical key, used when hints are written as
 * text and still need to map back to a physical key cap.
 */
export function physicalCodeForKey(key: string): string {
  if (/^[a-zA-Z]$/.test(key)) {
    return `Key${key.toUpperCase()}`;
  }
  if (/^[0-9]$/.test(key)) {
    return `Digit${key}`;
  }
  const shiftedDigit = Object.entries(SHIFTED_DIGITS).find(([, symbol]) => symbol === key);
  if (shiftedDigit !== undefined) {
    return `Digit${shiftedDigit[0]}`;
  }
  const shiftedPunctuation = Object.entries(SHIFTED_PUNCTUATION).find(
    ([, symbol]) => symbol === key,
  );
  if (shiftedPunctuation !== undefined) {
    return BASE_TO_CODE[shiftedPunctuation[0]] ?? key;
  }
  const known = BASE_TO_CODE[key];
  if (known !== undefined) {
    return known;
  }
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(key)) {
    return key.toUpperCase();
  }
  if (/^numpad[0-9]$/.test(key)) {
    return `Numpad${key.slice(6)}`;
  }
  return key;
}

/** True for keys that are themselves modifiers. */
export function isModifierKey(key: string): key is 'control' | 'alt' | 'shift' | 'meta' {
  return key === 'control' || key === 'alt' || key === 'shift' || key === 'meta';
}

/** Map a modifier key id to its normalized modifier name. */
export function modifierForModifierKey(key: string): Modifier | undefined {
  switch (key) {
    case 'control':
      return 'Ctrl';
    case 'alt':
      return 'Alt';
    case 'shift':
      return 'Shift';
    case 'meta':
      return 'Meta';
    default:
      return undefined;
  }
}

function isPrintableBase(key: string): boolean {
  return key.length === 1;
}

/**
 * Fold Shift into the key for printable keys, mirroring Vim notation:
 * `Shift+g` -> `G`, `Shift+1` -> `!`. Non-printable keys keep Shift as a
 * modifier (`<S-Tab>`).
 */
export function foldShift(
  key: string,
  modifiers: readonly Modifier[],
  shiftedForKey?: (base: string) => string | undefined,
): {
  key: string;
  modifiers: Modifier[];
} {
  const normalized = normalizeModifiers(modifiers);
  let folded = key;
  let remaining = normalized;

  if (normalized.includes('Shift') && isPrintableBase(key)) {
    const fromLayout = shiftedForKey?.(key);
    if (fromLayout !== undefined) {
      folded = fromLayout;
    } else if (/[a-z]/.test(key)) {
      folded = key.toUpperCase();
    } else if (SHIFTED_DIGITS[key] !== undefined) {
      folded = SHIFTED_DIGITS[key];
    } else if (SHIFTED_PUNCTUATION[key] !== undefined) {
      folded = SHIFTED_PUNCTUATION[key];
    }
    remaining = normalized.filter((modifier) => modifier !== 'Shift');
  }

  // Vim treats <C-p> and <C-P> as the same control key.
  if (remaining.includes('Ctrl') && /^[A-Z]$/.test(folded)) {
    folded = folded.toLowerCase();
  }

  return { key: folded, modifiers: remaining };
}

/**
 * Turn a raw helper event into a canonical token.
 *
 * Text produced by input methods is never used; only the physical code and
 * the modifier flags matter. When a non-US letter layout is supplied, the
 * physical code is translated to that layout's character first.
 */
export function canonicalizeRawEvent(raw: RawKeyEvent, legend?: KeyLegendSource): KeyToken {
  const base = legend?.baseForCode(raw.code) ?? baseKeyFromCode(raw.code);

  if (isModifierKey(base)) {
    return { code: raw.code, key: base, modifiers: [] };
  }

  const folded = foldShift(base, raw.modifiers, legend?.shiftedForBase);
  return { code: raw.code, key: folded.key, modifiers: folded.modifiers };
}

const SPECIAL_DISPLAY: Record<string, string> = {
  escape: 'Esc',
  enter: 'CR',
  tab: 'Tab',
  backspace: 'BS',
  space: 'Space',
  capslock: 'CapsLock',
  left: 'Left',
  right: 'Right',
  up: 'Up',
  down: 'Down',
  home: 'Home',
  end: 'End',
  pageup: 'PageUp',
  pagedown: 'PageDown',
  insert: 'Insert',
  delete: 'Del',
  control: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
  meta: 'Meta',
};

/** Human/Vim-readable form of a token, e.g. `d`, `G`, `<C-w>`, `<Esc>`. */
export function formatToken(token: KeyToken): string {
  const modifiers = normalizeModifiers(token.modifiers);
  const isSpecial = token.key.length > 1;
  const display = SPECIAL_DISPLAY[token.key] ?? (isSpecial ? capitalize(token.key) : token.key);

  if (modifiers.length === 0) {
    return isSpecial ? `<${display}>` : display;
  }

  const prefix = modifiers.map((modifier) => modifierPrefix(modifier)).join('-');
  return `<${prefix}-${display}>`;
}

function capitalize(value: string): string {
  return value.length === 0 ? value : value[0].toUpperCase() + value.slice(1);
}

function modifierPrefix(modifier: Modifier): string {
  switch (modifier) {
    case 'Ctrl':
      return 'C';
    case 'Alt':
      return 'A';
    case 'Shift':
      return 'S';
    case 'Meta':
      return 'M';
  }
}

const SHIFTED_SYMBOLS = new Set([
  ...Object.values(SHIFTED_DIGITS),
  ...Object.values(SHIFTED_PUNCTUATION),
]);

/** Shifted character for a US base key, or undefined for non-printable keys. */
export function shiftedCharacter(base: string): string | undefined {
  if (/^[a-z]$/.test(base)) {
    return base.toUpperCase();
  }
  return SHIFTED_DIGITS[base] ?? SHIFTED_PUNCTUATION[base];
}

/**
 * Supplies the base/shifted character produced by a physical key. Implemented
 * by the layout module; kept structural so this module stays layout-agnostic.
 */
export interface KeyLegendSource {
  baseForCode(code: string): string;
  shiftedForBase(base: string): string | undefined;
}

/**
 * True for keys that are normally produced with Shift (uppercase letters and
 * shifted symbols). Used to reconcile Vim's case semantics with the physical
 * Shift key.
 */
export function isShiftedKey(key: string): boolean {
  return /^[A-Z]$/.test(key) || SHIFTED_SYMBOLS.has(key);
}

/**
 * Does a token belong to the layer described by the held modifiers?
 *
 * Exact modifier sets match. In addition, while Shift is held, hints that are
 * expressed with Vim case semantics (`G`, `!`, `<C-P>`) match the layer without
 * Shift, because Shift is already encoded in the key itself.
 */
export function matchesModifierLayer(
  token: KeyToken,
  heldModifiers: readonly Modifier[],
): boolean {
  const held = normalizeModifiers(heldModifiers);
  if (sameModifiers(token.modifiers, held)) {
    return true;
  }
  if (!held.includes('Shift')) {
    return false;
  }
  // Shift can be encoded in the key itself (G, !) or, for Ctrl chords, be
  // irrelevant because Vim treats <C-p> and <C-P> the same.
  const shiftEncoded =
    isShiftedKey(token.key) ||
    (token.modifiers.includes('Ctrl') && /^[a-z]$/.test(token.key));
  if (!shiftEncoded) {
    return false;
  }
  return sameModifiers(
    token.modifiers,
    held.filter((modifier) => modifier !== 'Shift'),
  );
}

/** Short display label for a bare key cap (no modifiers). */
export function keyCapLabel(key: string): string {
  switch (key) {
    case 'escape':
      return 'Esc';
    case 'enter':
      return 'Enter';
    case 'tab':
      return 'Tab';
    case 'backspace':
      return '⌫';
    case 'space':
      return '';
    case 'capslock':
      return 'Caps';
    case 'left':
      return '←';
    case 'right':
      return '→';
    case 'up':
      return '↑';
    case 'down':
      return '↓';
    case 'control':
      return 'Ctrl';
    case 'alt':
      return 'Alt';
    case 'shift':
      return 'Shift';
    case 'meta':
      return '⌘';
    case 'pageup':
      return 'PgUp';
    case 'pagedown':
      return 'PgDn';
    case 'insert':
      return 'Ins';
    case 'delete':
      return 'Del';
    case 'home':
      return 'Home';
    case 'end':
      return 'End';
    default:
      return key.toUpperCase();
  }
}
