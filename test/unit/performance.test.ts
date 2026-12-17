import { describe, expect, it } from 'vitest';
import { loadBuiltinHints } from '../../src/core/builtinHints';
import { InputStateMachine } from '../../src/core/inputStateMachine';
import { MappingRegistry } from '../../src/core/mappingRegistry';
import { Modifier } from '../../src/core/types';
import { token } from '../helpers';

function modifiersFor(key: string): Modifier[] {
  return key === 'w' ? ['Ctrl'] : [];
}

function percentile(samples: number[], fraction: number): number {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * fraction))];
}

describe('performance budget', () => {
  it('keeps local key processing far below the 50ms p95 target', () => {
    const registry = new MappingRegistry();
    registry.setSourceHints('builtin', loadBuiltinHints());
    const machine = new InputStateMachine({ registry });

    const keys = ['d', 'w', 'escape', 'h', 'j', 'k', 'l', 'g', 'g', 'x', 'control', 'w'];
    // Warm up caches and the prefix trie.
    for (let index = 0; index < 200; index += 1) {
      const key = keys[index % keys.length];
      machine.keyDown(token(key, modifiersFor(key)));
      machine.keyUp(token(key, modifiersFor(key)));
    }

    const samples: number[] = [];
    for (let index = 0; index < 2000; index += 1) {
      const key = keys[index % keys.length];
      const start = performance.now();
      machine.keyDown(token(key, modifiersFor(key)));
      machine.keyUp(token(key, modifiersFor(key)));
      samples.push(performance.now() - start);
    }

    expect(percentile(samples, 0.95)).toBeLessThan(10);
    expect(percentile(samples, 0.5)).toBeLessThan(2);
  });

  it('does not rebuild the prefix trie on every event', () => {
    const registry = new MappingRegistry();
    registry.setSourceHints('builtin', loadBuiltinHints());
    const machine = new InputStateMachine({ registry });
    // A single prefix sequence should be cheap even with the full curated set.
    const start = performance.now();
    machine.keyDown(token('d'));
    machine.keyUp(token('d'));
    machine.keyDown(token('w'));
    machine.keyUp(token('w'));
    expect(performance.now() - start).toBeLessThan(20);
  });
});
