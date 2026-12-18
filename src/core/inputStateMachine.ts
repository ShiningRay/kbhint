/**
 * Deterministic input state machine.
 *
 * Consumes canonical key events plus mode/helper signals and derives the
 * keyboard layer shown by the webview. No `vscode` or Node imports.
 */
import {
  baseKeyFromCode,
  formatToken,
  isModifierKey,
  matchesModifierLayer,
  modifierForModifierKey,
  normalizeModifiers,
  sequenceId,
  tokenId,
} from './keyCanonicalizer';
import { MappingRegistry } from './mappingRegistry';
import { PrefixMatcher } from './prefixMatcher';
import {
  HelperStatus,
  KeyCap,
  KeyHint,
  KeyToken,
  KeyboardState,
  KeyboardView,
  Modifier,
  VimMode,
} from './types';

export interface TimerScheduler {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const defaultScheduler: TimerScheduler = {
  setTimeout: (callback, ms) => setTimeout(callback, ms),
  clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export type CapKeyResolver = (token: KeyToken) => string;

const defaultCapKeyResolver: CapKeyResolver = (token) => baseKeyFromCode(token.code);

export interface InputStateMachineOptions {
  registry: MappingRegistry;
  prefixTimeoutMs?: number;
  scheduler?: TimerScheduler;
  /** Maps a canonical token to the physical (US position) key cap. */
  capKeyForToken?: CapKeyResolver;
  /** Minimum time a pressed cap stays highlighted after keyup. */
  pressFlashMs?: number;
}

type ViewListener = (view: KeyboardView, state: KeyboardState) => void;

const MODIFIER_KEYS: Record<string, Modifier> = {
  control: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
  meta: 'Meta',
};

export class InputStateMachine {
  private readonly registry: MappingRegistry;
  private readonly scheduler: TimerScheduler;

  private mode: VimMode = 'Normal';
  private manualMode: VimMode | null = null;
  private physicalModifiers = new Set<Modifier>();
  private manualModifiers = new Set<Modifier>();
  private pinnedModifiers = new Set<Modifier>();
  private prefix: KeyToken[] = [];
  private pressedToken: KeyToken | undefined;
  private helperStatus: HelperStatus = 'stopped';
  private prefixTimeoutMs: number;
  private prefixTimer: unknown;
  private pressFlashMs: number;
  private pressedClearTimer: unknown;

  private matchers = new Map<VimMode, PrefixMatcher>();
  private listeners = new Set<ViewListener>();
  private capKeyResolver: CapKeyResolver;

  constructor(options: InputStateMachineOptions) {
    this.registry = options.registry;
    this.scheduler = options.scheduler ?? defaultScheduler;
    this.prefixTimeoutMs = options.prefixTimeoutMs ?? 1000;
    this.pressFlashMs = options.pressFlashMs ?? 120;
    this.capKeyResolver = options.capKeyForToken ?? defaultCapKeyResolver;
    this.registry.onChange(() => {
      this.matchers.clear();
      this.emit();
    });
  }

  /** Switch the physical-key mapping when the user changes layout. */
  setCapKeyResolver(resolver: CapKeyResolver): void {
    this.capKeyResolver = resolver;
    this.emit();
  }

  private capKey(token: KeyToken): string {
    return this.capKeyResolver(token);
  }

  // ---------------------------------------------------------------- inputs

  keyDown(token: KeyToken): void {
    if (isModifierKey(token.key)) {
      const modifier = modifierForModifierKey(token.key);
      if (modifier !== undefined && !this.physicalModifiers.has(modifier)) {
        this.physicalModifiers.add(modifier);
        this.emit();
      }
      return;
    }

    this.cancelPressedClear();
    this.pressedToken = token;
    const sequence = [...this.prefix, token];
    const match = this.matcher().match(sequence);

    if (match.kind === 'prefix') {
      this.prefix = sequence;
      this.restartPrefixTimer();
    } else if (match.kind === 'exact') {
      this.prefix = [];
      this.cancelPrefixTimer();
    }
    // `none`: keep the existing prefix until it times out.

    this.emit();
  }

