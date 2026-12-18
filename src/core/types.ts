/**
 * Shared, VS Code-free type definitions for kbhint.
 *
 * The same module is bundled into the extension host, the native helper and
 * the webview, so it must not import `vscode` or Node APIs.
 */

/** Vim editing modes surfaced by the mode provider. */
export type VimMode =
  | 'Normal'
  | 'Insert'
  | 'Visual'
  | 'VisualLine'
  | 'VisualBlock'
  | 'Replace'
  | 'Commandline'
  | 'Disabled';

export const VIM_MODES: readonly VimMode[] = [
  'Normal',
  'Insert',
  'Visual',
  'VisualLine',
  'VisualBlock',
  'Replace',
  'Commandline',
  'Disabled',
];

/** A physical modifier, normalized across left/right keys and platforms. */
export type Modifier = 'Ctrl' | 'Alt' | 'Shift' | 'Meta';

export const MODIFIER_ORDER: readonly Modifier[] = ['Ctrl', 'Alt', 'Shift', 'Meta'];

/**
 * One canonical key press.
 *
 * `code` is the physical key identifier (DOM-style code such as `KeyD` or a
 * named key such as `Escape`). `key` is the canonical, layout-independent key
 * id used for matching (`d`, `escape`, `left`, ...). `modifiers` never contains
 * raw text and is sorted by {@link MODIFIER_ORDER}.
 */
export interface KeyToken {
  code: string;
  key: string;
  modifiers: Modifier[];
}

/** Health of the native listener process. */
export type HelperStatus = 'ok' | 'permission-required' | 'unavailable' | 'stopped';

/** Minimal state snapshot used by the UI and the status bar. */
export interface KeyboardState {
  mode: VimMode;
  modifiers: Modifier[];
  prefix: KeyToken[];
  pressedKey?: string;
  helperStatus: HelperStatus;
}

/** Where a hint came from. Higher priority sources win on conflicts. */
export type HintSource =
  | 'builtin'
  | 'vim-config'
  | 'user'
  | 'vscode-user'
  | 'vscode-extension'
  | 'vscode-default';

/** How trustworthy an imported hint is. */
export type HintConfidence = 'exact' | 'approximate' | 'inferred';

/** One keyboard hint (a mapping entry). */
export interface KeyHint {
  id: string;
  modes: VimMode[];
  sequence: KeyToken[];
  label: string;
  icon: string;
  description?: string;
  source: HintSource;
  command?: string;
  vimAfter?: string[];
  confidence?: HintConfidence;
}

/** Visual state of a single key cap. */
export type KeyCapState =
  | 'idle'
  | 'mapped'
  | 'active'
  | 'modifier'
  | 'prefix'
  | 'next';

/** Rendered information for one physical key. */
export interface KeyCap {
  /** Canonical base key id, e.g. `d`, `escape`, `control`. */
  key: string;
  state: KeyCapState;
  label?: string;
  icon?: string;
  description?: string;
  /** Formatted sequence that produced this cap, e.g. `d → w`. */
  sequence?: string;
  /** True when the cap starts a longer sequence (operator pending, chord). */
  hasMore?: boolean;
  hintIds: string[];
  /** Canonical key this cap would press, used for click-to-execute. */
  token?: KeyToken;
  /** VS Code command the best hint would run on click. */
  command?: string;
  /** Vim keys the best hint would replay on click. */
  vimAfter?: string[];
  /** Source of the winning hint. */
  source?: HintSource;
  /** Confidence of the winning hint. */
  confidence?: HintConfidence;
  /** Modes the winning hint applies to. */
  modes?: VimMode[];
}

/** Everything the webview needs to draw the current keyboard layer. */
export interface KeyboardView {
  mode: VimMode;
  modifiers: Modifier[];
  /** Formatted prefix tokens, e.g. `["<C-w>"]`. */
  prefix: string[];
  prefixLabel?: string;
  caps: Record<string, KeyCap>;
  helperStatus: HelperStatus;
  manualMode: boolean;
  manualModifiers: Modifier[];
  /** Modifiers pinned by `kbhint.defaultModifiers`. */
  pinnedModifiers: Modifier[];
}

/** Raw key event as produced by the native helper. */
export interface RawKeyEvent {
  type: 'keydown' | 'keyup';
  /** DOM-style physical code, e.g. `KeyA`, `ControlLeft`, `Escape`. */
  code: string;
  /** Canonical base key derived from the physical code. */
  key: string;
  modifiers: Modifier[];
  time: number;
}

/** Messages sent from the extension host to the webview. */
export type HostToWebviewMessage =
  | { type: 'view'; view: KeyboardView }
  | { type: 'layout'; layout: KeyboardLayout }
  | { type: 'options'; showOnlyMapped: boolean }
  | { type: 'notice'; level: 'info' | 'warn'; text: string };

/** Messages sent from the webview to the extension host. */
export type WebviewToHostMessage =
  | { type: 'ready' }
  | { type: 'toggleManualModifier'; modifier: Modifier }
  | { type: 'setManualMode'; mode: VimMode | null }
  | { type: 'clearPrefix' }
  | { type: 'pressKey'; key: string };

/** A keyboard layout definition loaded from `data/layouts`. */
export interface KeyboardLayout {
  id: string;
  name: string;
  rows: KeyboardRow[];
  /**
   * Optional per-physical-code legend overrides for non-US letter layouts.
   * Codes not listed keep their US/QWERTY legend.
   */
  keymap?: Record<string, KeyLegend>;
}

/** Base and shifted character produced by one physical key. */
export interface KeyLegend {
  base: string;
  shift: string;
}

export interface KeyboardRow {
  keys: KeyboardKey[];
}

export interface KeyboardKey {
  /** Physical code used to resolve the canonical key. */
  code: string;
  /** Width in key units. */
  width?: number;
  /** Optional explicit label override (e.g. arrow glyphs). */
  label?: string;
  /** Modifier key this cap represents, if any. */
  modifier?: Modifier;
}
