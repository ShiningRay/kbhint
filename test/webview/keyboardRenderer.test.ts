// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { KeyboardLayout, KeyboardView } from '../../src/core/types';
import { renderKeyboard } from '../../src/webview/keyboardRenderer';

const layout: KeyboardLayout = {
  id: 'test',
  name: 'Test',
  rows: [
    {
      keys: [
        { code: 'KeyD' },
        { code: 'KeyH', width: 2 },
        { code: 'Space', width: 4 },
      ],
    },
  ],
};

function makeView(overrides: Partial<KeyboardView> = {}): KeyboardView {
  return {
    mode: 'Normal',
    modifiers: [],
    prefix: [],
    caps: {
      d: {
        key: 'd',
        state: 'next',
        label: '删除',
        icon: 'trash',
        hintIds: ['vim.normal.dd'],
        description: 'Delete line',
        sequence: 'd d',
      },
    },
    helperStatus: 'ok',
    manualMode: false,
    manualModifiers: [],
    ...overrides,
  };
}

describe('renderKeyboard', () => {
  it('renders rows, states, labels and tooltips', () => {
    const container = document.createElement('div');
    renderKeyboard(container, layout, makeView(), { showOnlyMapped: false });

    expect(container.querySelectorAll('.keyboard-row')).toHaveLength(1);
    expect(container.querySelectorAll('.key')).toHaveLength(3);

    const d = container.querySelector<HTMLElement>('[data-key="d"]');
    expect(d?.classList.contains('state-next')).toBe(true);
    expect(d?.querySelector('.hint-label')?.textContent).toBe('删除');
    expect(d?.querySelector('svg.icon')).not.toBeNull();
    expect(d?.title).toBe('Delete line\nd d');

    const h = container.querySelector<HTMLElement>('[data-key="h"]');
    expect(h?.classList.contains('state-idle')).toBe(true);
    expect(h?.style.getPropertyValue('--key-width')).toBe('2');

    const space = container.querySelector<HTMLElement>('[data-key="space"]');
    expect(space?.querySelector('.key-label')?.textContent).toBe('');
  });

  it('hides unmapped keys when showOnlyMapped is enabled', () => {
    const container = document.createElement('div');
    renderKeyboard(container, layout, makeView(), { showOnlyMapped: true });

    const h = container.querySelector<HTMLElement>('[data-key="h"]');
    expect(h?.classList.contains('state-hidden')).toBe(true);
    const d = container.querySelector<HTMLElement>('[data-key="d"]');
    expect(d?.classList.contains('state-hidden')).toBe(false);
  });

  it('marks caps that start longer sequences', () => {
    const container = document.createElement('div');
    const view = makeView({
      caps: {
        d: { key: 'd', state: 'mapped', label: '删除', hintIds: [], hasMore: true },
      },
    });
    renderKeyboard(container, layout, view, { showOnlyMapped: false });
    expect(container.querySelector('[data-key="d"]')?.classList.contains('has-more')).toBe(true);
  });
});
