/**
 * VS Code end-to-end suite, executed inside the extension host by
 * `Code --extensionDevelopmentPath=... --extensionDevelopmentPath=<vim> --extensionTestsPath=...`.
 *
 * It verifies the real integration: extension activation, commands, VSCodeVim
 * mode propagation into kbhint's state, panel resolution, manual fallback and
 * keybinding import. It never simulates OS-level keys.
 */
const assert = require('assert');
const vscode = require('vscode');

const MODE_TIMEOUT_MS = 3000;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs, label) {
  const start = Date.now();
  for (;;) {
    const value = await predicate();
    if (value) {
      return Date.now() - start;
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error(`timeout after ${timeoutMs}ms waiting for ${label}`);
    }
    await sleep(25);
  }
}

async function vimKeys(keys) {
  await vscode.commands.executeCommand('vim.remap', { after: keys });
}

async function run() {
  const extension = vscode.extensions.getExtension('ShiningRay.kbhint');
  assert.ok(extension, 'kbhint extension is not installed in the dev host');
  await extension.activate();
  assert.ok(extension.isActive, 'kbhint did not activate');

  const api = extension.exports;
  assert.ok(api && typeof api.getState === 'function', 'kbhint does not export its test API');
  assert.ok(typeof api.getDiagnostics === 'function', 'kbhint does not export diagnostics');

  // Commands from the manifest.
  const commands = await vscode.commands.getCommands(true);
  for (const id of [
    'kbhint.showKeyboard',
    'kbhint.importKeybindings',
    'kbhint.importVimSettings',
    'kbhint.diagnoseNativeHelper',
    'kbhint.openAccessibilitySettings',
    'kbhint.toggleListening',
    'kbhint.cycleManualMode',
  ]) {
    assert.ok(commands.includes(id), `missing command ${id}`);
  }

  // An editor is required by VSCodeVim's exported mode API.
  const document = await vscode.workspace.openTextDocument({
    language: 'plaintext',
    content: 'hello world\nsecond line\nthird line',
  });
  const editor = await vscode.window.showTextDocument(document);
  assert.ok(editor, 'no active editor');

  const vim = vscode.extensions.getExtension('vscodevim.vim');
  assert.ok(vim, 'VSCodeVim is not installed in the test extensions dir');
  await vim.activate();
  assert.ok(vim.isActive, 'VSCodeVim did not activate');

  // Let the 100ms mode poll attach to the new editor.
  await waitFor(
    () => api.getDiagnostics().modeProviderStatus === 'active',
    MODE_TIMEOUT_MS,
    'VSCodeVim mode provider to become active',
  );

  const diagnostics = api.getDiagnostics();
  console.log('kbhint e2e: provider', JSON.stringify(diagnostics));
  assert.strictEqual(diagnostics.mode, 'Normal', 'expected Normal mode after activation');
  assert.strictEqual(
    api.getView().caps.h && api.getView().caps.h.source,
    'builtin',
    'hint metadata (source) should reach the view',
  );

  // Normal -> Insert via a real VSCodeVim key event.
  const insertLatency = await waitForMode(api, ['i'], 'Insert');
  console.log(`kbhint e2e: Normal -> Insert in ${insertLatency}ms`);
  assert.ok(insertLatency < 1000, `mode update took ${insertLatency}ms`);

  // Insert -> Normal, then Normal -> Visual.
  const normalLatency = await waitForMode(api, ['<Esc>'], 'Normal');
  console.log(`kbhint e2e: Insert -> Normal in ${normalLatency}ms`);
  const visualLatency = await waitForMode(api, ['v'], 'Visual');
  console.log(`kbhint e2e: Normal -> Visual in ${visualLatency}ms`);
  await vimKeys(['<Esc>']);
  await waitFor(() => api.getState().mode === 'Normal', MODE_TIMEOUT_MS, 'return to Normal');

  // Switch to Colemak: Vim letters must light up the keys that produce them.
  await vscode.workspace
    .getConfiguration('kbhint')
    .update('layout', 'colemak', vscode.ConfigurationTarget.Global);
  await waitFor(() => api.getDiagnostics().layout === 'colemak', MODE_TIMEOUT_MS, 'Colemak layout');
  await sleep(300);
  let caps = api.getView().caps;
  console.log(
    'kbhint e2e: colemak caps',
    JSON.stringify({ h: caps.h && caps.h.label, j: caps.y && caps.y.label, k: caps.n && caps.n.label, l: caps.u && caps.u.label }),
  );
  assert.strictEqual(caps.h && caps.h.label, '左移', 'h should sit on physical H');
  assert.strictEqual(caps.y && caps.y.label, '下移', 'j should sit on physical Y (Colemak j)');
  assert.strictEqual(caps.n && caps.n.label, '上移', 'k should sit on physical N (Colemak k)');
  assert.strictEqual(caps.u && caps.u.label, '右移', 'l should sit on physical U (Colemak l)');

  await vscode.workspace
    .getConfiguration('kbhint')
    .update('layout', 'ansi60', vscode.ConfigurationTarget.Global);
  await waitFor(() => api.getDiagnostics().layout === 'ansi60', MODE_TIMEOUT_MS, 'ANSI layout');
  await sleep(300);
  caps = api.getView().caps;
  assert.strictEqual(caps.k && caps.k.label, '上移', 'ANSI k should sit on physical K');

  // Click-to-execute path (same code as a webview key click): dd must really
  // delete a line through VSCodeVim, and local prefix state must follow.
  const beforeLines = document.lineCount;
  await vimKeys(['<Esc>']);
  await waitFor(() => api.getState().mode === 'Normal', MODE_TIMEOUT_MS, 'Normal before click test');
  await api.pressKey('h');
  assert.strictEqual(api.getView().caps.h.state, 'active', 'pressed cap should flash');
  await sleep(250);
  assert.notStrictEqual(api.getView().caps.h.state, 'active', 'pressed cap should clear');
  console.log('kbhint e2e: pressed cap flash');

  await api.pressKey('d');
  await waitFor(() => api.getState().prefix.length === 1, MODE_TIMEOUT_MS, 'clicked d prefix');
  await api.pressKey('d');
  await waitFor(() => api.getState().prefix.length === 0, MODE_TIMEOUT_MS, 'clicked dd completed');
  await waitFor(() => document.lineCount === beforeLines - 1, MODE_TIMEOUT_MS, 'dd deleted a line');
  console.log('kbhint e2e: click dd deleted a line');

  // Clicking a modifier cap toggles the manual modifier layer.
  await api.pressKey('control');
  await waitFor(() => api.getState().modifiers.includes('Ctrl'), MODE_TIMEOUT_MS, 'manual Ctrl');
  await api.pressKey('control');
  await waitFor(() => !api.getState().modifiers.includes('Ctrl'), MODE_TIMEOUT_MS, 'manual Ctrl off');
  console.log('kbhint e2e: modifier cap toggles');

  // Clicking a command hint runs the command.
  const kbhintConfig = vscode.workspace.getConfiguration('kbhint');
  await kbhintConfig.update(
    'mappings',
    [{ keys: 'x', label: 'e2e', command: 'kbhint.cycleManualMode' }],
    vscode.ConfigurationTarget.Global,
  );
  await waitFor(() => api.getView().caps.x !== undefined, MODE_TIMEOUT_MS, 'command cap');
  await api.pressKey('x');
  await waitFor(() => api.getDiagnostics().manualMode === 'Normal', MODE_TIMEOUT_MS, 'command executed');
  for (let index = 0; index < 8; index += 1) {
    await vscode.commands.executeCommand('kbhint.cycleManualMode');
  }
  await kbhintConfig.update('mappings', [], vscode.ConfigurationTarget.Global);
  await waitFor(() => api.getDiagnostics().manualMode === null, MODE_TIMEOUT_MS, 'manual reset');
  console.log('kbhint e2e: command cap executed');

  // Prefix state is driven by the passive native listener, not by VSCodeVim,
  // so it is covered by the InputStateMachine tests. The optional native block
  // below exercises it with real OS keystrokes when the environment allows.
  if (process.env.KBHINT_E2E_NATIVE === '1') {
    await exerciseNativeKeys(api, editor);
  }

  if (process.env.KBHINT_E2E_HOLD_MS !== undefined) {
    const holdMs = Number(process.env.KBHINT_E2E_HOLD_MS);
    if (process.env.KBHINT_E2E_LAYOUT === 'colemak') {
      await vscode.workspace
        .getConfiguration('kbhint')
        .update('layout', 'colemak', vscode.ConfigurationTarget.Global);
      await waitFor(
        () => api.getDiagnostics().layout === 'colemak',
        MODE_TIMEOUT_MS,
        'Colemak layout for native input',
      );
    }
    await vscode.window.showTextDocument(editor, { preserveFocus: false });
    await sleep(500);
    console.log(
      'KBHINT_E2E_HOLD_READY',
      JSON.stringify({ helperStatus: api.getDiagnostics().helperStatus }),
    );
    const started = Date.now();
    let last = '';
    while (Date.now() - started < holdMs) {
      const state = api.getState();
      const snapshot = JSON.stringify({
        mode: state.mode,
        modifiers: state.modifiers,
        prefix: state.prefix.map((token) => token.key),
        pressed: state.pressedKey,
      });
      if (snapshot !== last) {
        console.log('KBHINT_E2E_STATE', snapshot);
        last = snapshot;
      }
      await sleep(50);
    }
    console.log('KBHINT_E2E_HOLD_DONE');
    await vscode.workspace
      .getConfiguration('kbhint')
      .update('layout', 'ansi60', vscode.ConfigurationTarget.Global);
    await waitFor(
      () => api.getDiagnostics().layout === 'ansi60',
      MODE_TIMEOUT_MS,
      'restore ANSI layout',
    );
  }

  // Panel resolution through the generated focus command.
  let panelFocusError;
  try {
    await vscode.commands.executeCommand('kbhint.keyboard.focus');
  } catch (error) {
    panelFocusError = error;
  }
  await sleep(500);
  const withPanel = api.getDiagnostics();
  console.log(
    `kbhint e2e: panel resolved=${withPanel.panelResolved} messages=${withPanel.webviewMessages}` +
      (panelFocusError ? ` focusError=${String(panelFocusError)}` : ''),
  );
  assert.ok(
    withPanel.panelResolved || panelFocusError === undefined,
    'panel focus command failed without opening the view',
  );
  if (withPanel.panelResolved) {
    assert.ok(withPanel.webviewMessages > 0, 'webview received no messages');
  }

  if (process.env.KBHINT_E2E_PANEL_HOLD_MS !== undefined) {
    const holdMs = Number(process.env.KBHINT_E2E_PANEL_HOLD_MS);
    await sleep(1000);
    console.log('KBHINT_E2E_PANEL_READY');
    await sleep(holdMs);
    console.log('KBHINT_E2E_PANEL_DONE');
  }

  // Manual fallback always works, with or without the native listener.
  const manualSequence = [
    ['Normal', 'Normal'],
    ['Insert', 'Insert'],
    ['Visual', 'Visual'],
    ['VisualLine', 'VisualLine'],
    ['VisualBlock', 'VisualBlock'],
    ['Replace', 'Replace'],
    ['Commandline', 'Commandline'],
    ['Disabled', 'Disabled'],
    [null, 'auto'],
  ];
  for (const [expected, label] of manualSequence) {
    await vscode.commands.executeCommand('kbhint.cycleManualMode');
    assert.strictEqual(api.getDiagnostics().manualMode, expected, `manual mode should be ${label}`);
  }
  assert.strictEqual(api.getState().mode, 'Normal', 'manual override should fall back to VSCodeVim');

  // VSCodeVim settings import is a no-op here (no vim.*ModeKeyBindings are set)
  // but must not throw and must remain a known source.
  await vscode.commands.executeCommand('kbhint.importVimSettings');
  await sleep(200);

  // Three-source VS Code keybinding import.
  await vscode.commands.executeCommand('kbhint.importKeybindings');
  await sleep(1500);
  const afterImport = api.getDiagnostics();
  console.log('kbhint e2e: hint counts', JSON.stringify(afterImport.hintCounts));
  assert.ok(
    (afterImport.hintCounts['vscode-extension'] ?? 0) > 0,
    'no extension-contributed keybindings were imported',
  );
  assert.ok(
    (afterImport.hintCounts['vscode-default'] ?? 0) > 0,
    'no default keybindings were imported',
  );

  console.log('kbhint e2e: helper status', afterImport.helperStatus, 'listening', afterImport.listeningRequested);
  assert.ok(
    ['ok', 'permission-required', 'unavailable', 'stopped'].includes(afterImport.helperStatus),
    `unexpected helper status ${afterImport.helperStatus}`,
  );
  assert.ok(extension.isActive, 'kbhint deactivated after the helper lifecycle');

  console.log('kbhint e2e suite passed');
}