  keyUp(token: KeyToken): void {
    if (isModifierKey(token.key)) {
      const modifier = modifierForModifierKey(token.key);
      if (modifier !== undefined && this.physicalModifiers.delete(modifier)) {
        this.emit();
      }
      return;
    }

    if (this.pressedToken !== undefined && tokenId(this.pressedToken) === tokenId(token)) {
      // Keep the cap visible for a minimum flash so quick taps are readable.
      this.schedulePressedClear();
      this.emit();
    }
  }

  /** Window blur: drop every held physical key and the pending prefix. */
  handleBlur(): void {
    const hadState =
      this.physicalModifiers.size > 0 || this.prefix.length > 0 || this.pressedToken !== undefined;
    this.physicalModifiers.clear();
    this.prefix = [];
    this.pressedToken = undefined;
    this.cancelPrefixTimer();
    this.cancelPressedClear();
    if (hadState) {
      this.emit();
    }
  }

  setMode(mode: VimMode): void {
    if (mode === this.mode) {
      return;
    }
    this.mode = mode;
    // Vim mode changes keep the physically held key highlighted; only the
    // pending prefix is stale.
    this.resetTransient(false);
    this.emit();
  }

  setManualMode(mode: VimMode | null): void {    if (mode === this.manualMode) {
      return;
    }
    this.manualMode = mode;
    this.resetTransient(true);
    this.emit();
  }

  getManualMode(): VimMode | null {
    return this.manualMode;
  }

  /** Modifiers configured to be treated as held (`kbhint.defaultModifiers`). */
  setPinnedModifiers(modifiers: readonly Modifier[]): void {
    const next = new Set(modifiers);
    const unchanged =
      next.size === this.pinnedModifiers.size &&
      [...next].every((modifier) => this.pinnedModifiers.has(modifier));
    if (unchanged) {
      return;
    }
    this.pinnedModifiers = next;
    this.emit();
  }

  toggleManualModifier(modifier: Modifier): void {
    if (this.manualModifiers.has(modifier)) {
      this.manualModifiers.delete(modifier);
    } else {
      this.manualModifiers.add(modifier);
    }
    this.emit();
  }

  clearManualModifiers(): void {
    if (this.manualModifiers.size === 0) {
      return;
    }
    this.manualModifiers.clear();
    this.emit();
  }

  setHelperStatus(status: HelperStatus): void {
    if (status === this.helperStatus) {
      return;
    }
    this.helperStatus = status;
    this.emit();
  }

  setPrefixTimeout(ms: number): void {
    this.prefixTimeoutMs = ms;
  }

  clearPrefix(): void {
    if (this.prefix.length === 0) {
      return;
    }
    this.prefix = [];
    this.cancelPrefixTimer();
    this.emit();
  }

  // ---------------------------------------------------------------- output

  getState(): KeyboardState {    const state: KeyboardState = {
      mode: this.effectiveMode(),
      modifiers: this.effectiveModifiers(),
      prefix: [...this.prefix],
      helperStatus: this.helperStatus,
    };
    if (this.pressedToken !== undefined) {
      state.pressedKey = tokenId(this.pressedToken);
    }
    return state;
  }

