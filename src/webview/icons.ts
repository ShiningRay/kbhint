/**
 * Self-contained inline SVG icon set for the keyboard webview.
 *
 * VS Code's codicon font is not shipped with kbhint, so each icon is drawn
 * from simple geometric paths. Unknown names fall back to a dot.
 */

const BASE_ICONS: Record<string, string> = {
  'arrow-left': '<path d="M13 8H3M7 4 3 8l4 4"/>',
  'arrow-right': '<path d="M3 8h10M9 4l4 4-4 4"/>',
  'arrow-up': '<path d="M8 13V3M4 7l4-4 4 4"/>',
  'arrow-down': '<path d="M8 3v10M4 9l4 4 4-4"/>',
  move: '<path d="M8 2v12M2 8h12M8 2 6 4M8 2l2 2M8 14l-2-2M8 14l2-2M2 8l2-2M2 8l2 2M14 8l-2-2M14 8l-2 2"/>',
  word: '<path d="M2 5l2 6 2-4 2 4 2-6"/>',
  'line-start': '<path d="M3 4v8M3 8h10"/>',
  'line-end': '<path d="M13 4v8M3 8h10"/>',
  file: '<path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/>',
  'page-down': '<path d="M8 2v8M4 7l4 4 4-4M3 14h10"/>',
  'page-up': '<path d="M8 14V6M4 9l4-4 4 4M3 2h10"/>',
  'jump-back': '<path d="M3 8h8a3 3 0 0 1 0 6H7"/><path d="M7 4 3 8l4 4"/>',
  'jump-forward': '<path d="M13 8H5a3 3 0 0 0 0 6h4"/><path d="M9 4l4 4-4 4"/>',
  trash: '<path d="M3 4h10M6 4V2h4v2M4 4l1 10h6l1-10M7 7v4M9 7v4"/>',
  pencil: '<path d="M3 13l1-3 7-7 2 2-7 7z"/><path d="M9 5l2 2"/>',
  copy: '<rect x="5" y="5" width="8" height="9" rx="1"/><path d="M3 11V3h8"/>',
  clipboard: '<rect x="4" y="3" width="8" height="11" rx="1"/><path d="M6 3V2h4v1M6 7h4M6 10h4"/>',
  backspace: '<path d="M6 3h8v10H6L2 8z"/><path d="M8 6l4 4M12 6l-4 4"/>',
  undo: '<path d="M4 8h7a3 3 0 0 1 0 6H8"/><path d="M7 5 4 8l3 3"/>',
  redo: '<path d="M12 8H5a3 3 0 0 0 0 6h3"/><path d="M9 5l3 3-3 3"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  append: '<path d="M3 8h8M8 5l3 3-3 3M13 3v10"/>',
  visual: '<rect x="2" y="3" width="6" height="5" rx="1"/><rect x="7" y="8" width="7" height="5" rx="1"/>',
  search: '<circle cx="7" cy="7" r="4"/><path d="M10 10l4 4"/>',
  terminal: '<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M4 6l2 2-2 2M8 10h3"/>',
  repeat: '<path d="M3 7a5 5 0 0 1 9-2M13 9a5 5 0 0 1-9 2"/><path d="M12 2v3h-3M4 14v-3h3"/>',
  macro: '<circle cx="8" cy="8" r="5"/><circle cx="8" cy="8" r="2" fill="currentColor"/>',
  flag: '<path d="M4 14V2M4 3h8l-2 3 2 3H4"/>',
  goto: '<path d="M3 13 13 3M7 3h6v6"/>',
  join: '<path d="M2 5h5M2 11h5M14 5H9M14 11H9"/><path d="M5 8h6"/>',
  case: '<path d="M2 13 5 4l3 9M3 10h4"/><path d="M10 13l2.5-7 2.5 7M10.7 11h3.6"/>',
  indent: '<path d="M2 3h12M2 13h12M2 8h4M10 8h4"/><path d="M7 5l3 3-3 3"/>',
  outdent: '<path d="M2 3h12M2 13h12M6 8h4M12 8h2"/><path d="M9 5 6 8l3 3"/>',
  wand: '<path d="M3 13 11 5M9 3l1 2 2 1-2 1-1 2-1-2-2-1 2-1z"/>',
  'plus-circle': '<circle cx="8" cy="8" r="5"/><path d="M5 8h6M8 5v6"/>',
  'minus-circle': '<circle cx="8" cy="8" r="5"/><path d="M5 8h6"/>',
  info: '<circle cx="8" cy="8" r="5"/><path d="M8 7v4M8 5h.01"/>',
  escape: '<path d="M12 3v6H6"/><path d="M9 6 6 9l3 3"/>',
  fold: '<path d="M4 6l4 4 4-4"/>',
  grid: '<rect x="2" y="2" width="5" height="5"/><rect x="9" y="2" width="5" height="5"/><rect x="2" y="9" width="5" height="5"/><rect x="9" y="9" width="5" height="5"/>',
  'split-h': '<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M2 8h12"/>',
  'split-v': '<rect x="2" y="3" width="12" height="10" rx="1"/><path d="M8 3v10"/>',
  windows: '<rect x="2" y="2" width="7" height="7"/><rect x="7" y="7" width="7" height="7"/><path d="M9 5h4v4"/>',
  close: '<path d="M4 4l8 8M12 4l-8 8"/>',
  register: '<rect x="3" y="5" width="10" height="8" rx="1"/><path d="M3 8h10M6 5V3h4v2"/>',
  completion: '<path d="M3 4h10M3 8h7M3 12h5"/><path d="M11 11l2 2 2-3"/>',
  tab: '<path d="M3 3v10M6 8h6M9 5l3 3-3 3"/>',
  enter: '<path d="M12 3v5a2 2 0 0 1-2 2H4"/><path d="M7 7l-3 3 3 3"/>',
  star: '<path d="M8 2l1.8 3.7 4 .6-2.9 2.8.7 4L8 11.2 4.4 13.1l.7-4L2.2 6.3l4-.6z"/>',
  command: '<path d="M6 3a2 2 0 1 0 0 4h4a2 2 0 1 0 0-4v8a2 2 0 1 0 0 4H6a2 2 0 1 0 0-4h4"/>',
  vim: '<path d="M2 3h3l3 8 3-8h3"/><path d="M13 3v10"/>',
  dot: '<circle cx="8" cy="8" r="2" fill="currentColor"/>',
};

const ALIASES: Record<string, string> = {
  motion: 'move',
  'motion-left': 'arrow-left',
  'motion-right': 'arrow-right',
  'motion-up': 'arrow-up',
  'motion-down': 'arrow-down',
  'word-prev': 'word',
  'word-end': 'word',
  'file-start': 'file',
  'file-end': 'file',
  'search-next': 'search',
  'search-prev': 'search',
  'switch-window': 'windows',
  'number-inc': 'plus-circle',
  'number-dec': 'minus-circle',
  hover: 'info',
  change: 'pencil',
  yank: 'copy',
  paste: 'clipboard',
  delete: 'trash',
  insert: 'plus',
  'split-horizontal': 'split-h',
  'split-vertical': 'split-v',
};

/** Render an icon as an inline SVG string. */
export function renderIcon(name: string | undefined): string {
  const resolved = name !== undefined ? (ALIASES[name] ?? name) : 'dot';
  const inner = BASE_ICONS[resolved] ?? BASE_ICONS.dot;
  return `<svg class="icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

export function knownIcons(): string[] {
  return [...Object.keys(BASE_ICONS), ...Object.keys(ALIASES)];
}
