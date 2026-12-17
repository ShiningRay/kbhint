/**
 * Typed access to the `kbhint.*` settings.
 */
import * as vscode from 'vscode';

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
  };
}

/** True when an event touches any kbhint setting. */
export function affectsKbhint(event: vscode.ConfigurationChangeEvent): boolean {
  return event.affectsConfiguration('kbhint');
}
