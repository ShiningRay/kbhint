/**
 * Parses the `kbhint.mappings` user setting.
 */
import { parseVimKeySequence } from '../core/keySequenceParser';
import { KeyHint, VIM_MODES, VimMode } from '../core/types';

export interface UserMappingResult {
  hints: KeyHint[];
  errors: string[];
}

interface RawUserMapping {
  modes?: unknown;
  keys?: unknown;
  label?: unknown;
  icon?: unknown;
  description?: unknown;
  command?: unknown;
}

function isVimMode(value: string): value is VimMode {
  return (VIM_MODES as readonly string[]).includes(value);
}

export function parseUserMappings(value: unknown): UserMappingResult {
  const hints: KeyHint[] = [];
  const errors: string[] = [];

  if (value === undefined || value === null) {
    return { hints, errors };
  }
  if (!Array.isArray(value)) {
    return { hints, errors: ['kbhint.mappings must be an array'] };
  }

  value.forEach((item, index) => {
    const raw = (item ?? {}) as RawUserMapping;
    const keys = raw.keys;
    if (typeof keys !== 'string' && !(Array.isArray(keys) && keys.every((k) => typeof k === 'string'))) {
      errors.push(`kbhint.mappings[${index}]: "keys" must be a string or an array of strings`);
      return;
    }
    if (typeof keys === 'string' && keys.length === 0) {
      errors.push(`kbhint.mappings[${index}]: "keys" must not be empty`);
      return;
    }
    if (Array.isArray(keys) && keys.length === 0) {
      errors.push(`kbhint.mappings[${index}]: "keys" must not be empty`);
      return;
    }

    let modes: VimMode[] = ['Normal'];
    if (raw.modes !== undefined) {
      if (!Array.isArray(raw.modes) || !raw.modes.every((m) => typeof m === 'string' && isVimMode(m))) {
        errors.push(
          `kbhint.mappings[${index}]: "modes" must be an array of ${VIM_MODES.join(', ')}`,
        );
        return;
      }
      modes = raw.modes as VimMode[];
    }

    const sequence = parseVimKeySequence(Array.isArray(keys) ? keys : [keys]);
    if (sequence.length === 0) {
      errors.push(`kbhint.mappings[${index}]: "keys" did not parse to a key sequence`);
      return;
    }

    const label =
      typeof raw.label === 'string' && raw.label.length > 0
        ? raw.label
        : (Array.isArray(keys) ? keys.join('') : keys);
    const hint: KeyHint = {
      id: `user.${index}`,
      modes,
      sequence,
      label,
      icon: typeof raw.icon === 'string' ? raw.icon : 'star',
      source: 'user',
      confidence: 'exact',
    };
    if (typeof raw.description === 'string') {
      hint.description = raw.description;
    }
    if (typeof raw.command === 'string') {
      hint.command = raw.command;
    }
    hints.push(hint);
  });

  return { hints, errors };
}
