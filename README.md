# kbhint

模式感知的快捷键键盘，首个目标平台是 **VS Code + VSCodeVim**。

kbhint 在底部 Panel 常驻显示一把 ANSI 60% 键盘：每个有映射的键显示图标和短标签；Vim
模式（Normal / Insert / Visual…）切换时自动更新；按住 Ctrl / Alt / Shift 时实时切换修饰键层；
输入 `d`、`g`、`Ctrl+w` 等前缀后高亮下一跳可用键。

首版为**只读提示**：不拦截输入、不模拟按键、不记录按键内容、不联网、不持久化键位历史。

## 功能

- 常驻键盘面板，键帽状态区分 `mapped` / `active` / `modifier` / `prefix` / `next`；按下物理键时对应键帽高亮（松开后至少保留 120ms）。
- 自动读取 VSCodeVim 当前模式（通过其导出的 `getAndUpdateModeHandler()`），读取失败时提供手动模式选择。
- 原生辅助进程被动监听全局 Ctrl / Alt / Shift（uiohook-napi），通过 JSONL 只上报物理键码与修饰键状态。
- 前缀与和弦：`d`、`c`、`y`、`g`、`z`、`Ctrl+w` 等；默认 1000ms 超时重置。
- 内置 Normal / Insert / Visual 策展映射，覆盖常见移动、操作符、窗口、搜索、折叠等操作。
- 字符布局可选 ANSI/US 或 Colemak：Vim 键位按所选布局换算到物理键，键帽图例同步变化。
- 键帽可点击执行：Vim 提示通过 `vim.remap` 重放按键，命令类提示直接执行 VS Code 命令；点击前缀键进入下一跳候选，点击 Ctrl/Alt/Shift/⌘ 帽切换手动修饰层。
- 悬停（或键盘聚焦）键帽显示详细帮助：功能说明、完整按键序列、适用模式、映射来源与置信度、命令 ID、点击动作。
- 导入来源：
  - VSCodeVim 的 `vim.*ModeKeyBindings` 设置；
  - VS Code 用户 `keybindings.json`；
  - 已安装扩展的 `contributes.keybindings`；
  - VS Code 默认快捷键 JSON。
- 每条导入映射带来源与置信度（`exact` / `approximate` / `inferred`）。
- 合并优先级：`kbhint.mappings` 用户映射 > VSCodeVim 设置 > 内置策展 > VS Code 用户 keybindings > 扩展贡献 > 默认 keybindings。

## 要求

