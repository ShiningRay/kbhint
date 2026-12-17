import { ChildProcessWithoutNullStreams, spawn } from 'child_process';
import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NativeHelperClient, NativeHelperClientOptions } from '../../src/native/helperClient';
import { RawKeyEvent } from '../../src/core/types';

class FakeChild extends EventEmitter {
  stdout = new PassThrough();
  stderr = new PassThrough();
  stdin = new PassThrough();
  kill = vi.fn(() => true);
}

function setup(options: Partial<NativeHelperClientOptions> = {}) {
  const children: FakeChild[] = [];
  const spawnFn = vi.fn(() => {
    const child = new FakeChild();
    children.push(child);
    return child;
  });
  const client = new NativeHelperClient({
    helperPath: '/tmp/helper.js',
    spawnFn: spawnFn as unknown as typeof spawn,
    restartBaseDelayMs: 500,
    maxRestarts: 2,
    stableAfterMs: 10_000,
    ...options,
  });
  const statuses: Array<[string, string | undefined]> = [];
  const events: RawKeyEvent[] = [];
  client.on('status', (status: string, detail?: string) => statuses.push([status, detail]));
  client.on('event', (event: RawKeyEvent) => events.push(event));
  return { client, children, spawnFn, statuses, events };
}

function started(child: FakeChild, platform = 'darwin'): void {
  child.stdout.write(`${JSON.stringify({ type: 'started', platform, pid: 1 })}\n`);
}

afterEach(() => {
  vi.useRealTimers();
});

describe('NativeHelperClient', () => {
  it('spawns the helper and reports ok after the started message', () => {
    const { client, children, spawnFn, statuses } = setup();
    client.start();
    expect(spawnFn).toHaveBeenCalledTimes(1);
    expect(client.isRunning()).toBe(true);

    started(children[0]);
    expect(statuses.at(-1)?.[0]).toBe('ok');
    expect(client.getStatus()).toBe('ok');
  });

  it('forwards JSONL key events', () => {
    const { client, children, events } = setup();
    client.start();
    started(children[0]);
    const event: RawKeyEvent = {
      type: 'keydown',
      code: 'KeyA',
      key: 'a',
      modifiers: [],
      time: 1,
    };
    children[0].stdout.write(`${JSON.stringify({ type: 'event', event })}\n`);
    expect(events).toEqual([event]);
  });

  it('handles split lines', () => {
    const { client, children, statuses } = setup();
    client.start();
    const line = `${JSON.stringify({ type: 'started', platform: 'darwin', pid: 1 })}\n`;
    children[0].stdout.write(line.slice(0, 5));
    expect(statuses).toHaveLength(0);
    children[0].stdout.write(line.slice(5));
    expect(statuses.at(-1)?.[0]).toBe('ok');
  });

  it('does not restart when Accessibility permission is missing', () => {
    vi.useFakeTimers();
    const { client, children, spawnFn } = setup();
    client.start();
    children[0].stderr.write('hook_run [1405]: Accessibility API is disabled!\n');
    children[0].emit('exit', 134, null);

    expect(client.getStatus()).toBe('permission-required');
    vi.advanceTimersByTime(60_000);
    expect(spawnFn).toHaveBeenCalledTimes(1);
  });

  it('restarts with exponential backoff and resets after stability', () => {
    vi.useFakeTimers();
    const { client, children, spawnFn } = setup({ maxRestarts: 3 });
    client.start();

    children[0].emit('exit', 1, null);
    vi.advanceTimersByTime(500);
    expect(spawnFn).toHaveBeenCalledTimes(2);

    // Second crash: backoff doubles to 1000ms.
    children[1].emit('exit', 1, null);
    vi.advanceTimersByTime(999);
    expect(spawnFn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1);
    expect(spawnFn).toHaveBeenCalledTimes(3);

    // A stable run resets the restart counter.
    started(children[2]);
    vi.advanceTimersByTime(10_000);
    children[2].emit('exit', 1, null);
    vi.advanceTimersByTime(500);
    expect(spawnFn).toHaveBeenCalledTimes(4);
  });

  it('gives up after the configured number of restarts', () => {
    vi.useFakeTimers();
    const { client, children, spawnFn } = setup({ maxRestarts: 1 });
    client.start();

    children[0].emit('exit', 1, null);
    vi.advanceTimersByTime(500);
    expect(spawnFn).toHaveBeenCalledTimes(2);

    children[1].emit('exit', 1, null);
    expect(client.getStatus()).toBe('unavailable');
    vi.advanceTimersByTime(60_000);
    expect(spawnFn).toHaveBeenCalledTimes(2);
  });

  it('stops without restarting', () => {
    vi.useFakeTimers();
    const { client, children, spawnFn } = setup();
    client.start();
    const child = children[0];
    client.stop();
    expect(client.getStatus()).toBe('stopped');
    expect(child.kill).toHaveBeenCalled();

    child.emit('exit', 0, null);
    vi.advanceTimersByTime(60_000);
    expect(spawnFn).toHaveBeenCalledTimes(1);
  });
});
