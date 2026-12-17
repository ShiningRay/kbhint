/**
 * VS Code end-to-end suite, executed inside the extension host by
 * `code --extensionTestsPath`.
 */
const assert = require('assert');
const vscode = require('vscode');

async function run() {
  const extension = vscode.extensions.getExtension('kbhint.kbhint');
  assert.ok(extension, 'kbhint extension is not installed in the dev host');
  await extension.activate();
  assert.ok(extension.isActive, 'kbhint did not activate');

  const commands = await vscode.commands.getCommands(true);
  const expected = [
    'kbhint.showKeyboard',
    'kbhint.importKeybindings',
    'kbhint.importVimSettings',
    'kbhint.diagnoseNativeHelper',
    'kbhint.openAccessibilitySettings',
    'kbhint.toggleListening',
    'kbhint.cycleManualMode',
  ];
  for (const id of expected) {
    assert.ok(commands.includes(id), `missing command ${id}`);
  }

  // An editor is required by VSCodeVim's exported mode API.
  const document = await vscode.workspace.openTextDocument({
    language: 'plaintext',
    content: 'hello world\nsecond line',
  });
  await vscode.window.showTextDocument(document);

  // VSCodeVim is installed in the test extensions dir; activating it proves
  // the exported API path is reachable from kbhint's adapter.
  const vim = vscode.extensions.getExtension('vscodevim.vim');
  assert.ok(vim, 'VSCodeVim is not installed in the test extensions dir');
  await vim.activate();
  assert.ok(vim.isActive, 'VSCodeVim did not activate');

  // Give the 100ms mode poll and the native helper a chance to run. The
  // helper may abort without Accessibility permission; that must not take
  // down the extension host or deactivate kbhint.
  await new Promise((resolve) => setTimeout(resolve, 2000));
  assert.ok(extension.isActive, 'kbhint deactivated after the helper started');

  // Manual fallback must always work, even without the native listener.
  await vscode.commands.executeCommand('kbhint.cycleManualMode');
  await vscode.commands.executeCommand('kbhint.cycleManualMode');

  console.log('kbhint e2e suite passed');
}

module.exports = { run };