- VS Code `1.85.0` 或更新版本。
- 自动模式识别需要安装 [VSCodeVim](https://marketplace.visualstudio.com/items?itemName=vscodevim.vim)；未安装时仍可手动切换模式。
- 全局修饰键监听：
  - **macOS**：需要给 VS Code 授予「辅助功能（Accessibility）」权限；未授权时辅助进程会退出，kbhint 显示权限提示并保留手动修饰键按钮。
  - **Windows**：通常无需额外权限，安全软件可能提示。
  - **Linux**：X11 取决于桌面环境；Wayland 可能需要 `input` 组或 udev 规则，未做完整验证。

## 使用

1. 打开命令面板，运行 `kbhint: Show Keyboard`，或点击状态栏右侧的键盘徽标。
2. 装上 VSCodeVim 后，在编辑器里切换 Vim 模式，键盘面板会自动更新。
3. 按住 Ctrl / Alt / Shift 查看对应层；按 `d`、`g`、`Ctrl+w` 查看下一跳候选。
4. 辅助进程不可用时，用面板上的 Ctrl / Alt / Shift / ⌘ 按钮和模式下拉框继续使用。
5. 点击键帽即可执行：有命令的映射直接运行命令；Vim 映射重放对应按键；前缀键点击后展开候选。执行 Vim 按键需要安装 VSCodeVim。

## 设置

| 设置 | 默认值 | 说明 |
| --- | --- | --- |
| `kbhint.enabled` | `true` | 启用 kbhint（修改后需重载窗口） |
| `kbhint.layout` | `ansi60` | 键盘字符布局：`ansi60`（US/QWERTY）或 `colemak`；物理形态均为 ANSI 60% |
| `kbhint.showOnlyMapped` | `false` | 无映射键变暗 |
| `kbhint.prefixTimeout` | `1000` | 前缀超时（毫秒） |
| `kbhint.defaultModifiers` | `[]` | 默认视为按住的修饰键（`Ctrl`/`Alt`/`Shift`/`Meta`），无 VSCodeVim 时可用 |
| `kbhint.nativeListener` | `auto` | 全局监听：`auto` / `on` / `off` |
| `kbhint.maxHelperRestarts` | `3` | 辅助进程最大连续重启次数 |
| `kbhint.vimModePollInterval` | `100` | VSCodeVim 模式轮询间隔（毫秒） |
| `kbhint.import.vimSettings` | `true` | 导入 VSCodeVim 键位设置 |
| `kbhint.import.vscodeKeybindings` | `true` | 允许导入 VS Code keybindings |
| `kbhint.mappings` | `[]` | 用户自定义映射 |

### 没有 VSCodeVim 时

未安装 VSCodeVim 时，面板默认显示 `VIM OFF`，并自动导入已安装扩展贡献的 VS Code keybindings。可用模式下拉框手动切回 Vim 模式。

要让某个修饰键层常显，配置：

```json
{
  "kbhint.defaultModifiers": ["Ctrl"]
}
```

这样 Ctrl 层始终可见；再加 `"Shift"` 会显示 Ctrl+Shift 层。执行 `kbhint: Import VS Code Keybindings` 可导入用户与默认 keybindings。

### 键盘布局

`kbhint.layout` 支持 `ansi60`（US/QWERTY）与 `colemak`。物理形态仍为 ANSI 60%，只改变字母/符号的物理归属与键帽图例。例如 Colemak 下 Vim 的 `k` 落在外观标为 `K` 的物理 N 键，`j` 落在物理 Y 键。

```json
{
  "kbhint.layout": "colemak"
}
```

`kbhint.mappings` 示例：

```json
[
  {
    "modes": ["Normal"],
    "keys": ["<leader>", "f"],
    "label": "查找文件",
    "icon": "search",
    "description": "Quick open"
  }
]
```

`keys` 支持 Vim 记法（`<C-w>`、`<Esc>`、`<leader>`）或字符串数组；`modes` 省略时默认
`["Normal"]`。

## 隐私

- 不拦截、不吞掉、不重写任何按键；辅助进程只做被动监听。
- 辅助进程只发送 `{ type, code, modifiers, time }`，不发送输入法文本。
- 不写按键日志，不持久化按键历史，不发起网络请求。
- 输出面板只记录生命周期与错误信息，不记录按键内容。
- 读取 VS Code keybindings 仅用于本地显示。

## 已知限制

- VSCodeVim 的模式读取依赖其非稳定导出 API。实测 1.33.1 的 `activate()` 不返回 API，
  kbhint 通过模块级导出兜底读取；升级后若失效会自动降级为手动模式。
- VS Code 没有公开的运行时 keybinding 解析 API，导入结果是“高覆盖率近似”，`when` 条件不求值；UI 会标注来源与置信度，不应宣称为完全精确。
- Vim 内置动作无法完整枚举，内置映射是策展集合，不追求全覆盖。
- 点击键帽执行命令、vscode-neovim / Neovim、更多布局、可视化映射编辑器属于后续扩展。
- macOS 上 Ctrl / Alt / Shift 实时层依赖 Accessibility 权限与物理按键；自动化测试只覆盖普通键与状态机逻辑。
- 字符布局当前支持 US/QWERTY 与 Colemak；Dvorak、Colemak-DH 等尚未内置。
- 点击执行依赖活动编辑器：Vim 按键通过 VSCodeVim 的 `vim.remap` 重放；未安装 VSCodeVim 时只有命令类提示可执行。

## 开发

```bash
npm install
npm run build        # esbuild: extension + native helper + webview
npm run typecheck    # tsc --noEmit
npm test             # vitest: unit + integration
npm run package      # vsce package
```

在 VS Code 中按 F5 可启动 Extension Development Host（见 `.vscode/launch.json`）。

真机端到端测试（需要 GUI 桌面会话，会把 VSCodeVim 作为第二个开发扩展加载）：

```bash
unset ELECTRON_RUN_AS_NODE
"/Applications/Visual Studio Code.app/Contents/MacOS/Code" \
  --extensionDevelopmentPath="$PWD" \
  --extensionDevelopmentPath="$PWD/.vscode-ext/vscodevim.vim-1.33.1" \
  --extensionTestsPath="$PWD/test/e2e/suite/index.js" \
  --user-data-dir="$PWD/.vscode-dev" \
  --extensions-dir="$PWD/.vscode-ext" \
  --disable-gpu --skip-welcome --skip-release-notes "$PWD"
```

套件覆盖：命令注册、VSCodeVim 模式联动、面板打开、手动模式、三源 keybindings 导入。
设置 `KBHINT_E2E_HOLD_MS` 可让测试宿主保持窗口，便于人工按 Ctrl / Alt / Shift 复核。

目录结构与模块划分见仓库内 `docs/plan.md`；验收状态与真机步骤见 `docs/ACCEPTANCE.md`。

## 架构

```text
OS keyboard events
  -> native helper process (uiohook-napi, passive listen)
  -> JSONL over stdio
  -> InputStateMachine
  -> MappingRegistry + PrefixMatcher
  -> Webview keyboard renderer

VSCodeVim extension export
  -> ModeProvider
  -> InputStateMachine

VS Code settings
  -> Vim / keybinding importers
  -> MappingRegistry
```

核心逻辑（`src/core`）不依赖 `vscode` 或 Node API，可在扩展宿主、辅助进程与 webview 之间共享，并由纯单元测试覆盖。
