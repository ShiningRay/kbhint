/**
 * JSONL protocol shared by the native helper and its client.
 */
import { RawKeyEvent } from '../core/types';

export type HelperToHostMessage =
  | { type: 'started'; platform: NodeJS.Platform; pid: number }
  | { type: 'event'; event: RawKeyEvent }
  | { type: 'error'; message: string };

export type HostToHelperMessage = { type: 'shutdown' };

export function encodeMessage(message: HelperToHostMessage | HostToHelperMessage): string {
  return `${JSON.stringify(message)}\n`;
}
