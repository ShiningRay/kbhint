/**
 * Converts uiohook keycodes into layout-independent DOM-style codes plus a
 * normalized modifier set. Only physical information is forwarded; no input
 * text is ever produced.
 */
import { UiohookKey } from 'uiohook-napi';
import { Modifier, RawKeyEvent } from '../../core/types';

const KEYCODE_TO_CODE = new Map<number, string>();

function register(code: string, keycodes: Array<number | undefined>): void {
  for (const keycode of keycodes) {
    if (typeof keycode === 'number') {
      KEYCODE_TO_CODE.set(keycode, code);
    }
  }
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
for (const letter of LETTERS) {
  register(`Key${letter}`, [UiohookKey[letter as keyof typeof UiohookKey] as number]);
}
for (let digit = 0; digit <= 9; digit += 1) {
  register(`Digit${digit}`, [UiohookKey[String(digit) as keyof typeof UiohookKey] as number]);
  register(`Numpad${digit}`, [UiohookKey[`Numpad${digit}` as keyof typeof UiohookKey] as number]);
}

register('Backquote', [UiohookKey.Backquote]);
register('Minus', [UiohookKey.Minus]);
register('Equal', [UiohookKey.Equal]);
register('BracketLeft', [UiohookKey.BracketLeft]);
register('BracketRight', [UiohookKey.BracketRight]);
register('Backslash', [UiohookKey.Backslash]);
register('Semicolon', [UiohookKey.Semicolon]);
register('Quote', [UiohookKey.Quote]);
register('Comma', [UiohookKey.Comma]);
register('Period', [UiohookKey.Period]);
register('Slash', [UiohookKey.Slash]);

register('Space', [UiohookKey.Space]);
register('Enter', [UiohookKey.Enter, UiohookKey.NumpadEnter]);
register('Tab', [UiohookKey.Tab]);
register('Escape', [UiohookKey.Escape]);
register('Backspace', [UiohookKey.Backspace]);
register('CapsLock', [UiohookKey.CapsLock]);
register('ArrowLeft', [UiohookKey.ArrowLeft]);
register('ArrowRight', [UiohookKey.ArrowRight]);
register('ArrowUp', [UiohookKey.ArrowUp]);
register('ArrowDown', [UiohookKey.ArrowDown]);
register('Home', [UiohookKey.Home]);
register('End', [UiohookKey.End]);
register('PageUp', [UiohookKey.PageUp]);
register('PageDown', [UiohookKey.PageDown]);
register('Insert', [UiohookKey.Insert]);
register('Delete', [UiohookKey.Delete]);

register('ControlLeft', [UiohookKey.Ctrl]);
register('ControlRight', [UiohookKey.CtrlRight]);
register('AltLeft', [UiohookKey.Alt]);
register('AltRight', [UiohookKey.AltRight]);
register('ShiftLeft', [UiohookKey.Shift]);
register('ShiftRight', [UiohookKey.ShiftRight]);
register('MetaLeft', [UiohookKey.Meta]);
register('MetaRight', [UiohookKey.MetaRight]);

for (let index = 1; index <= 24; index += 1) {
  register(`F${index}`, [UiohookKey[`F${index}` as keyof typeof UiohookKey] as number]);
}

export interface UiohookLikeKeyboardEvent {
  keycode: number;
  time: number;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

/** Normalize a uiohook keyboard event, or return undefined for unknown keys. */
export function normalizeUiohookEvent(
  event: UiohookLikeKeyboardEvent,
  type: 'keydown' | 'keyup',
): RawKeyEvent | undefined {
  const code = KEYCODE_TO_CODE.get(event.keycode);
  if (code === undefined) {
    return undefined;
  }

  const modifiers: Modifier[] = [];
  if (event.ctrlKey) {
    modifiers.push('Ctrl');
  }
  if (event.altKey) {
    modifiers.push('Alt');
  }
  if (event.shiftKey) {
    modifiers.push('Shift');
  }
  if (event.metaKey) {
    modifiers.push('Meta');
  }

  return {
    type,
    code,
    key: code,
    modifiers,
    time: event.time,
  };
}

export function knownKeycodeCount(): number {
  return KEYCODE_TO_CODE.size;
}
