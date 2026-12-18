# kbhint 实施计划

## 1. 计划状态

- 日期：2026-12-18
- 状态：Draft，待评审
- 首个目标平台：VS Code + VSCodeVim
- 首发系统：macOS，验证通过后适配 Windows / Linux
- 首个版本形态：只读键盘提示，不拦截、不模拟、不记录按键内容

## 2. 产品目标

kbhint 是一个模式感知的快捷键键盘：

1. 常驻显示键盘，每个有映射的键显示功能图标和短标签。
2. 自动识别 VSCodeVim 的 Normal、Insert、Visual 等模式，模式切换时更新键帽内容。
3. 按住 Ctrl / Alt / Shift 时实时切换到对应修饰键层；多个修饰键组合时取交集。
4. 识别 Vim 前缀和和弦，例如 `d`、`g`、`Ctrl+w`，并高亮下一步可用键。
5. 后续支持导入和编辑自定义映射。

## 3. 非目标

- 不支持 Neovim / vscode-neovim，后续单独适配。
- ~~首版不提供点击键帽执行命令的能力。~~（0.3.0 起已支持，见 §13.5。）
- 不尝试完整枚举 VSCodeVim 的所有内置 Vim 动作。
- 不注册全局快捷键，不拦截键盘事件，不向系统注入按键。
- 不记录、不持久化、不上传用户按下的键。

## 4. 核心用户场景

### 4.1 Normal 模式

- 键盘显示 `h/j/k/l` 移动、`d` 删除、`y` 复制、`p` 粘贴、`u` 撤销等常用动作。
- 按住 `Ctrl` 后，键盘切换到 Ctrl 层，显示 `<C-w>` 等窗口/分屏操作。
- 按下 `d` 后进入 operator-pending 提示状态，高亮 `dw`、`dd`、`d$` 等后续键。

### 4.2 Insert 模式

- 由 Normal 模式按下 `i` 后，键盘图标切换到 Insert 模式。
- 显示 `Esc` 返回 Normal、`Ctrl+w` 删除前一个词等操作。
- 释放所有修饰键后恢复 Insert 基础层。

### 4.3 Visual 模式

- 由 Normal 模式按下 `v` 后，键盘切换到 Visual 模式。
- 显示 `y` 复制选区、`d` 删除选区、`>` / `<` 缩进、`u` 大小写转换等操作。

### 4.4 修饰键组合

- 按住 `Ctrl`：显示 Ctrl 层。
- 按住 `Ctrl+Shift`：显示同时满足 Ctrl 和 Shift 的映射。
- 松开 Shift：回到 Ctrl 层。
- 松开 Ctrl：回到当前 Vim 模式基础层。
- 窗口失焦时清空所有按下状态，避免键帽卡在激活态。

## 5. 状态模型

核心状态如下：

```ts
type VimMode =
  | 'Normal'
  | 'Insert'
  | 'Visual'
  | 'VisualLine'
  | 'VisualBlock'
  | 'Replace'
  | 'Commandline'
  | 'Disabled';

type Modifier = 'Ctrl' | 'Alt' | 'Shift' | 'Meta';

interface KeyToken {
  code: string;
  /** Canonical key identifier, never raw input text. */
  key: string;
  modifiers: Modifier[];
}

interface KeyboardState {
  mode: VimMode;
  modifiers: Modifier[];
  prefix: KeyToken[];
  pressedKey?: string;
  helperStatus: 'ok' | 'permission-required' | 'unavailable' | 'stopped';
}
```

状态转换规则：

- Vim 模式变化：重新计算映射，清空前缀；保留物理上仍按住的修饰键。
- 修饰键按下：加入修饰键集合，重新计算映射。
- 修饰键释放：从集合移除，重新计算映射。
- 非修饰键按下：若构成已知前缀则进入前缀态；若构成完整映射则短暂高亮。
- 非修饰键释放：清除当前按下键高亮。
- 前缀超时：默认 1000ms，可配置。
- 窗口失焦：清空修饰键、前缀和按下键。

## 6. 总体架构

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
  -> Vim mapping importer
  -> MappingRegistry
```

关键原则：

- 原生监听放在独立辅助进程，避免原生模块异常直接影响 VS Code 主进程。
- 辅助进程只发送规范化键码和修饰键状态，不发送按键文本。
- VSCodeVim 模式读取封装在独立 adapter 中，降低其非稳定导出 API 的影响。
- 辅助进程不可用时，扩展仍可使用手动修饰键按钮和手动模式切换。

## 7. 模块划分

```text
docs/
  plan.md
