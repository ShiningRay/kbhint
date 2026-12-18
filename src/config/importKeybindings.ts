/**
 * Reads the three available VS Code keybinding sources:
 *
 * 1. the user `keybindings.json` (opened through the official command and read
 *    from its virtual document),
 * 2. `contributes.keybindings` of every installed extension,
 * 3. the default keyboard shortcuts JSON document.
 *
 * The result is a high-coverage reconstruction, not a guaranteed mirror of the
 * runtime resolver: `when` clauses are not evaluated here.
 */
import * as vscode from 'vscode';
import { HintSource, KeyHint } from '../core/types';
import { parseJsonc } from './jsonc';
import { keybindingsToHints, RawKeybinding } from './vscodeKeybindings';

export interface KeybindingImportResult {
  hints: KeyHint[];
  warnings: string[];
  counts: Partial<Record<HintSource, number>>;
}

async function readKeybindingsDocument(kind: 'user' | 'default'): Promise<string | undefined> {
  const command =
    kind === 'user'
      ? 'workbench.action.openGlobalKeybindingsFile'
      : 'workbench.action.openDefaultKeybindingsFile';

  const before = vscode.window.activeTextEditor?.document.uri.toString();
  try {
    await vscode.commands.executeCommand(command);
  } catch {
    return undefined;
  }

  const editor = vscode.window.activeTextEditor;
  if (editor === undefined) {
    return undefined;
  }
  const after = editor.document.uri.toString();
  const text = editor.document.getText();

  // Only close the editor if this command opened it.
  if (after !== before) {
    try {
      await vscode.commands.executeCommand('workbench.action.closeActiveEditor');
    } catch {
      // Closing is best effort; the text has already been captured.
    }
  }

  return text;
}

function parseKeybindings(text: string, source: string, warnings: string[]): RawKeybinding[] {
  let parsed: unknown;
  try {
    parsed = parseJsonc(text);
  } catch (error) {
    warnings.push(`${source}: invalid JSONC (${String(error)})`);
    return [];
  }
  if (!Array.isArray(parsed)) {
    warnings.push(`${source}: expected an array of keybindings`);
    return [];
  }
  return parsed.filter(
    (item): item is RawKeybinding => item !== null && typeof item === 'object',
  );
}

export function extensionKeybindings(): RawKeybinding[] {
  const collected: RawKeybinding[] = [];
  for (const extension of vscode.extensions.all) {
    const manifest = extension.packageJSON as {
      contributes?: { keybindings?: unknown };
    } | undefined;
    const keybindings = manifest?.contributes?.keybindings;
    if (!Array.isArray(keybindings)) {
      continue;
    }
    for (const binding of keybindings) {
      if (binding !== null && typeof binding === 'object') {
        collected.push(binding as RawKeybinding);
      }
    }
  }
  return collected;
}

export async function importVSCodeKeybindings(): Promise<KeybindingImportResult> {
  const hints: KeyHint[] = [];
  const warnings: string[] = [];
  const counts: Partial<Record<HintSource, number>> = {};

  const add = (source: HintSource, converted: KeyHint[]): void => {
    hints.push(...converted);
    counts[source] = (counts[source] ?? 0) + converted.length;
  };

  const userText = await readKeybindingsDocument('user');
  if (userText === undefined) {
    warnings.push('Could not read the user keybindings file');
  } else {
    add(
      'vscode-user',
      keybindingsToHints(parseKeybindings(userText, 'User keybindings', warnings), {
        source: 'vscode-user',
        idPrefix: 'vscode.user',
        confidence: (binding) => (binding.when !== undefined ? 'approximate' : 'exact'),
      }),
    );
  }

  add(
    'vscode-extension',
    keybindingsToHints(extensionKeybindings(), {
      source: 'vscode-extension',
      idPrefix: 'vscode.extension',
      confidence: (binding) => (binding.when !== undefined ? 'approximate' : 'exact'),
    }),
  );

  const defaultText = await readKeybindingsDocument('default');
  if (defaultText === undefined) {
    warnings.push('Could not read the default keybindings document');
  } else {
    add(
      'vscode-default',
      keybindingsToHints(parseKeybindings(defaultText, 'Default keybindings', warnings), {
        source: 'vscode-default',
        idPrefix: 'vscode.default',
        // The default document is not an exhaustive list and its `when`
        // clauses are not evaluated here.
        confidence: 'inferred',
      }),
    );
  }

  return { hints, warnings, counts };
}
