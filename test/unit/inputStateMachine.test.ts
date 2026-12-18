import { beforeEach, describe, expect, it, vi } from 'vitest';
import colemak from '../../data/layouts/colemak.json';
import ansi60 from '../../data/layouts/ansi60.json';
import {
  capKeyForToken,
  createLayoutMap,
  RawLayoutDefinition,
  resolveLayout,
} from '../../src/core/keyboardLayout';
import { InputStateMachine, TimerScheduler } from '../../src/core/inputStateMachine';
import { MappingRegistry } from '../../src/core/mappingRegistry';
import { token, hint } from '../helpers';

class FakeScheduler implements TimerScheduler {
  private callbacks = new Map<number, () => void>();
  private nextId = 1;

  setTimeout(callback: () => void): unknown {
    const id = this.nextId++;
    this.callbacks.set(id, callback);
    return id;
  }

  clearTimeout(handle: unknown): void {
    this.callbacks.delete(handle as number);
  }

  fire(): void {
    const [id, callback] = [...this.callbacks.entries()][0] ?? [];
    if (id !== undefined && callback !== undefined) {
      this.callbacks.delete(id);
      callback();
    }
  }

  fireLast(): void {
    const entries = [...this.callbacks.entries()];
    const [id, callback] = entries[entries.length - 1] ?? [];
    if (id !== undefined && callback !== undefined) {
      this.callbacks.delete(id);
      callback();
    }
  }

  get pending(): number {
    return this.callbacks.size;
  }
}

function setup(): {
  registry: MappingRegistry;
  scheduler: FakeScheduler;
  machine: InputStateMachine;
} {
  const registry = new MappingRegistry();
  registry.setSourceHints('builtin', [
    hint('h', 'Normal', 'h', { label: '左移', icon: 'motion-left' }),
    hint('d', 'Normal', 'd', { label: '删除' }),
    hint('dd', 'Normal', 'dd', { label: '删除行' }),
    hint('dw', 'Normal', 'dw', { label: '删除词' }),
    hint('cw', 'Normal', '<C-w>', { label: '窗口' }),
    hint('cws', 'Normal', '<C-w>s', { label: '分屏' }),
    hint('g', 'Normal', 'g', { label: '跳转' }),
    hint('gg', 'Normal', 'gg', { label: '文件首' }),
    hint('G', 'Normal', 'G', { label: '文件尾' }),
    hint('esc', 'Insert', '<Esc>', { label: '返回' }),
  ]);
  const scheduler = new FakeScheduler();
  const machine = new InputStateMachine({ registry, scheduler, prefixTimeoutMs: 1000 });
  return { registry, scheduler, machine };
}

