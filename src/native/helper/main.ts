/**
 * Native helper process: passively listens for global key events and streams
 * normalized JSONL to the extension host. It never simulates input and never
 * writes key text to disk.
 */
import { UiohookKeyboardEvent, uIOhook } from 'uiohook-napi';
import { normalizeUiohookEvent } from './eventNormalizer';
import { encodeMessage, HelperToHostMessage } from '../protocol';

function send(message: HelperToHostMessage): void {
  process.stdout.write(encodeMessage(message));
}

function handle(type: 'keydown' | 'keyup') {
  return (event: UiohookKeyboardEvent): void => {
    const normalized = normalizeUiohookEvent(event, type);
    if (normalized !== undefined) {
      send({ type: 'event', event: normalized });
    }
  };
}

let stopping = false;

function shutdown(): void {
  if (stopping) {
    return;
  }
  stopping = true;
  try {
    uIOhook.stop();
  } finally {
    process.exit(0);
  }
}

uIOhook.on('keydown', handle('keydown'));
uIOhook.on('keyup', handle('keyup'));

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.stdin.on('data', (chunk: Buffer) => {
  const text = chunk.toString('utf8');
  if (text.includes('shutdown')) {
    shutdown();
  }
});

try {
  uIOhook.start();
  send({ type: 'started', platform: process.platform, pid: process.pid });
} catch (error) {
  send({ type: 'error', message: String(error) });
  process.exit(1);
}
