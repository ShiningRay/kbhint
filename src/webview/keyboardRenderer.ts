/**
 * DOM renderer for the keyboard. Pure enough to unit test with jsdom.
 */
import { baseKeyFromCode } from '../core/keyCanonicalizer';
import { labelForCode } from '../core/keyboardLayout';
import { KeyboardKey, KeyboardLayout, KeyboardView } from '../core/types';
import { renderIcon } from './icons';

export interface RenderOptions {
  showOnlyMapped: boolean;
}

export function renderKeyboard(
  container: HTMLElement,
  layout: KeyboardLayout,
  view: KeyboardView,
  options: RenderOptions,
): void {
  container.replaceChildren();

  for (const row of layout.rows) {
    const rowElement = document.createElement('div');
    rowElement.className = 'keyboard-row';
    for (const key of row.keys) {
      rowElement.appendChild(renderKey(key, view, options, layout));
    }
    container.appendChild(rowElement);
  }
}

export function renderKey(
  keyDef: KeyboardKey,
  view: KeyboardView,
  options: RenderOptions,
  layout: KeyboardLayout,
): HTMLElement {
  const key = baseKeyFromCode(keyDef.code);
  const cap = view.caps[key];
  const element = document.createElement('div');
  element.className = 'key';
  element.dataset.key = key;
  element.style.setProperty('--key-width', String(keyDef.width ?? 1));

  const label = document.createElement('span');
  label.className = 'key-label';
  label.textContent = keyDef.label ?? labelForCode(layout, keyDef.code);
  element.appendChild(label);

  if (key === 'space') {
    label.textContent = '';
  }

  if (cap !== undefined) {
    element.classList.add(`state-${cap.state}`);
    if (cap.hasMore === true) {
      element.classList.add('has-more');
    }
    if (cap.token !== undefined || cap.command !== undefined) {
      element.classList.add('executable');
      element.setAttribute('role', 'button');
      element.tabIndex = 0;
    }

    if (cap.icon !== undefined || cap.label !== undefined) {
      const hint = document.createElement('span');
      hint.className = 'key-hint';
      if (cap.icon !== undefined) {
        hint.insertAdjacentHTML('beforeend', renderIcon(cap.icon));
      }
      if (cap.label !== undefined) {
        const text = document.createElement('span');
        text.className = 'hint-label';
        text.textContent = cap.label;
        hint.appendChild(text);
      }
      element.appendChild(hint);
    }

    const aria = [cap.label, cap.description].filter(
      (part): part is string => part !== undefined && part.length > 0,
    );
    if (aria.length > 0) {
      element.setAttribute('aria-label', aria.join(': '));
    }
  } else {
    element.classList.add(options.showOnlyMapped ? 'state-hidden' : 'state-idle');
  }

  return element;
}