package.json
tsconfig.json
esbuild.js
src/
  extension.ts
  core/
    types.ts
    inputStateMachine.ts
    prefixMatcher.ts
    mappingRegistry.ts
    modeProvider.ts
    keyCanonicalizer.ts
  native/
    helperClient.ts
    helper/
      main.ts
      eventNormalizer.ts
  webview/
    keyboardView.ts
    keyboardRenderer.ts
    keyboardLayout.ts
  config/
    settings.ts
media/
  keyboard.css
data/
  layouts/
    ansi60.json
  vim/
    normal.json
    insert.json
    visual.json
test/
  unit/
  integration/
  e2e/
```

## 8. 数据模型

### 8.1 映射条目

```ts
interface KeyHint {
  id: string;
  modes: VimMode[];
  sequence: KeyToken[];
  label: string;
  icon: string;
  description?: string;
  source: 'builtin' | 'vim-config' | 'user';
  command?: string;
  vimAfter?: string[];
}
```

示例：

```json
{
  "id": "vim.normal.delete-line",
  "modes": ["Normal"],
  "sequence": [{ "key": "d" }, { "key": "d" }],
  "label": "删除行",
  "icon": "trash",
  "description": "Delete line",
  "source": "builtin"
}
```

### 8.2 映射优先级

1. 用户自定义映射。
2. VSCodeVim 设置中的映射。
3. kbhint 内置策展映射。

同一模式、同一序列冲突时，高优先级覆盖低优先级。首版不显示冲突提示，后续加入。

## 9. VSCodeVim 模式适配

### 9.1 首选读取路径

VSCodeVim 源码在模块级导出 `getAndUpdateModeHandler()`：

- `extension.ts` 导出该函数。
- `extensionBase.ts` 返回活动编辑器对应的 `ModeHandler`。
- `ModeHandler.vimState.currentMode` 可读取当前模式。

实现方式：

1. 检测 `vscodevim.vim` 是否安装。
2. 必要时调用其 `activate()`。
3. 优先读取 `extension.exports.getAndUpdateModeHandler`。
4. 实测 VSCodeVim 1.33.1 + VS Code 1.151：`activate()` 返回 `undefined`，`extension.exports` 为空，但模块级导出存在。因此增加兜底：通过 `createRequire` 加载该扩展的 `main` 模块；VS Code 用 Node 模块加载器加载 CJS 扩展，同一路径返回已激活实例，闭包中的 extension context 仍有效。兜底失败才降级为手动模式。
5. 在活动编辑器变化时调用一次 `getAndUpdateModeHandler()` 并缓存返回对象。
6. 每 100ms 读取缓存的 `vimState.currentMode`。
7. 将 VSCodeVim 的数值枚举映射为 kbhint 的 `VimMode`。

### 9.2 兜底路径

- VSCodeVim 未安装、未激活或导出 API 变化时，显示手动模式选择器。
- 不通过光标形状判断模式。
- 不依赖 `vim.mode` 上下文键读取当前值；VS Code 没有公开的任意上下文键读取和变更事件 API。

### 9.3 模式适配隔离

所有 VSCodeVim 相关访问集中在 `modeProvider.ts`。后续其 API 变化时只需修改 adapter，不影响键盘 UI 和状态机。

## 10. 全局修饰键监听

### 10.1 为什么需要原生辅助进程

VS Code 扩展 API 不提供全局 `keydown` / `keyup` 监听：

- Webview 只能在自己获得焦点时监听 DOM 键盘事件。
- 编辑器聚焦时，Webview 收不到按键。
- keybinding 只能绑定完整组合，不能单独绑定 Ctrl / Alt / Shift 的按下和释放。

因此，要实现“编辑器保持焦点，按住修饰键即更新键盘”，需要系统级被动监听。

### 10.2 技术选型

首个 spike 使用 `uiohook-napi`：

- N-API 绑定，支持 Windows、macOS、Linux。
- 提供 `keydown` / `keyup` 和 `ctrlKey`、`altKey`、`shiftKey`、`metaKey` 状态。
- 支持预构建产物，适合先验证跨平台可行性。

辅助进程职责：

- 调用 `uIOhook.start()` 被动监听。
- 将事件规范化为 `{ type, code, modifiers, time }`；规范键名由物理键码派生，不传递输入法文本。
- 通过 stdout JSONL 发送给扩展宿主。
- 不调用 `keyTap`、`keyToggle` 等输入模拟 API。
- 不记录按键文本，不写日志文件。

### 10.3 权限与平台

- macOS：需要 Accessibility 权限；未授权时可能静默无事件，必须提供状态检测和引导。
- Windows：通常无额外系统权限，但安全软件可能提示。
- Linux：X11 需要对应桌面权限；Wayland / evdev 路径可能需要 `input` 组或 udev 规则，作为独立风险处理。

### 10.4 生命周期与容错

- 扩展激活时启动辅助进程。
- 扩展停用时关闭监听并退出辅助进程。
- 辅助进程崩溃时指数退避重启，最多重试 3 次。
- 重启期间显示降级状态，不影响 VS Code 正常输入。
- 权限不足时显示手动模式，允许用户继续使用基础键盘。

## 11. 按键规范化

统一使用物理键码和修饰键状态，不依赖输入法文本：

- 左右 Ctrl / Alt / Shift 归一化为同一修饰键。
- macOS 的 Option 映射为 Alt。
- Cmd 映射为 Meta，首版可展示但不纳入 Vim 核心映射。
- Shift 同时考虑显式修饰和 Vim 大小写语义，避免重复计数。
- Alt 在 macOS 上可能产生特殊字符，因此以物理键码为准。
- 输入法组合状态不进入前缀匹配。

规范化示例：

| 输入 | 规范形式 |
| --- | --- |
| 按住 Ctrl 再按 w | `<C-w>` |
| 按住 Alt 再按 x | `<A-x>` |
| 按住 Ctrl+Shift 再按 p | `<C-S-p>` |
| 连按 d d | `d` → `dd` |

## 12. 前缀与和弦匹配

### 12.1 匹配算法

将所有映射构建为前缀树：

- 当前输入是完整映射：短暂高亮该键。
- 当前输入是某条映射的前缀：进入前缀态，显示下一跳候选。
- 当前输入既不是完整映射也不是前缀：忽略并保留原状态，直到超时。

### 12.2 首版支持的前缀

- `d`：operator-pending。
- `c`：change。
- `y`：yank。
- `g`：goto 类前缀。
- `z`：折叠/视图类前缀。
- `Ctrl+w`：窗口/分屏前缀。

### 12.3 特殊配置

- `<leader>` 从 `vim.leader` 读取；未配置时按 Vim 默认反斜杠处理。
- 前缀超时时间默认 1000ms，可通过设置调整。
- 不完整映射不自动推断命令，只展示已知候选。

## 13. 键盘 UI

### 13.1 容器

- 首版放在底部 Panel，可调整高度。
- 后续支持拖到右侧 Secondary Sidebar。
- 物理形态默认 ANSI 60%，后续增加 65%、80% 和 ISO。
- 字符布局支持 US/QWERTY 与 Colemak（`kbhint.layout`）：物理键码按所选布局换算为 Vim 键位，键帽图例同步切换；后续可扩展 Dvorak 等。

### 13.2 键帽状态

- `idle`：无映射。
- `mapped`：当前模式有映射。
- `active`：物理按下。
- `modifier`：修饰键层激活。
- `prefix`：已输入前缀。
- `next`：下一步候选。

### 13.3 展示规则

- 有映射键显示图标和短标签，无映射键变暗。
- 支持“仅显示有映射键”。
- 悬停（或聚焦）显示详细帮助：完整说明、原始序列、适用模式、来源与置信度、命令、点击动作。
- 模式徽章显示 Normal / Insert / Visual 等状态。
- 辅助进程不可用时显示权限或降级提示。
- 提供手动修饰键按钮作为兜底。

### 13.4 无 VSCodeVim 的降级（0.3.0）

- 未检测到 VSCodeVim 时默认进入 `Disabled`（VIM OFF），避免把 Vim 内置提示当作 VS Code 行为。
- 自动导入已安装扩展贡献的 `contributes.keybindings`；用户/默认 keybindings 由命令导入。
- `kbhint.defaultModifiers` 配置默认视为按住的修饰键，常显对应层（如 `["Ctrl"]` 或 `["Ctrl","Shift"]`）。
- 模式下拉框仍可手动切回任意 Vim 模式。

### 13.5 点击执行（0.3.0）

- 点击有映射的键帽即执行该键当前层对应的动作，键盘同时给出按压反馈。
- Vim 类提示通过 VSCodeVim 的 `vim.remap` 重放按键，并在本地状态机中同步按键，使前缀/下一跳立即更新。
- 命令类提示（VS Code keybindings、VSCodeVim `commands`）直接执行对应命令。
- 前缀键点击只展开候选，不直接执行完整命令；继续点击下一跳键完成组合。
- Ctrl / Alt / Shift / ⌘ 帽点击等价于手动修饰键按钮，切换修饰层。
- 未安装 VSCodeVim 时，Vim 类提示不可执行并提示；命令类提示不受影响。

## 14. 映射来源

### 14.1 内置映射

首版策展常用 Vim 映射，优先覆盖：

- Normal：移动、删除、复制、粘贴、撤销、查找、窗口操作。
- Insert：返回 Normal、删除词、基础导航。
- Visual：复制、删除、缩进、大小写转换。

不追求完整覆盖，优先保证常见操作准确。

### 14.2 VSCodeVim 设置导入

读取以下配置：

- `vim.normalModeKeyBindings`
- `vim.normalModeKeyBindingsNonRecursive`
- `vim.insertModeKeyBindings`
- `vim.insertModeKeyBindingsNonRecursive`
- `vim.visualModeKeyBindings`
- `vim.visualModeKeyBindingsNonRecursive`
- `vim.operatorPendingModeKeyBindings`
- `vim.operatorPendingModeKeyBindingsNonRecursive`

导入规则：

- `before` 作为序列。
- `commands` 保留命令 ID。
- `after` 保留 Vim 按键序列。
- 缺少 label / icon 时使用原始序列作为标签，后续由用户补充。

### 14.3 VS Code 当前按键配置读取

结论：可以重建“高覆盖率”的键盘布局，但无法通过公开 API 保证与 VS Code 运行时完全一致。

VS Code 公开扩展 API 只提供 `commands.getCommands()`，没有公开的 `getKeybindings()`。源码中的内部 `IKeybindingService` 虽有 `getKeybindings()`、`getDefaultKeybindings()` 和运行时解析能力，但未暴露给第三方扩展。

首版采用三源合并：

1. 用户 `keybindings.json`：引导用户选择文件，或通过命令打开后读取虚拟文档，按 JSONC 解析。
2. 已启用扩展贡献：遍历 `vscode.extensions.all`，读取 `extensionPath/package.json` 中的 `contributes.keybindings`，按当前平台选择 `key` / `mac` / `win` / `linux`。
3. 默认按键：调用命令面板中的“Preferences: Open Default Keyboard Shortcuts (JSON)”，读取虚拟文档并解析。

无法精确还原的部分：

- `when` 条件的运行时求值，尤其其他扩展提供的上下文键。
- 扩展 keybinding 的权重、覆盖顺序和最终 resolver 结果。
- 动态注册的 keybinding、语言/远程/Profile 差异。
- 默认 JSON 文档本身并非所有条件的穷尽列表。

因此 UI 必须显示映射来源和置信度；无法确认的条目标记为“近似”，不能宣称为运行时完全精确。

VSCodeVim 的 `vim.*ModeKeyBindings` 属于另一套配置，不与 VS Code keybinding 合并；Vim 内置动作也不全部以 keybinding 形式可枚举，所以策展映射仍然必要。

### 14.4 用户自定义

首版先支持 `kbhint.mappings` JSON 配置，后续再做可视化编辑器。

## 15. 里程碑

### M0：技术 spike

- [x] 验证 VSCodeVim `getAndUpdateModeHandler()` 能读取当前模式。
- [ ] 验证 `uiohook-napi` 在 macOS 能被动监听 Ctrl / Alt / Shift。（普通键已验证；合成修饰键事件未观测，需物理按键复核。）
- [x] 验证监听不影响 VS Code 正常输入。
- [x] 验证辅助进程可随扩展启动和退出。（启动真机验证；退出路径由客户端单测覆盖。）
- [x] 验证 Accessibility 拒绝授权时的降级路径。
- [x] 验证能读取 Default Keyboard Shortcuts JSON 虚拟文档。
- [x] 验证能遍历已启用扩展的 `contributes.keybindings`。

退出条件：在不丢键、不拦截输入的前提下，拿到稳定 keydown / keyup 和模式状态。

### M1：扩展骨架与静态键盘

- [x] 初始化 TypeScript 扩展工程。
- [x] 创建底部 Panel Webview。
- [x] 渲染 ANSI 60% 键盘。
- [x] 加载 Normal 内置映射。
- [x] 实现键帽图标、标签、悬停说明。

### M2：模式感知

- [x] 实现 VSCodeVim ModeProvider。
- [x] 支持 Normal / Insert / Visual 模式自动切换。
- [x] 增加 Insert、Visual 内置映射。
- [x] 增加手动模式兜底。

### M3：Ctrl / Alt / Shift 实时层

- [x] 接入原生辅助进程。
- [x] 实现修饰键状态机。
- [x] 支持 Ctrl、Alt、Shift 单层和组合交集。
- [x] 实现失焦清空和辅助进程重启。
- [x] 实现权限提示与手动修饰键按钮。

### M4：前缀与和弦

- [x] 实现映射前缀树。
- [x] 支持 `d`、`c`、`y`、`g`、`z`、`Ctrl+w` 前缀态。
- [x] 实现前缀超时重置。
- [x] 实现下一跳键高亮。

### M5：自定义映射

- [x] 实现 VSCodeVim 设置导入。
- [x] 实现 VS Code 用户/扩展/默认 keybinding 三源导入。
- [x] 为映射增加来源与置信度标记。
- [x] 实现 `kbhint.mappings` 配置。
- [x] 实现映射覆盖优先级。
- [x] 提供配置校验和错误提示。

### M6：加固与发布准备

- [x] 完善权限引导和降级 UX。
- [ ] 增加 Windows / Linux 适配。
- [x] 完善日志脱敏和隐私说明。
- [x] 增加 CI、打包和发布检查。

### M7：点击执行（0.3.0）

- [x] 键帽点击执行命令或 Vim 按键。
- [x] 点击前缀键展开候选并同步本地状态。
- [x] 点击修饰键帽切换手动修饰层。
- [x] 键盘可聚焦与 Enter / Space 触发。
- [x] 单元、集成与真机 e2e 验证（`dd` 实际删除行）。

验证证据与未验证项见 [docs/ACCEPTANCE.md](ACCEPTANCE.md)。真机端到端套件为
`test/e2e/suite/index.js`。

## 16. 测试策略

### 16.1 单元测试

- 修饰键集合的交集与释放。
- 按键规范化。
- 前缀树匹配。
- 模式切换。
- 映射优先级和冲突覆盖。
- 失焦和超时重置。

### 16.2 集成测试

- 模拟 VSCodeVim 导出 API。
- 模拟辅助进程 JSONL 事件。
- 验证 Webview 状态消息。
- 验证辅助进程崩溃后的降级和重启。

### 16.3 真机验收

- VS Code + VSCodeVim 实装。
- macOS 真实键盘监听。
- 确认打字、Vim 移动、删除、模式切换均不受影响。
- 确认 Ctrl / Alt / Shift 按住和释放及时更新键盘。
- 确认失焦后无卡键。

### 16.4 性能目标

- 修饰键状态到 UI 更新：本地 p95 小于 50ms。
- Vim 模式变化到 UI 更新：小于 150ms。
- 空闲时不持续渲染。
- 辅助进程内存与 CPU 占用保持稳定。

## 17. 风险与缓解

| 风险 | 影响 | 缓解 |
| --- | --- | --- |
| macOS Accessibility 权限 | 无事件或静默失败 | 明确权限检测、引导、手动降级 |
| Linux Wayland 权限 | 监听不可用 | 首发 macOS，Linux 单独验证 evdev/input 组方案 |
| 原生模块打包 | 安装后加载失败 | 独立辅助进程、预构建产物、CI 多平台验证 |
| VSCodeVim 导出 API 变化 | 模式读取失效 | adapter 隔离、手动模式兜底 |
| Vim 内置映射不完整 | 提示缺失 | 首版策展常用映射，明确标注覆盖率 |
| Shift / Alt 规范化复杂 | 错误匹配 | 以物理键码为准，建立规范化测试集 |
| 前缀误判 | 错误高亮 | 前缀树 + 超时 + 失焦重置 |
| 隐私顾虑 | 用户不敢启用 | 被动监听、无文本日志、无网络、源码可审计 |

## 18. 验收标准

首个可用版本满足以下条件：

- [x] 安装 VSCodeVim 和 kbhint 后，键盘面板正常打开。
- [x] Normal 模式显示常用 Vim 功能图标。
- [x] 按下 `i` 后切换到 Insert 模式，图标在 150ms 内更新。
- [x] 按下 `v` 后切换到 Visual 模式，图标更新。
- [ ] 按住 Ctrl 显示 Ctrl 层，按住 Ctrl+Shift 显示交集层。
- [x] 松开修饰键后恢复当前模式基础层。
- [x] 按下 `d` 后显示 operator-pending 下一跳候选。
- [x] 所有键盘输入原样进入 VS Code，无丢键、无拦截。
- [x] 窗口失焦后无键帽卡死。
- [x] Accessibility 权限被拒绝时显示降级提示和手动按钮。
- [x] 能导入用户 keybindings 与已启用扩展贡献，并显示来源/置信度。
- [x] 不将重建结果宣称为 VS Code 运行时完全精确。
- [x] 日志和持久化数据中不出现用户按键文本。

## 19. 后续扩展

- 支持 vscode-neovim / Neovim，以 which-key.nvim 为映射真源。
- 支持更多键盘布局。
- 可视化自定义映射编辑器。
- 映射冲突提示和覆盖率统计。
- 映射分享与同步。
