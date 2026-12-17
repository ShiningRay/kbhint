/**
 * Builtin curated hints shipped in `data/vim/*.json`.
 */
import insertData from '../../data/vim/insert.json';
import normalData from '../../data/vim/normal.json';
import visualData from '../../data/vim/visual.json';
import { parseVimKeySequence } from './keySequenceParser';
import { KeyHint, VimMode } from './types';

interface RawHint {
  id: string;
  keys: string[];
  label: string;
  icon: string;
  description?: string;
}

interface HintGroup {
  modes: VimMode[];
  data: RawHint[];
}

const GROUPS: HintGroup[] = [
  { modes: ['Normal'], data: normalData as RawHint[] },
  { modes: ['Insert', 'Replace', 'Commandline'], data: insertData as RawHint[] },
  {
    modes: ['Visual', 'VisualLine', 'VisualBlock'],
    data: visualData as RawHint[],
  },
];

export function loadBuiltinHints(): KeyHint[] {
  const hints: KeyHint[] = [];
  for (const group of GROUPS) {
    for (const raw of group.data) {
      hints.push({
        id: raw.id,
        modes: [...group.modes],
        sequence: parseVimKeySequence(raw.keys),
        label: raw.label,
        icon: raw.icon,
        description: raw.description,
        source: 'builtin',
        confidence: 'exact',
      });
    }
  }
  return hints;
}