async function exerciseNativeKeys(api, editor) {
  const { execFile } = require('child_process');
  const { promisify } = require('util');
  const runOsa = promisify(execFile);

  const press = async (keyCode, label) => {
    try {
      await runOsa(
        'osascript',
        ['-e', `tell application "System Events" to key code ${keyCode}`],
        { timeout: 3000 },
      );
      console.log(`kbhint e2e: sent native ${label}`);
    } catch (error) {
      console.log(
        `kbhint e2e: native ${label} failed (killed=${String(error.killed)} code=${String(error.code)} stderr=${String(error.stderr).trim().slice(0, 200)})`,
      );
      throw error;
    }
  };

  await vscode.window.showTextDocument(editor, { preserveFocus: false });
  await sleep(300);

  try {
    await press(2, 'd (key code 2)');
    const latency = await waitFor(
      () => api.getState().prefix.length === 1 && api.getState().prefix[0] === 'd',
      3000,
      'native d prefix',
    );
    console.log(`kbhint e2e: native d prefix in ${latency}ms`);

    await press(13, 'w (key code 13)');
    await waitFor(
      () => api.getState().prefix.length === 0,
      3000,
      'prefix cleared after w',
    );
    console.log('kbhint e2e: native d -> w completed');
  } finally {
    try {
      await press(53, 'Escape (key code 53)');
    } catch {
      // Best effort cleanup.
    }
  }
}

async function waitForMode(api, keys, mode) {
  const start = Date.now();
  await vimKeys(keys);
  for (;;) {
    if (api.getState().mode === mode) {
      return Date.now() - start;
    }
    if (Date.now() - start > MODE_TIMEOUT_MS) {
      const diagnostics = api.getDiagnostics();
      throw new Error(
        `timeout waiting for ${mode}, current ${api.getState().mode}, diagnostics ${JSON.stringify(diagnostics)}`,
      );
    }
    await sleep(25);
  }
}
module.exports = { run };