  getView(): KeyboardView {
    const mode = this.effectiveMode();
    const modifiers = this.effectiveModifiers();
    const caps: Record<string, KeyCap> = {};
    const capSequenceLength = new Map<string, number>();

    const hintMeta = (hint: KeyHint | undefined): Partial<KeyCap> =>
      hint === undefined
        ? {}
        : { source: hint.source, confidence: hint.confidence, modes: hint.modes };

    const putCap = (cap: KeyCap, sequenceLength: number): void => {
      const previousLength = capSequenceLength.get(cap.key);
      if (previousLength !== undefined && previousLength <= sequenceLength) {
        return;
      }
      caps[cap.key] = cap;
      capSequenceLength.set(cap.key, sequenceLength);
    };

    // Modifier caps are always present so the keyboard can show their state.
    for (const [key, modifier] of Object.entries(MODIFIER_KEYS)) {
      const held = modifiers.includes(modifier);
      putCap(
        {
          key,
          state: held ? 'modifier' : 'idle',
          label: modifier === 'Meta' ? '⌘' : modifier,
          hintIds: [],
          token: { code: key, key, modifiers: [] },
        },
        0,
      );
    }

    const hints = this.registry.hintsForMode(mode);

    if (this.prefix.length > 0) {
      const match = this.matcher().match(this.prefix);

      for (let index = 0; index < this.prefix.length; index += 1) {
        const token = this.prefix[index];
        const hint = this.matcher().shortestHintWithPrefix(this.prefix.slice(0, index + 1));
        putCap(
          {
            key: this.capKey(token),
            state: 'prefix',
            label: hint?.label ?? formatToken(token),
            icon: hint?.icon,
            hintIds: hint ? [hint.id] : [],
            sequence: this.prefix.map(formatToken).join(' '),
            ...hintMeta(hint),
            token,
            ...(hint?.command !== undefined ? { command: hint.command } : {}),
            ...(hint?.vimAfter !== undefined ? { vimAfter: hint.vimAfter } : {}),
          },
          // Prefix caps are stronger than ordinary mapped caps.
          -1,
        );
      }

      if (match.kind === 'prefix') {
        for (const nextTokenId of match.nextTokenIds) {
          const nextHint = this.shortestHintForNextToken(nextTokenId);
          if (nextHint === undefined) {
            continue;
          }
          const nextToken = nextHint.sequence[this.prefix.length];
          if (nextToken === undefined) {
            continue;
          }
          putCap(
            {
              key: this.capKey(nextToken),
              state: 'next',
              label: nextHint.label,
              icon: nextHint.icon,
              description: nextHint.description,
              hintIds: [nextHint.id],
              sequence: nextHint.sequence.map(formatToken).join(' '),
              ...hintMeta(nextHint),
              token: nextToken,
              ...(nextHint.command !== undefined ? { command: nextHint.command } : {}),
              ...(nextHint.vimAfter !== undefined ? { vimAfter: nextHint.vimAfter } : {}),
            },
            -2,
          );
        }
      } else if (match.kind === 'exact') {
        for (const hintId of match.hintIds) {
          const hint = this.matcher().getHint(hintId);
          if (hint === undefined) {
            continue;
          }
          const lastToken = hint.sequence[hint.sequence.length - 1];
          putCap(
            {
              key: this.capKey(lastToken),
              state: 'next',
              label: hint.label,
              icon: hint.icon,
              description: hint.description,
              hintIds: hint.sequence.length > 0 ? [hint.id] : [],
              sequence: hint.sequence.map(formatToken).join(' '),
              ...hintMeta(hint),
              token: lastToken,
              ...(hint.command !== undefined ? { command: hint.command } : {}),
              ...(hint.vimAfter !== undefined ? { vimAfter: hint.vimAfter } : {}),
            },
            -2,
          );
        }
      }
    } else {
      for (const hint of hints) {
        const first = hint.sequence[0];
        if (first === undefined || !matchesModifierLayer(first, modifiers)) {
          continue;
        }
        const startsPrefix = this.matcher().match([first]).kind === 'prefix';
        putCap(
          {
            key: this.capKey(first),
            state: 'mapped',
            label: hint.label,
            icon: hint.icon,
            description: hint.description,
            hintIds: [hint.id],
            sequence: hint.sequence.map(formatToken).join(' '),
            hasMore: hint.sequence.length > 1 || startsPrefix,
            ...hintMeta(hint),
            token: first,
            ...(hint.command !== undefined ? { command: hint.command } : {}),
            ...(hint.vimAfter !== undefined ? { vimAfter: hint.vimAfter } : {}),
          },
          // Prefer shorter hints, then hints that open a longer sequence.
          hint.sequence.length * 2 + (startsPrefix ? 0 : 1),
        );
      }
    }

    if (this.pressedToken !== undefined) {
      const pressedKey = this.capKey(this.pressedToken);
      const existing = caps[pressedKey];
      caps[pressedKey] =
        existing !== undefined
          ? { ...existing, state: 'active' }
          : {
              key: pressedKey,
              state: 'active',
              label: formatToken(this.pressedToken),
              hintIds: [],
              token: this.pressedToken,
            };
    }

    const prefixHint =
      this.prefix.length > 0 ? this.matcher().shortestHintWithPrefix(this.prefix) : undefined;

    return {
      mode,
      modifiers,
      prefix: this.prefix.map(formatToken),
      prefixLabel: prefixHint?.label,
      caps,
      helperStatus: this.helperStatus,
      manualMode: this.manualMode !== null,
      manualModifiers: normalizeModifiers([...this.manualModifiers]),
      pinnedModifiers: normalizeModifiers([...this.pinnedModifiers]),
    };
  }

