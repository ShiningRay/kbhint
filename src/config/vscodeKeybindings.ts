/**
 * Pure conversion of VS Code keybinding contributions into kbhint hints.
 */
import { parseVSCodeKeybinding } from '../core/keySequenceParser';
import {
  HintConfidence,
  HintSource,
  KeyHint,
  KeyToken,
  VimMode,
  VIM_MODES,
} from '../core/types';
import { humanizeCommand } from './commandLabel';

export interface RawKeybinding {
  key?: string;
  mac?: string;
  win?: string;
  linux?: string;
  command?: string;
  when?: string;
  args?: unknown;
}

export interface KeybindingConvertOptions {
  source: HintSource;
  idPrefix: string;
  confidence: HintConfidence | ((binding: RawKeybinding) => HintConfidence);
  modes?: VimMode[];
  platform?: NodeJS.Platform;
}

/** Pick the platform-specific key for a keybinding contribution. */
export function platformKey(
  binding: RawKeybinding,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  if (platform === 'darwin' && binding.mac !== undefined) {
    return binding.mac;
  }
  if (platform === 'win32' && binding.win !== undefined) {
    return binding.win;
  }
  if (platform === 'linux' && binding.linux !== undefined) {
    return binding.linux;
  }
  return binding.key;
}

function isPlainCharacterSequence(sequence: KeyToken[]): boolean {
  return (
    sequence.length === 1 &&
    sequence[0].modifiers.length === 0 &&
    sequence[0].key.length === 1
  );
}

/**
 * Convert raw keybindings to hints.
 *
 * Bindings whose whole sequence is a single unmodified character are skipped:
 * they are context-dependent (lists, terminals) and would only add noise to a
 * Vim keyboard. When several entries share a sequence, the last one wins,
 * matching VS Code's "later entry overrides earlier" rule.
 */
export function keybindingsToHints(
  bindings: readonly RawKeybinding[],
  options: KeybindingConvertOptions,
): KeyHint[] {
  const platform = options.platform ?? process.platform;
  const modes = options.modes ?? [...VIM_MODES];
  const bySequence = new Map<string, KeyHint>();

  bindings.forEach((binding, index) => {
    if (binding === null || typeof binding !== 'object' || binding.command === undefined) {
      return;
    }
    const key = platformKey(binding, platform);
    if (key === undefined || key.length === 0) {
      return;
    }
    const sequence = parseVSCodeKeybinding(key);
    if (sequence.length === 0 || isPlainCharacterSequence(sequence)) {
      return;
    }
    const confidence =
      typeof options.confidence === 'function'
        ? options.confidence(binding)
        : options.confidence;

    const hint: KeyHint = {
      id: `${options.idPrefix}.${index}`,
      modes: [...modes],
      sequence,
      label: humanizeCommand(binding.command),
      icon: 'command',
      source: options.source,
      command: binding.command,
      confidence,
    };
    if (binding.when !== undefined) {
      hint.description = `${binding.command} (when: ${binding.when})`;
    } else {
      hint.description = binding.command;
    }

    // Later entries override earlier ones for the same sequence.
    const sequenceKey = sequence.map((token) => `${token.modifiers.join('+')}|${token.key}`).join(' ');
    bySequence.delete(sequenceKey);
    bySequence.set(sequenceKey, hint);
  });

  return [...bySequence.values()];
}
