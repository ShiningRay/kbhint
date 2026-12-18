// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { KeyCap } from '../../src/core/types';
import {
  positionTooltip,
  renderTooltip,
  tooltipContentFor,
} from '../../src/webview/keyTooltip';

function cap(overrides: Partial<KeyCap> = {}): KeyCap {
  return { key: 'd', state: 'mapped', hintIds: [], ...overrides };
}

describe('tooltipContentFor', () => {
  it('describes an unmapped key', () => {
    const content = tooltipContentFor(undefined, 'K');
    expect(content.title).toBe('K');
    expect(content.description).toContain('没有映射');
    expect(content.action).toBeUndefined();
  });

  it('includes description, sequence, modes, source and confidence', () => {
    const content = tooltipContentFor(
      cap({
        label: '删除行',
        description: 'Delete line',
        sequence: 'd d',
        modes: ['Normal', 'Visual'],
        source: 'vim-config',
        confidence: 'approximate',
        command: 'editor.action.deleteLines',
        token: { code: 'KeyD', key: 'd', modifiers: [] },
      }),
      'D',
    );
    expect(content).toEqual({
      title: '删除行',
      description: 'Delete line',
      sequence: 'd d',
      modes: 'Normal / Visual',
      source: 'VSCodeVim 设置',
      confidence: '近似',
      command: 'editor.action.deleteLines',
      action: '点击执行命令',
    });
  });

  it('describes modifier, prefix and replay actions', () => {
    expect(tooltipContentFor(cap({ key: 'control', label: 'Ctrl' }), 'Ctrl').action).toBe(
      '点击切换手动修饰层',
    );
    expect(tooltipContentFor(cap({ state: 'prefix', label: '删除' }), 'D').action).toBe(
      '点击展开后续按键',
    );
    expect(
      tooltipContentFor(
        cap({
          key: 'q',
          label: '宏',
          vimAfter: ['q'],
          token: { code: 'KeyQ', key: 'q', modifiers: [] },
        }),
        'Q',
      ).action,
    ).toBe('点击重放 Vim 按键');
    expect(
      tooltipContentFor(
        cap({ key: 'h', token: { code: 'KeyH', key: 'h', modifiers: [] } }),
        'H',
      ).action,
    ).toBe('点击重放此按键');
    expect(
      tooltipContentFor(
        cap({ key: 'd', hasMore: true, token: { code: 'KeyD', key: 'd', modifiers: [] } }),
        'D',
      ).action,
    ).toBe('点击展开后续按键');
  });

  it('falls back for unknown source and confidence values', () => {
    const content = tooltipContentFor(
      cap({ source: 'vscode-extension', confidence: 'inferred' }),
      'X',
    );
    expect(content.source).toBe('VS Code 扩展贡献');
    expect(content.confidence).toBe('推断');
  });
});

describe('renderTooltip', () => {
  it('renders all sections as text (no HTML injection)', () => {
    const container = document.createElement('div');
    renderTooltip(container, {
      title: '<b>title</b>',
      description: 'desc',
      sequence: 'd d',
      modes: 'Normal',
      source: 'kbhint 内置',
      confidence: '精确',
      command: 'x.y',
      action: '点击执行命令',
    });

    expect(container.querySelector('.tooltip-title')?.textContent).toBe('<b>title</b>');
    expect(container.querySelector('.tooltip-title')?.querySelector('b')).toBeNull();
    expect(container.querySelectorAll('.tooltip-sequence kbd')).toHaveLength(2);
    expect(container.querySelector('.tooltip-meta')?.textContent).toContain('来源：kbhint 内置');
    expect(container.querySelector('.tooltip-command')?.textContent).toBe('命令：x.y');
    expect(container.querySelector('.tooltip-action')?.textContent).toBe('点击执行命令');
  });

  it('omits empty sections', () => {
    const container = document.createElement('div');
    renderTooltip(container, { title: 'H' });
    expect(container.children).toHaveLength(1);
  });
});

describe('positionTooltip', () => {
  const viewport = { width: 800, height: 600 };

  it('prefers above the anchor', () => {
    expect(
      positionTooltip({ left: 300, top: 300, width: 40, height: 40 }, { width: 200, height: 100 }, viewport),
    ).toEqual({ left: 220, top: 194 });
  });

  it('flips below when there is no room above', () => {
    expect(
      positionTooltip({ left: 300, top: 10, width: 40, height: 40 }, { width: 200, height: 100 }, viewport),
    ).toEqual({ left: 220, top: 56 });
  });

  it('clamps to the viewport', () => {
    expect(
      positionTooltip({ left: 780, top: 300, width: 20, height: 20 }, { width: 200, height: 100 }, viewport),
    ).toEqual({ left: 592, top: 194 });
    expect(
      positionTooltip({ left: 10, top: 590, width: 20, height: 20 }, { width: 200, height: 100 }, viewport),
    ).toEqual({ left: 8, top: 484 });
  });
});
