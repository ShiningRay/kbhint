/**
 * Extension-side webview view provider for the kbhint keyboard panel.
 */
import { randomBytes } from 'crypto';
import * as vscode from 'vscode';
import { InputStateMachine } from '../core/inputStateMachine';
import {
  HostToWebviewMessage,
  KeyboardLayout,
  KeyboardView,
  WebviewToHostMessage,
} from '../core/types';

export class KeyboardPanel implements vscode.WebviewViewProvider, vscode.Disposable {
  public static readonly viewType = 'kbhint.keyboard';

  private webviewView: vscode.WebviewView | undefined;
  private latestView: KeyboardView;
  private showOnlyMapped: boolean;
  private pendingNotice: { level: 'info' | 'warn'; text: string } | undefined;
  private disposables: vscode.Disposable[] = [];
  private postedCount = 0;
  private resolved = false;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly stateMachine: InputStateMachine,
    private layout: KeyboardLayout,
    showOnlyMapped: boolean,
    private readonly onPressKey: (key: string) => void = () => undefined,
  ) {
    this.latestView = stateMachine.getView();
    this.showOnlyMapped = showOnlyMapped;
  }

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.webviewView = webviewView;
    this.resolved = true;
    const webview = webviewView.webview;
    webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };
    webview.html = this.html(webview);

    this.disposables.push(
      webview.onDidReceiveMessage((message: WebviewToHostMessage) => this.handleMessage(message)),
    );
    this.disposables.push(
      webviewView.onDidDispose(() => {
        this.webviewView = undefined;
        this.resolved = false;
      }),
    );
  }

  isResolved(): boolean {
    return this.resolved;
  }

  getPostedCount(): number {
    return this.postedCount;
  }

  update(view: KeyboardView): void {
    this.latestView = view;
    this.post({ type: 'view', view });
  }

  setShowOnlyMapped(value: boolean): void {
    this.showOnlyMapped = value;
    this.post({ type: 'options', showOnlyMapped: value });
  }

  setLayout(layout: KeyboardLayout): void {
    this.layout = layout;
    this.post({ type: 'layout', layout });
    this.post({ type: 'view', view: this.latestView });
  }

  showNotice(level: 'info' | 'warn', text: string): void {
    this.pendingNotice = { level, text };
    this.post({ type: 'notice', level, text });
  }

  private handleMessage(message: WebviewToHostMessage): void {
    switch (message.type) {
      case 'ready':
        this.post({ type: 'layout', layout: this.layout });
        this.post({ type: 'options', showOnlyMapped: this.showOnlyMapped });
        this.post({ type: 'view', view: this.latestView });
        if (this.pendingNotice !== undefined) {
          this.post({ type: 'notice', ...this.pendingNotice });
        }
        break;
      case 'toggleManualModifier':
        this.stateMachine.toggleManualModifier(message.modifier);
        break;
      case 'setManualMode':
        this.stateMachine.setManualMode(message.mode);
        break;
      case 'clearPrefix':
        this.stateMachine.clearPrefix();
        break;
      case 'pressKey':
        this.onPressKey(message.key);
        break;
      default:
        break;
    }
  }

  private post(message: HostToWebviewMessage): void {
    this.postedCount += 1;
    void this.webviewView?.webview.postMessage(message);
  }

  private html(webview: vscode.Webview): string {
    const nonce = randomBytes(16).toString('base64');
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'dist', 'webview.js'),
    );
    const styleUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', 'keyboard.css'),
    );

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
  <link rel="stylesheet" href="${styleUri.toString()}">
  <title>kbhint</title>
</head>
<body>
  <div class="toolbar">
    <span id="mode-badge" class="mode-badge">NORMAL</span>
    <span id="prefix-label" class="prefix-label"></span>
    <span class="spacer"></span>
    <span id="helper-status" class="helper-status" data-status="stopped">listener off</span>
    <div id="manual-modifiers" class="manual-modifiers" role="group" aria-label="Manual modifiers">
      <button type="button" data-mod="Ctrl">Ctrl</button>
      <button type="button" data-mod="Alt">Alt</button>
      <button type="button" data-mod="Shift">Shift</button>
      <button type="button" data-mod="Meta">⌘</button>
    </div>
    <button id="clear-prefix" type="button" class="icon-button" title="Clear pending prefix">×</button>
    <select id="mode-select" title="Manual Vim mode override">
      <option value="">AUTO</option>
    </select>
  </div>
  <main id="keyboard" class="keyboard" aria-label="Keyboard hints"></main>
  <div id="key-tooltip" class="key-tooltip" role="tooltip" hidden></div>
  <div id="notice" class="notice" hidden></div>
  <script nonce="${nonce}" src="${scriptUri.toString()}"></script>
</body>
</html>`;
  }

  dispose(): void {
    for (const disposable of this.disposables) {
      disposable.dispose();
    }
    this.disposables = [];
  }
}
