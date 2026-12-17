import { parseVimKeySequence } from '../src/core/keySequenceParser';
import { KeyHint, KeyToken, Modifier, VimMode } from '../src/core/types';

export function token(key: string, modifiers: Modifier[] = []): KeyToken {
  return { code: key, key, modifiers };
}

export function hint(
  id: string,
  mode: VimMode,
  keys: string,
  extra: Partial<KeyHint> = {},
): KeyHint {
  return {
    id,
    modes: [mode],
    sequence: parseVimKeySequence(keys),
    label: id,
    icon: 'dot',
    source: 'builtin',
    ...extra,
  };
}
