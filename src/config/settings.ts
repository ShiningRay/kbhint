/**
 * Typed access to the `kbhint.*` settings.
 */
import * as vscode from 'vscode';
import { Modifier, MODIFIER_ORDER } from '../core/types';

export interface KbhintSettings {
  enabled: boolean;
  layout: string;
  showOnlyMapped: boolean;
  prefixTimeout: number;
  nativeListener: 'auto' | 'on' | 'off';
  maxHelperRestarts: number;
  pollInterval: number;
  importVimSettings: boolean;
  importVSCodeKeybindings: boolean;
  userMappings: unknown[];
  defaultModifiers: Modifier[];
}

export function readSettings(): KbhintSettings {
  const config = vscode.workspace.getConfiguration('kbhint');
  return {
    enabled: config.get<boolean>('enabled', true),
    layout: config.get<string>('layout', 'ansi60'),
    showOnlyMapped: config.get<boolean>('showOnlyMapped', false),
    prefixTimeout: config.get<number>('prefixTimeout', 1000),
    nativeListener: config.get<'auto' | 'on' | 'off'>('nativeListener', 'auto'),
    maxHelperRestarts: config.get<number>('maxHelperRestarts', 3),
    pollInterval: config.get<number>('vimModePollInterval', 100),
    importVimSettings: config.get<boolean>('import.vimSettings', true),
    importVSCodeKeybindings: config.get<boolean>('import.vscodeKeybindings', true),
    userMappings: config.get<unknown[]>('mappings', []),
    defaultModifiers: (config.get<string[]>('defaultModifiers', []) ?? []).filter(
      (value): value is Modifier => (MODIFIER_ORDER as readonly string[]).includes(value),
    ),
  };
}

/** True when an event touches any kbhint setting. */
export function affectsKbhint(event: vscode.ConfigurationChangeEvent): boolean {
  return event.affectsConfiguration('kbhint');
}
