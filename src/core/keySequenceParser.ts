/**
 * Parsers for Vim notation (`<C-w>`, `gg`, `G`) and VS Code keybinding
 * notation (`ctrl+shift+p`, `cmd+k cmd+s`).
 */
import { foldShift, normalizeModifiers, physicalCodeForKey } from './keyCanonicalizer';
import { KeyToken, Modifier } from './types';

const VIM_NAMED_KEYS: Record<string, string> = {
  esc: 'escape',
  escape: 'escape',
  cr: 'enter',
  enter: 'enter',
  return: 'enter',
  tab: 'tab',
  bs: 'backspace',
  backspace: 'backspace',
  space: 'space',
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  home: 'home',
  end: 'end',
  del: 'delete',
  delete: 'delete',
  ins: 'insert',
  insert: 'insert',
  pageup: 'pageup',
  pgup: 'pageup',
  pagedown: 'pagedown',
  pgdn: 'pagedown',
  lt: '<',
  bar: '|',
  bslash: '\\',
};

const VSCODE_NAMED_KEYS: Record<string, string> = {
  escape: 'escape',
  esc: 'escape',
  tab: 'tab',
  enter: 'enter',
  return: 'enter',
  space: 'space',
  backspace: 'backspace',
  delete: 'delete',
  del: 'delete',
  insert: 'insert',
  home: 'home',
  end: 'end',
  pageup: 'pageup',
  pagedown: 'pagedown',
  up: 'up',
  down: 'down',
  left: 'left',
  right: 'right',
  capslock: 'capslock',
};

function fKey(name: string): string | undefined {
  return /^f([1-9]|1[0-9]|2[0-4])$/.test(name) ? name : undefined;
}

function token(key: string, modifiers: Modifier[] = []): KeyToken {
  const folded = foldShift(key, modifiers);
  return {
    code: physicalCodeForKey(folded.key),
    key: folded.key,
    modifiers: normalizeModifiers(folded.modifiers),
  };
}

function vimModifier(char: string): Modifier | undefined {
  switch (char.toUpperCase()) {
    case 'C':
      return 'Ctrl';
    case 'S':
      return 'Shift';
    case 'A':
      return 'Alt';
    case 'M':
    case 'D':
      return 'Meta';
    default:
      return undefined;
  }
}

function parseVimAngle(inner: string, leader: string): KeyToken | undefined {
  if (inner.toLowerCase() === 'leader') {
    return token(leader);
  }

  const parts = inner.split('-');
  if (parts.length === 1) {
    const name = parts[0].toLowerCase();
    const named = VIM_NAMED_KEYS[name] ?? fKey(name);
    if (named !== undefined) {
      return token(named);
    }
    if (parts[0].length === 1) {
      return token(parts[0]);
    }
    return undefined;
  }

  const modifiers: Modifier[] = [];
  for (const part of parts.slice(0, -1)) {
    const modifier = vimModifier(part);
    if (modifier === undefined) {
      return undefined;
    }
    modifiers.push(modifier);
  }

  const keyPart = parts[parts.length - 1];
  const lower = keyPart.toLowerCase();
  const named = VIM_NAMED_KEYS[lower] ?? fKey(lower);
  if (named !== undefined) {
    return token(named, modifiers);
  }
  if (keyPart.length === 1) {
    return token(keyPart.toLowerCase(), modifiers);
  }
  return undefined;
}

/**
 * Parse a Vim key sequence. Accepts either a notation string or the
 * `before`/`after` string arrays used by VSCodeVim settings.
 */
export function parseVimKeySequence(
  input: string | readonly string[],
  options: { leader?: string } = {},
): KeyToken[] {
  const leader = options.leader ?? '\\';
  const source: string = typeof input === 'string' ? input : input.join('');
  const tokens: KeyToken[] = [];

  let index = 0;
  while (index < source.length) {
    const char = source[index];
    if (char === '<') {
      const close = source.indexOf('>', index + 1);
      if (close !== -1) {
        const parsed = parseVimAngle(source.slice(index + 1, close), leader);
        if (parsed !== undefined) {
          tokens.push(parsed);
          index = close + 1;
          continue;
        }
      }
    }
    tokens.push(token(char));
    index += 1;
  }

  return tokens;
}

function vscodeModifier(name: string): Modifier | undefined {
  switch (name.toLowerCase()) {
    case 'ctrl':
    case 'control':
      return 'Ctrl';
    case 'alt':
    case 'option':
    case 'opt':
      return 'Alt';
    case 'shift':
      return 'Shift';
    case 'cmd':
    case 'command':
    case 'meta':
    case 'win':
    case 'super':
      return 'Meta';
    default:
      return undefined;
  }
}

function parseChord(chord: string): KeyToken | undefined {
  const parts = chord.split('+').filter((part) => part.length > 0);
  if (parts.length === 0) {
    return undefined;
  }

  const modifiers: Modifier[] = [];
  for (const part of parts.slice(0, -1)) {
    const modifier = vscodeModifier(part);
    if (modifier === undefined) {
      return undefined;
    }
    modifiers.push(modifier);
  }

  const keyPart = parts[parts.length - 1];
  const lower = keyPart.toLowerCase();
  const named = VSCODE_NAMED_KEYS[lower] ?? fKey(lower);
  if (named !== undefined) {
    return token(named, modifiers);
  }
  if (keyPart.length === 1) {
    return token(keyPart.toLowerCase(), modifiers);
  }
  // VS Code uses names like `oem_1` for punctuation on some platforms.
  const oem: Record<string, string> = {
    oem_1: ';',
    oem_2: '/',
    oem_3: '`',
    oem_4: '[',
    oem_5: '\\',
    oem_6: ']',
    oem_7: "'",
    oem_comma: ',',
    oem_period: '.',
    oem_minus: '-',
    oem_plus: '=',
  };
  const punctuation = oem[lower];
  if (punctuation !== undefined) {
    return token(punctuation, modifiers);
  }
  return undefined;
}

/**
 * Parse a VS Code keybinding string. Chorded bindings are separated by
 * spaces (`ctrl+k ctrl+s`).
 */
export function parseVSCodeKeybinding(input: string): KeyToken[] {
  const tokens: KeyToken[] = [];
  for (const chord of input.trim().split(/\s+/)) {
    const parsed = parseChord(chord);
    if (parsed !== undefined) {
      tokens.push(parsed);
    }
  }
  return tokens;
}
