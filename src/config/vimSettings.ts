/**
 * Imports key mappings from VSCodeVim settings (`vim.*ModeKeyBindings`).
 */
import * as vscode from 'vscode';
import { parseVimKeySequence } from '../core/keySequenceParser';
import { KeyHint, VimMode } from '../core/types';
import { humanizeCommand } from './commandLabel';

interface RawVimBinding {
  before?: string[];
  after?: string[];
  commands?: Array<string | { command: string; args?: unknown }>;
}

const SECTIONS: Array<{ setting: string; modes: VimMode[] }> = [
  { setting: 'normalModeKeyBindings', modes: ['Normal'] },
  { setting: 'normalModeKeyBindingsNonRecursive', modes: ['Normal'] },
  { setting: 'insertModeKeyBindings', modes: ['Insert'] },
  { setting: 'insertModeKeyBindingsNonRecursive', modes: ['Insert'] },
  { setting: 'visualModeKeyBindings', modes: ['Visual', 'VisualLine', 'VisualBlock'] },
  { setting: 'visualModeKeyBindingsNonRecursive', modes: ['Visual', 'VisualLine', 'VisualBlock'] },
  { setting: 'operatorPendingModeKeyBindings', modes: ['Normal'] },
  { setting: 'operatorPendingModeKeyBindingsNonRecursive', modes: ['Normal'] },
];

function commandId(command: RawVimBinding['commands']): string | undefined {
  const first = command?.[0];
  if (typeof first === 'string') {
    return first;
  }
  return first?.command;
}

/** Read and convert every configured VSCodeVim mapping. */
export function readVimSettingsHints(): KeyHint[] {
  const config = vscode.workspace.getConfiguration('vim');
  const leader = config.get<string>('leader') ?? '\\';
  const hints: KeyHint[] = [];

  for (const section of SECTIONS) {
    const bindings = config.get<RawVimBinding[]>(section.setting, []);
    if (!Array.isArray(bindings)) {
      continue;
    }

    bindings.forEach((binding, index) => {
      if (!Array.isArray(binding?.before) || binding.before.length === 0) {
        return;
      }
      const sequence = parseVimKeySequence(binding.before, { leader });
      if (sequence.length === 0) {
        return;
      }
      const command = commandId(binding.commands);
      const after = Array.isArray(binding.after) ? binding.after : undefined;
      const label =
        after !== undefined && after.length > 0
          ? after.join('')
          : command !== undefined
            ? humanizeCommand(command)
            : binding.before.join('');

      const hint: KeyHint = {
        id: `vim-config.${section.setting}.${index}`,
        modes: [...section.modes],
        sequence,
        label,
        icon: 'vim',
        description: command ?? after?.join(' '),
        source: 'vim-config',
        confidence: 'exact',
      };
      if (command !== undefined) {
        hint.command = command;
      }
      if (after !== undefined) {
        hint.vimAfter = after;
      }
      hints.push(hint);
    });
  }

  return hints;
}
