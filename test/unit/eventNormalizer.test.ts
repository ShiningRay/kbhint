import { describe, expect, it } from 'vitest';
import { UiohookKey } from 'uiohook-napi';
import { normalizeUiohookEvent } from '../../src/native/helper/eventNormalizer';

function keyEvent(keycode: number, flags: Partial<Record<'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey', boolean>> = {}) {
  return {
    keycode,
    time: 123,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    metaKey: false,
    ...flags,
  };
}

describe('normalizeUiohookEvent', () => {
  it('maps letters and modifiers without text', () => {
    expect(normalizeUiohookEvent(keyEvent(UiohookKey.A, { shiftKey: true }), 'keydown')).toEqual({
      type: 'keydown',
      code: 'KeyA',
      key: 'KeyA',
      modifiers: ['Shift'],
      time: 123,
    });
  });

  it('maps punctuation and special keys', () => {
    expect(normalizeUiohookEvent(keyEvent(UiohookKey.Semicolon), 'keyup')?.code).toBe('Semicolon');
    expect(normalizeUiohookEvent(keyEvent(UiohookKey.Escape), 'keydown')?.code).toBe('Escape');
    expect(normalizeUiohookEvent(keyEvent(UiohookKey.ArrowLeft), 'keydown')?.code).toBe('ArrowLeft');
  });

  it('normalizes left and right modifiers', () => {
    expect(normalizeUiohookEvent(keyEvent(UiohookKey.Ctrl), 'keydown')?.code).toBe('ControlLeft');
    expect(normalizeUiohookEvent(keyEvent(UiohookKey.CtrlRight), 'keydown')?.code).toBe(
      'ControlRight',
    );
    expect(normalizeUiohookEvent(keyEvent(UiohookKey.ShiftRight), 'keydown')?.code).toBe(
      'ShiftRight',
    );
  });

  it('collects all held modifiers', () => {
    const event = normalizeUiohookEvent(
      keyEvent(UiohookKey.W, { ctrlKey: true, shiftKey: true }),
      'keydown',
    );
    expect(event?.modifiers).toEqual(['Ctrl', 'Shift']);
  });

  it('ignores unknown keycodes', () => {
    expect(normalizeUiohookEvent(keyEvent(999999), 'keydown')).toBeUndefined();
  });
});
