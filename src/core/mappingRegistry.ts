/**
 * Holds hints from every source and resolves precedence.
 *
 * Priority (highest first): kbhint user mappings > VSCodeVim settings >
 * builtin curated hints > VS Code user keybindings > extension-contributed
 * keybindings > default keybindings.
 *
 * Vim semantics intentionally outrank imported VS Code keybindings: the panel
 * describes what keys do in Vim mode. VS Code bindings fill the gaps.
 */
import { sequenceId } from './keyCanonicalizer';
import { HintSource, KeyHint, VimMode, VIM_MODES } from './types';

export const SOURCE_PRIORITY: Record<HintSource, number> = {
  user: 100,
  'vim-config': 80,
  builtin: 60,
  'vscode-user': 50,
  'vscode-extension': 40,
  'vscode-default': 30,
};

export const SOURCE_LABEL: Record<HintSource, string> = {
  user: 'kbhint settings',
  'vim-config': 'VSCodeVim',
  'vscode-user': 'VS Code user keybindings',
  'vscode-extension': 'VS Code extensions',
  'vscode-default': 'VS Code defaults',
  builtin: 'kbhint builtin',
};

export class MappingRegistry {
  private bySource = new Map<HintSource, Map<string, KeyHint>>();
  private listeners = new Set<() => void>();
  private cache = new Map<VimMode, KeyHint[]>();

  setSourceHints(source: HintSource, hints: readonly KeyHint[]): void {
    const map = new Map<string, KeyHint>();
    for (const hint of hints) {
      map.set(hint.id, hint);
    }
    this.bySource.set(source, map);
    this.invalidate();
  }

  clearSource(source: HintSource): void {
    if (this.bySource.delete(source)) {
      this.invalidate();
    }
  }

  clearAll(): void {
    this.bySource.clear();
    this.invalidate();
  }

  sources(): HintSource[] {
    return [...this.bySource.keys()];
  }

  hintsForSource(source: HintSource): KeyHint[] {
    return [...(this.bySource.get(source)?.values() ?? [])];
  }

  /** All hints, sorted by source priority (highest first). */
  all(): KeyHint[] {
    return [...this.bySource.entries()]
      .sort(([a], [b]) => SOURCE_PRIORITY[b] - SOURCE_PRIORITY[a])
      .flatMap(([, hints]) => [...hints.values()]);
  }

  /**
   * Conflict-resolved hints for one mode.
   *
   * Two hints conflict when they target the same mode with the same canonical
   * sequence. The higher-priority source wins; within a source, the first
   * entry wins.
   */
  hintsForMode(mode: VimMode): KeyHint[] {
    const cached = this.cache.get(mode);
    if (cached !== undefined) {
      return cached;
    }

    const seen = new Set<string>();
    const resolved: KeyHint[] = [];
    for (const hint of this.all()) {
      if (!hint.modes.includes(mode) || hint.sequence.length === 0) {
        continue;
      }
      const conflictKey = sequenceId(hint.sequence);
      if (seen.has(conflictKey)) {
        continue;
      }
      seen.add(conflictKey);
      resolved.push(hint);
    }

    this.cache.set(mode, resolved);
    return resolved;
  }

  /** Total number of hints after per-mode conflict resolution. */
  resolvedCount(): number {
    return VIM_MODES.reduce((total, mode) => total + this.hintsForMode(mode).length, 0);
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private invalidate(): void {
    this.cache.clear();
    for (const listener of this.listeners) {
      listener();
    }
  }
}
