/**
 * End-to-end suite for the "no VSCodeVim" scenario: the keyboard must default
 * to VIM OFF, import extension keybindings and honor kbhint.defaultModifiers.
 */
const assert = require('assert');
const vscode = require('vscode');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs, label) {
  const start = Date.now();
  for (;;) {
    if (await predicate()) {
      return Date.now() - start;
    }
    if (Date.now() - start > timeoutMs) {
      throw new Error(`timeout after ${timeoutMs}ms waiting for ${label}`);
    }
    await sleep(50);
  }
}

async function run() {
  const extension = vscode.extensions.getExtension('ShiningRay.kbhint');
  assert.ok(extension, 'kbhint extension is not installed in the dev host');
  await extension.activate();
  const api = extension.exports;
  assert.ok(api && typeof api.getDiagnostics === 'function', 'kbhint did not export its API');

  assert.strictEqual(
    vscode.extensions.getExtension('vscodevim.vim'),
    undefined,
    'VSCodeVim must not be installed for this suite',
  );

  await waitFor(() => api.getDiagnostics().mode === 'Disabled', 3000, 'VIM OFF default');
  const diagnostics = api.getDiagnostics();
  console.log('kbhint no-vim: diagnostics', JSON.stringify(diagnostics));
  assert.ok(
    (diagnostics.hintCounts['vscode-extension'] ?? 0) > 0,
    'extension-contributed keybindings should be imported automatically',
  );

  const document = await vscode.workspace.openTextDocument({
    language: 'plaintext',
    content: 'hello',
  });
  await vscode.window.showTextDocument(document);
  await sleep(300);

  const config = vscode.workspace.getConfiguration('kbhint');
  await config.update('defaultModifiers', ['Ctrl'], vscode.ConfigurationTarget.Global);
  await waitFor(() => api.getState().modifiers.includes('Ctrl'), 3000, 'pinned Ctrl');
  const ctrlCaps = Object.values(api.getView().caps).filter(
    (cap) => cap.token && cap.token.modifiers.includes('Ctrl'),
  );
  console.log('kbhint no-vim: pinned Ctrl caps', ctrlCaps.length);
  assert.ok(ctrlCaps.length > 0, 'pinned Ctrl should expose Ctrl key caps');

  await config.update('defaultModifiers', [], vscode.ConfigurationTarget.Global);
  await waitFor(() => !api.getState().modifiers.includes('Ctrl'), 3000, 'pinned Ctrl cleared');

  // Manual mode selection still works without VSCodeVim.
  await vscode.commands.executeCommand('kbhint.cycleManualMode');
  await waitFor(() => api.getDiagnostics().manualMode === 'Normal', 3000, 'manual Normal');
  await vscode.commands.executeCommand('kbhint.cycleManualMode');
  await waitFor(() => api.getDiagnostics().manualMode === 'Insert', 3000, 'manual Insert');

  console.log('kbhint no-vim e2e suite passed');
}

module.exports = { run };