  onChange(listener: ViewListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ---------------------------------------------------------------- internals

  private effectiveMode(): VimMode {
    return this.manualMode ?? this.mode;
  }

  private effectiveModifiers(): Modifier[] {
    return normalizeModifiers([
      ...this.physicalModifiers,
      ...this.manualModifiers,
      ...this.pinnedModifiers,
    ]);
  }

  private matcher(): PrefixMatcher {
    const mode = this.effectiveMode();
    let matcher = this.matchers.get(mode);
    if (matcher === undefined) {
      matcher = new PrefixMatcher(this.registry.hintsForMode(mode));
      this.matchers.set(mode, matcher);
    }
    return matcher;
  }

  private shortestHintForNextToken(nextTokenId: string): KeyHint | undefined {
    const candidates = this.matcher()
      .hintsWithPrefix(this.prefix)
      .filter((hint) => {
        const token = hint.sequence[this.prefix.length];
        return token !== undefined && tokenId(token) === nextTokenId;
      })
      .sort((a, b) => a.sequence.length - b.sequence.length);
    return candidates[0];
  }

  private resetTransient(includePressed: boolean): void {
    this.prefix = [];
    this.cancelPrefixTimer();
    if (includePressed) {
      this.pressedToken = undefined;
      this.cancelPressedClear();
    }
  }

  private restartPrefixTimer(): void {
    this.cancelPrefixTimer();
    this.prefixTimer = this.scheduler.setTimeout(() => {
      this.prefixTimer = undefined;
      if (this.prefix.length > 0) {
        this.prefix = [];
        this.emit();
      }
    }, this.prefixTimeoutMs);
  }

  private cancelPrefixTimer(): void {
    if (this.prefixTimer !== undefined) {
      this.scheduler.clearTimeout(this.prefixTimer);
      this.prefixTimer = undefined;
    }
  }

  private schedulePressedClear(): void {
    this.cancelPressedClear();
    this.pressedClearTimer = this.scheduler.setTimeout(() => {
      this.pressedClearTimer = undefined;
      this.pressedToken = undefined;
      this.emit();
    }, this.pressFlashMs);
  }

  private cancelPressedClear(): void {
    if (this.pressedClearTimer !== undefined) {
      this.scheduler.clearTimeout(this.pressedClearTimer);
      this.pressedClearTimer = undefined;
    }
  }

  private emit(): void {
    const view = this.getView();
    const state = this.getState();
    for (const listener of this.listeners) {
      listener(view, state);
    }
  }

  /** Exposed for diagnostics: the resolved conflict-free hint count. */
  hintCount(): number {
    return this.registry.resolvedCount();
  }

  /** Exposed for diagnostics: the current prefix identity. */
  prefixId(): string {
    return sequenceId(this.prefix);
  }
}