describe('InputStateMachine', () => {
  let ctx: ReturnType<typeof setup>;

  beforeEach(() => {
    ctx = setup();
  });

  it('starts in Normal mode with the base layer', () => {
    const view = ctx.machine.getView();
    expect(view.mode).toBe('Normal');
    expect(view.caps['h'].state).toBe('mapped');
    expect(view.caps['h'].label).toBe('左移');
    expect(view.caps['h'].token?.key).toBe('h');
    expect(view.caps['d'].hasMore).toBe(true);
    expect(view.caps['g'].state).toBe('mapped');
    expect(view.caps['control'].state).toBe('idle');
  });

  it('switches to the Ctrl layer while Ctrl is held', () => {
    ctx.machine.keyDown(token('control'));
    let view = ctx.machine.getView();
    expect(view.modifiers).toEqual(['Ctrl']);
    expect(view.caps['control'].state).toBe('modifier');
    expect(view.caps['w'].label).toBe('窗口');
    expect(view.caps['h']).toBeUndefined();

    ctx.machine.keyUp(token('control'));
    view = ctx.machine.getView();
    expect(view.modifiers).toEqual([]);
    expect(view.caps['h'].state).toBe('mapped');
  });

  it('enters prefix state and shows next keys', () => {
    ctx.machine.keyDown(token('d'));
    let view = ctx.machine.getView();
    expect(view.prefix).toEqual(['d']);
    expect(view.caps['d'].state).toBe('active');

    ctx.machine.keyUp(token('d'));
    // The pressed cap flashes briefly before yielding to the next-key layer.
    expect(ctx.machine.getView().caps['d'].state).toBe('active');
    ctx.scheduler.fireLast();
    view = ctx.machine.getView();
    expect(view.caps['d'].state).toBe('next');
    expect(view.caps['w'].state).toBe('next');
    expect(view.caps['w'].label).toBe('删除词');
    expect(view.caps['w'].token?.key).toBe('w');

    ctx.machine.keyDown(token('w'));
    view = ctx.machine.getView();
    expect(view.prefix).toEqual([]);
    expect(view.caps['w'].state).toBe('active');

    ctx.machine.keyUp(token('w'));
    expect(ctx.machine.getView().caps['w'].state).toBe('active');
    ctx.scheduler.fireLast();
    expect(ctx.machine.getView().caps['w']).toBeUndefined();
  });

  it('matches chords with modifiers', () => {
    ctx.machine.keyDown(token('control'));
    ctx.machine.keyDown(token('w', ['Ctrl']));
    expect(ctx.machine.getView().prefix).toEqual(['<C-w>']);
    ctx.machine.keyUp(token('w', ['Ctrl']));

    ctx.machine.keyDown(token('s'));
    expect(ctx.machine.getView().prefix).toEqual([]);
  });

  it('keeps an unknown continuation and resets on timeout', () => {
    ctx.machine.keyDown(token('d'));
    expect(ctx.scheduler.pending).toBe(1);
    ctx.machine.keyDown(token('x'));
    expect(ctx.machine.getView().prefix).toEqual(['d']);

    ctx.scheduler.fire();
    expect(ctx.machine.getView().prefix).toEqual([]);
  });

  it('keeps a pressed cap visible for a minimum flash', () => {
    ctx.machine.keyDown(token('h'));
    expect(ctx.machine.getView().caps['h'].state).toBe('active');
    ctx.machine.keyUp(token('h'));
    expect(ctx.machine.getView().caps['h'].state).toBe('active');
    ctx.scheduler.fireLast();
    expect(ctx.machine.getView().caps['h'].state).toBe('mapped');
  });

  it('keeps the pressed cap across a Vim mode change', () => {
    ctx.machine.keyDown(token('i'));
    expect(ctx.machine.getView().caps['i'].state).toBe('active');
    ctx.machine.setMode('Insert');
    expect(ctx.machine.getView().mode).toBe('Insert');
    expect(ctx.machine.getView().caps['i'].state).toBe('active');
    ctx.machine.keyUp(token('i'));
    ctx.scheduler.fireLast();
    expect(ctx.machine.getView().caps['i']).toBeUndefined();
  });

  it('drops the pressed cap immediately on blur and manual mode changes', () => {
    ctx.machine.keyDown(token('h'));
    ctx.machine.handleBlur();
    expect(ctx.machine.getView().caps['h'].state).toBe('mapped');

    ctx.machine.keyDown(token('h'));
    ctx.machine.setManualMode('Insert');
    expect(ctx.machine.getView().caps['h']).toBeUndefined();
  });

  it('clears modifiers, prefix and pressed key on blur', () => {
    ctx.machine.keyDown(token('control'));
    ctx.machine.keyDown(token('d'));
    ctx.machine.handleBlur();
    const view = ctx.machine.getView();
    expect(view.modifiers).toEqual([]);
    expect(view.prefix).toEqual([]);
    expect(view.caps['control'].state).toBe('idle');
  });

  it('reconciles Shift with Vim case semantics', () => {
    // Without Shift, the `g` prefix wins the shared physical key.
    expect(ctx.machine.getView().caps['g'].label).toBe('跳转');
    expect(ctx.machine.getView().caps['g'].hasMore).toBe(true);

    ctx.machine.keyDown(token('shift'));
    const view = ctx.machine.getView();
    expect(view.modifiers).toEqual(['Shift']);
    expect(view.caps['g'].label).toBe('文件尾');
    expect(view.caps['h']).toBeUndefined();
  });

  it('shows Ctrl+Shift mappings that fold Shift into the key', () => {
    ctx.registry.setSourceHints('builtin', [
      hint('cp', 'Normal', '<C-P>', { label: '命令面板' }),
    ]);
    ctx.machine.keyDown(token('control'));
    ctx.machine.keyDown(token('shift'));
    const view = ctx.machine.getView();
    expect(view.modifiers).toEqual(['Ctrl', 'Shift']);
    expect(view.caps['p'].label).toBe('命令面板');
  });

  it('pins modifiers configured by the user', () => {
    ctx.machine.setPinnedModifiers(['Ctrl']);
    let view = ctx.machine.getView();
    expect(view.modifiers).toEqual(['Ctrl']);
    expect(view.pinnedModifiers).toEqual(['Ctrl']);
    expect(view.caps['w'].label).toBe('窗口');

    ctx.machine.keyDown(token('shift'));
    view = ctx.machine.getView();
    expect(view.modifiers).toEqual(['Ctrl', 'Shift']);

    ctx.machine.setPinnedModifiers([]);
    expect(ctx.machine.getView().modifiers).toEqual(['Shift']);
  });

  it('supports manual mode and manual modifiers as a fallback', () => {
    ctx.machine.setManualMode('Insert');
    let view = ctx.machine.getView();
    expect(view.mode).toBe('Insert');
    expect(view.manualMode).toBe(true);
    expect(view.caps['escape'].label).toBe('返回');

    ctx.machine.toggleManualModifier('Shift');
    view = ctx.machine.getView();
    expect(view.modifiers).toEqual(['Shift']);
    expect(view.manualModifiers).toEqual(['Shift']);

    ctx.machine.setManualMode(null);
    expect(ctx.machine.getView().mode).toBe('Normal');
    expect(ctx.machine.getManualMode()).toBeNull();
  });

  it('exposes the executable action of the winning hint', () => {
    ctx.registry.setSourceHints('user', [
      hint('cmd', 'Normal', 'x', { label: '命令', command: 'test.command', source: 'user' }),
      hint('after', 'Normal', 'q', { label: '重放', vimAfter: ['u'] }),
    ]);
    const view = ctx.machine.getView();
    expect(view.caps['x'].command).toBe('test.command');
    expect(view.caps['x'].source).toBe('user');
    expect(view.caps['x'].modes).toEqual(['Normal']);
    expect(view.caps['q'].vimAfter).toEqual(['u']);
    expect(view.caps['q'].token?.key).toBe('q');
  });

  it('recomputes after registry changes', () => {
    ctx.registry.setSourceHints('builtin', [hint('x', 'Normal', 'x', { label: '新键' })]);
    const view = ctx.machine.getView();
    expect(view.caps['x'].label).toBe('新键');
    expect(view.caps['h']).toBeUndefined();
  });

  it('clears the prefix explicitly', () => {
    ctx.machine.keyDown(token('d'));
    ctx.machine.clearPrefix();
    expect(ctx.machine.getView().prefix).toEqual([]);
    expect(ctx.scheduler.pending).toBe(0);
  });

  it('emits to listeners', () => {
    const listener = vi.fn();
    ctx.machine.onChange(listener);
    ctx.machine.keyDown(token('h'));
    expect(listener).toHaveBeenCalledTimes(1);
  });
});


