/**
 * Keyboard layout resolution and legend mapping.
 *
 * Physical key codes stay stable; the selected letter layout decides which
 * canonical key a code produces and which legend the cap shows. This lets Vim
 * hints authored in letters (h/j/k/l) light up the keys that actually produce
 * those letters on Colemak and similar layouts.
 */
import { baseKeyFromCode, keyCapLabel, shiftedCharacter } from './keyCanonicalizer';
import { KeyboardLayout, KeyboardRow, KeyLegend, KeyToken } from './types';

export interface RawLayoutDefinition {
  id: string;
  name: string;
  extends?: string;
  rows?: KeyboardRow[];
  keymap?: Record<string, KeyLegend>;
}

/**
 * Resolve a layout definition, inheriting rows from another layout when
 * `extends` is set (`colemak` only overrides legends, not the physical shape).
 */
export function resolveLayout(
  definitions: Record<string, RawLayoutDefinition>,
  id: string,
  depth = 0,
): KeyboardLayout {
  const definition = definitions[id];
  if (definition === undefined) {
    throw new Error(`unknown keyboard layout: ${id}`);
  }
  if (depth > 5) {
    throw new Error(`keyboard layout inheritance cycle at ${id}`);
  }

  let rows = definition.rows;
  if (rows === undefined) {
    if (definition.extends === undefined) {
      throw new Error(`layout ${id} has neither rows nor extends`);
    }
    rows = resolveLayout(definitions, definition.extends, depth + 1).rows;
  }

  const layout: KeyboardLayout = {
    id: definition.id,
    name: definition.name,
    rows,
  };
  if (definition.keymap !== undefined) {
    layout.keymap = definition.keymap;
  }
  return layout;
}

function keyCodes(layout: KeyboardLayout): string[] {
  const codes: string[] = [];
  for (const row of layout.rows) {
    for (const key of row.keys) {
      codes.push(key.code);
    }
  }
  return codes;
}

function printableBase(base: string): boolean {
  return base.length === 1;
}

export interface LayoutMap {
  layout: KeyboardLayout;
  /** Layout base character for a physical code (US fallback). */
  baseForCode(code: string): string;
  /** Layout shifted character for a base character, if printable. */
  shiftedForBase(base: string): string | undefined;
  /** Physical code that produces a base character in this layout. */
  codeForBase(base: string): string | undefined;
  /** Physical code that produces a shifted character in this layout. */
  codeForShifted(shifted: string): string | undefined;
  /** Legend shown on the cap for a physical code. */
  labelForCode(code: string): string;
}

/**
 * Legend shown on a physical cap for the given layout. Overrides from the
 * layout's keymap win; all other keys keep their US/QWERTY legend.
 */
export function labelForCode(layout: KeyboardLayout, code: string): string {
  const override = layout.keymap?.[code];
  if (override !== undefined) {
    return override.base.length === 1 ? override.base.toUpperCase() : keyCapLabel(override.base);
  }
  return keyCapLabel(baseKeyFromCode(code));
}

/**
 * Build the code ↔ character mapping for a layout.
 *
 * Reverse maps prefer layout overrides over US/QWERTY defaults, so `o` resolves
 * to physical Semicolon on Colemak (not KeyO).
 */
export function createLayoutMap(layout: KeyboardLayout): LayoutMap {
  const overrides = layout.keymap ?? {};
  const codes = keyCodes(layout);
  const baseByCode = new Map<string, string>();
  const codeByBase = new Map<string, string>();
  const shiftedByBase = new Map<string, string>();
  const codeByShifted = new Map<string, string>();

  for (const code of codes) {
    const override = overrides[code];
    const base = override?.base ?? baseKeyFromCode(code);
    const shifted = override?.shift ?? shiftedCharacter(base);
    baseByCode.set(code, base);
    if (!codeByBase.has(base)) {
      codeByBase.set(base, code);
    }
    if (shifted !== undefined) {
      shiftedByBase.set(base, shifted);
      if (!codeByShifted.has(shifted)) {
        codeByShifted.set(shifted, code);
      }
    }
  }

  // Layout overrides win over the US-derived reverse entries above.
  for (const [code, legend] of Object.entries(overrides)) {
    codeByBase.set(legend.base, code);
    codeByShifted.set(legend.shift, code);
  }

  return {
    layout,
    baseForCode: (code) => baseByCode.get(code) ?? baseKeyFromCode(code),
    shiftedForBase: (base) =>
      shiftedByBase.get(base) ?? (printableBase(base) ? shiftedCharacter(base) : undefined),
    codeForBase: (base) => codeByBase.get(base),
    codeForShifted: (shifted) => codeByShifted.get(shifted),
    labelForCode: (code) => labelForCode(layout, code),
  };
}

/**
 * Physical cap (US position id) that should display a hint token.
 *
 * The token carries a canonical key; the layout maps it back to the physical
 * code, and caps are always keyed by the US position of that code.
 */
export function capKeyForToken(map: LayoutMap, token: KeyToken): string {
  const modifierKeys = new Set(['control', 'alt', 'shift', 'meta']);
  if (modifierKeys.has(token.key)) {
    return token.key;
  }
  const code = map.codeForBase(token.key) ?? map.codeForShifted(token.key) ?? token.code;
  return baseKeyFromCode(code);
}

/** Lookup helper used by tests and diagnostics. */
export function legendForCode(layout: KeyboardLayout, code: string): KeyLegend | undefined {
  return layout.keymap?.[code];
}
