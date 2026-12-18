/**
 * Webview bootstrap: receives state from the extension host and repaints the
 * keyboard. All user interaction here is limited to manual fallback controls.
 */
import {
  HostToWebviewMessage,
  KeyboardLayout,
  KeyboardView,
  Modifier,
  VIM_MODES,
  VimMode,
  WebviewToHostMessage,
} from '../core/types';
import { renderKeyboard } from './keyboardRenderer';
import { positionTooltip, renderTooltip, tooltipContentFor } from './keyTooltip';

interface VsCodeApi {
  postMessage(message: WebviewToHostMessage): void;
  getState(): unknown;
  setState(state: unknown): void;
}

declare function acquireVsCodeApi(): VsCodeApi;

const vscode = acquireVsCodeApi();

let layout: KeyboardLayout | undefined;
let view: KeyboardView | undefined;
let showOnlyMapped = false;

function mustGet(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (element === null) {
    throw new Error(`missing element #${id}`);
  }
  return element;
}

const keyboard = mustGet('keyboard');
const modeBadge = mustGet('mode-badge');
const prefixLabel = mustGet('prefix-label');
const helperStatus = mustGet('helper-status');
const notice = mustGet('notice');
const modeSelect = mustGet('mode-select') as HTMLSelectElement;
const manualModifiers = mustGet('manual-modifiers');
const tooltip = mustGet('key-tooltip');
let tooltipKey: HTMLElement | undefined;

const raf: (callback: () => void) => unknown =
  typeof window.requestAnimationFrame === 'function'
    ? (callback) => window.requestAnimationFrame(callback)
    : (callback) => setTimeout(callback, 16);

let renderPending = false;

function scheduleRender(): void {
  if (renderPending) {
    return;
  }
  renderPending = true;
  raf(() => {
    renderPending = false;
    render();
  });
}

function render(): void {
  if (layout === undefined || view === undefined) {
    return;
  }
  renderKeyboard(keyboard, layout, view, { showOnlyMapped });
}

function showTooltip(keyElement: HTMLElement): void {
  if (view === undefined) {
    return;
  }
  const key = keyElement.dataset.key;
  if (key === undefined) {
    return;
  }
  const cap = view.caps[key];
  const label = keyElement.querySelector('.key-label')?.textContent ?? key;
  renderTooltip(tooltip, tooltipContentFor(cap, label));
  tooltip.hidden = false;

  const anchor = keyElement.getBoundingClientRect();
  const measured = tooltip.getBoundingClientRect();
  const position = positionTooltip(
    anchor,
    { width: measured.width || 280, height: measured.height || 120 },
    { width: window.innerWidth, height: window.innerHeight },
  );
  tooltip.style.left = `${position.left}px`;
  tooltip.style.top = `${position.top}px`;
  tooltipKey = keyElement;
}

function hideTooltip(): void {
  tooltip.hidden = true;
  tooltipKey = undefined;
}

const MODE_LABEL: Record<VimMode, string> = {
  Normal: 'NORMAL',
  Insert: 'INSERT',
  Visual: 'VISUAL',
  VisualLine: 'VISUAL LINE',
  VisualBlock: 'VISUAL BLOCK',
  Replace: 'REPLACE',
  Commandline: 'COMMAND',
  Disabled: 'VIM OFF',
};

const HELPER_TEXT: Record<KeyboardView['helperStatus'], string> = {
  ok: 'listener on',
  'permission-required': 'permission needed',
  unavailable: 'listener unavailable',
  stopped: 'listener off',
};