describe('InputStateMachine with a Colemak layout', () => {
  const definitions: Record<string, RawLayoutDefinition> = {
    ansi60: ansi60 as unknown as RawLayoutDefinition,
    colemak: colemak as unknown as RawLayoutDefinition,
  };

  function setupColemak() {
    const registry = new MappingRegistry();
    registry.setSourceHints('builtin', [
      hint('k', 'Normal', 'k', { label: '上移' }),
      hint('h', 'Normal', 'h', { label: '左移' }),
      hint('e', 'Normal', 'e', { label: '词尾' }),
    ]);
    const map = createLayoutMap(resolveLayout(definitions, 'colemak'));
    const machine = new InputStateMachine({
      registry,
      capKeyForToken: (keyToken) => capKeyForToken(map, keyToken),
    });
    return { machine, map };
  }

  it('draws hints on the keys that produce the letter', () => {
    const { machine } = setupColemak();
    const view = machine.getView();
    // Colemak: k is on physical KeyN, h stays on KeyH, e is on KeyK.
    expect(view.caps['n'].label).toBe('上移');
    expect(view.caps['h'].label).toBe('左移');
    expect(view.caps['h'].token?.key).toBe('h');
    expect(view.caps['k'].label).toBe('词尾');
    expect(view.caps['e']).toBeUndefined();
  });

  it('highlights the layout cap for a real key event', () => {
    const { machine } = setupColemak();
    machine.keyDown({ code: 'KeyN', key: 'k', modifiers: [] });
    expect(machine.getView().caps['n'].state).toBe('active');
    // KeyK is Colemak's `e`; its hint stays mapped while KeyN is pressed.
    expect(machine.getView().caps['k'].label).toBe('词尾');
  });

  it('switches mapping when the resolver changes', () => {
    const { machine, map } = setupColemak();
    const usMap = createLayoutMap(resolveLayout(definitions, 'ansi60'));
    machine.setCapKeyResolver((keyToken) => capKeyForToken(usMap, keyToken));
    const view = machine.getView();
    expect(view.caps['k'].label).toBe('上移');
    expect(view.caps['n']).toBeUndefined();
    void map;
  });
});
