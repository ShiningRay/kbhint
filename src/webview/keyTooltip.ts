/**
 * Rich hover/focus help for key caps.
 *
 * Content building and placement are pure functions so they can be tested in
 * jsdom without booting the whole webview.
 */
import { KeyCap } from '../core/types';

export interface TooltipContent {
  title: string;
  description?: string;
  sequence?: string;
  modes?: string;
  source?: string;
  confidence?: string;
  command?: string;
  action?: string;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

const SOURCE_TEXT: Record<string, string> = {
  builtin: 'kbhint 内置',
  'vim-config': 'VSCodeVim 设置',
  user: 'kbhint.mappings',
  'vscode-user': 'VS Code 用户 keybindings',
  'vscode-extension': 'VS Code 扩展贡献',
  'vscode-default': 'VS Code 默认 keybindings',
};

const CONFIDENCE_TEXT: Record<string, string> = {
  exact: '精确',
  approximate: '近似',
  inferred: '推断',
};

function actionText(cap: KeyCap): string | undefined {
  if (cap.key === 'control' || cap.key === 'alt' || cap.key === 'shift' || cap.key === 'meta') {
    return '点击切换手动修饰层';
  }
  if (cap.state === 'prefix') {
    return '点击展开后续按键';
  }
  if (cap.command !== undefined) {
    return '点击执行命令';
  }
  if (cap.vimAfter !== undefined && cap.vimAfter.length > 0) {
    return '点击重放 Vim 按键';
  }
  if (cap.token !== undefined) {
    return cap.hasMore === true ? '点击展开后续按键' : '点击重放此按键';
  }
  return undefined;
}

/** Build the tooltip model for a cap (or for an unmapped key). */
export function tooltipContentFor(cap: KeyCap | undefined, keyLabel: string): TooltipContent {
  if (cap === undefined) {
    return {
      title: keyLabel.length > 0 ? keyLabel : '按键',
      description: '当前模式下没有映射。',
    };
  }

  const content: TooltipContent = { title: cap.label ?? (keyLabel || cap.key) };
  if (cap.description !== undefined && cap.description.length > 0) {
    content.description = cap.description;
  }
  if (cap.sequence !== undefined && cap.sequence.length > 0) {
    content.sequence = cap.sequence;
  }
  if (cap.modes !== undefined && cap.modes.length > 0) {
    content.modes = cap.modes.join(' / ');
  }
  if (cap.source !== undefined) {
    content.source = SOURCE_TEXT[cap.source] ?? cap.source;
  }
  if (cap.confidence !== undefined) {
    content.confidence = CONFIDENCE_TEXT[cap.confidence] ?? cap.confidence;
  }
  if (cap.command !== undefined) {
    content.command = cap.command;
  }
  content.action = actionText(cap);
  return content;
}

function appendLine(container: HTMLElement, className: string, text: string): void {
  const element = document.createElement('div');
  element.className = className;
  element.textContent = text;
  container.appendChild(element);
}

/** Render tooltip content into a container. */
export function renderTooltip(container: HTMLElement, content: TooltipContent): void {
  container.replaceChildren();

  appendLine(container, 'tooltip-title', content.title);

  if (content.description !== undefined) {
    appendLine(container, 'tooltip-description', content.description);
  }

  if (content.sequence !== undefined) {
    const row = document.createElement('div');
    row.className = 'tooltip-sequence';
    for (const token of content.sequence.split(' ')) {
      const kbd = document.createElement('kbd');
      kbd.textContent = token;
      row.appendChild(kbd);
    }
    container.appendChild(row);
  }

  const meta: string[] = [];
  if (content.modes !== undefined) {
    meta.push(`模式：${content.modes}`);
  }
  if (content.source !== undefined) {
    meta.push(`来源：${content.source}`);
  }
  if (content.confidence !== undefined) {
    meta.push(`置信度：${content.confidence}`);
  }
  if (meta.length > 0) {
    appendLine(container, 'tooltip-meta', meta.join(' · '));
  }

  if (content.command !== undefined) {
    appendLine(container, 'tooltip-command', `命令：${content.command}`);
  }
  if (content.action !== undefined) {
    appendLine(container, 'tooltip-action', content.action);
  }
}

/**
 * Place a tooltip next to its anchor, preferring above, then below, clamped to
 * the viewport.
 */
export function positionTooltip(
  anchor: Rect,
  size: Size,
  viewport: Size,
  margin = 8,
  gap = 6,
): { left: number; top: number } {
  let left = anchor.left + anchor.width / 2 - size.width / 2;
  left = Math.max(margin, Math.min(left, viewport.width - size.width - margin));

  let top = anchor.top - size.height - gap;
  if (top < margin) {
    top = anchor.top + anchor.height + gap;
  }
  top = Math.max(margin, Math.min(top, viewport.height - size.height - margin));

  return { left, top };
}