function updateToolbar(): void {
  if (view === undefined) {
    return;
  }

  modeBadge.textContent = MODE_LABEL[view.mode] ?? view.mode.toUpperCase();
  modeBadge.classList.toggle('manual', view.manualMode);

  prefixLabel.textContent = view.prefix.length > 0 ? view.prefix.join(' ') : '';
  if (view.prefixLabel !== undefined) {
    prefixLabel.textContent = `${prefixLabel.textContent} · ${view.prefixLabel}`;
  }

  const pinned =
    view.pinnedModifiers.length > 0 ? ` · pinned ${view.pinnedModifiers.join('+')}` : '';
  helperStatus.textContent = `${HELPER_TEXT[view.helperStatus]}${pinned}`;
  helperStatus.dataset.status = view.helperStatus;

  modeSelect.value = view.manualMode ? view.mode : '';

  for (const button of manualModifiers.querySelectorAll<HTMLButtonElement>('button[data-mod]')) {
    const modifier = button.dataset.mod as Modifier | undefined;
    button.classList.toggle(
      'active',
      modifier !== undefined && view.manualModifiers.includes(modifier),
    );
  }
}

function showNotice(level: 'info' | 'warn', text: string): void {
  notice.textContent = text;
  notice.dataset.level = level;
  notice.hidden = false;
}

function hideNotice(): void {
  notice.hidden = true;
  notice.textContent = '';
}

window.addEventListener('message', (event: MessageEvent<HostToWebviewMessage>) => {
  const message = event.data;
  switch (message.type) {
    case 'layout':
      layout = message.layout;
      scheduleRender();
      break;
    case 'view':
      view = message.view;
      hideTooltip();
      updateToolbar();
      scheduleRender();
      break;
    case 'options':
      showOnlyMapped = message.showOnlyMapped;
      scheduleRender();
      break;
    case 'notice':
      showNotice(message.level, message.text);
      break;
    default:
      break;
  }
});

manualModifiers.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-mod]');
  if (target === null) {
    return;
  }
  const modifier = target.dataset.mod as Modifier | undefined;
  if (modifier !== undefined) {
    hideNotice();
    vscode.postMessage({ type: 'toggleManualModifier', modifier });
  }
});

modeSelect.addEventListener('change', () => {
  const value = modeSelect.value;
  vscode.postMessage({
    type: 'setManualMode',
    mode: value === '' ? null : (value as VimMode),
  });
});

mustGet('clear-prefix').addEventListener('click', () => {
  vscode.postMessage({ type: 'clearPrefix' });
});

function pressCap(element: HTMLElement): void {
  const key = element.dataset.key;
  if (key !== undefined) {
    hideNotice();
    vscode.postMessage({ type: 'pressKey', key });
  }
}

keyboard.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('.key[data-key]');
  if (target === null || !target.classList.contains('executable')) {
    return;
  }
  hideTooltip();
  pressCap(target);
});

keyboard.addEventListener('mouseover', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('.key[data-key]');
  if (target === null || target === tooltipKey) {
    return;
  }
  showTooltip(target);
});

keyboard.addEventListener('mouseout', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('.key[data-key]');
  if (target === null || target !== tooltipKey) {
    return;
  }
  const related = event.relatedTarget as Node | null;
  if (related !== null && target.contains(related)) {
    return;
  }
  hideTooltip();
});

keyboard.addEventListener('focusin', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>('.key[data-key]');
  if (target !== null) {
    showTooltip(target);
  }
});

keyboard.addEventListener('focusout', (event) => {
  const related = event.relatedTarget as Node | null;
  if (tooltipKey !== undefined && (related === null || !tooltipKey.contains(related))) {
    hideTooltip();
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    hideTooltip();
  }
});

keyboard.addEventListener('scroll', hideTooltip);
window.addEventListener('resize', hideTooltip);

keyboard.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') {
    return;
  }
  const target = (event.target as HTMLElement).closest<HTMLElement>('.key[data-key]');
  if (target === null || !target.classList.contains('executable')) {
    return;
  }
  event.preventDefault();
  pressCap(target);
});

for (const mode of VIM_MODES) {
  const option = document.createElement('option');
  option.value = mode;
  option.textContent = MODE_LABEL[mode] ?? mode;
  modeSelect.appendChild(option);
}

vscode.postMessage({ type: 'ready' });
