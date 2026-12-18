# kbhint 验收记录

## 环境

- 日期：2026-12-18
- 机器：macOS 26.6.2（25G83），Apple Silicon（arm64）
- VS Code：1.151.0（`/Applications/Visual Studio Code.app`）
- Node：24.7.0，npm：11.5.1
- VSCodeVim：1.33.1（装入项目内 `.vscode-ext`，通过第二个 `--extensionDevelopmentPath` 加载，不改用户全局扩展）

## 自动化验证（全部通过）

| 项 | 证据 |
| --- | --- |
| 类型检查 | `npm run typecheck` |
| 单元 + 集成测试 | `npm test`：17 个文件、93 个用例 |
| 构建 | `npm run build`：extension / native-helper / webview 三产物 |
| VSIX 打包 | `npx vsce package` 成功，62 文件、约 448 KB，含 uiohook-napi 预构建产物 |
| 布局与渲染 | jsdom 测试覆盖行/键数量、状态 class、图标、标签、tooltip、宽度、空格键 |
| 状态机与前缀 | 修饰键集合、Shift 折叠、前缀态、超时、失焦、手动兜底、模式切换清空前缀 |
| 辅助进程客户端 | 启动、JSONL 分片、事件转发、指数退避、放弃重启、权限阻塞、停止 |
| 三源导入 | 用户 JSONC、扩展贡献、默认文档、平台键、纯字符过滤、同序列后者覆盖、来源/置信度 |
| 性能 | 本地按键处理 p95 < 10ms（预算 50ms） |

## 真实 VS Code 扩展宿主（GUI）验证

命令（测试宿主由本机 VS Code 真实启动）：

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

结果（`kbhint e2e suite passed`）：

| 验收点 | 实测 |
| --- | --- |
| 扩展激活、7 个命令注册 | 通过 |
| VSCodeVim 激活与模式读取 | `modeProviderStatus=active`，来源 `module` |
| Normal → Insert | 26ms / 50ms / 67ms / 79ms（多次运行），预算 150ms |
| Insert → Normal | 78ms / 79ms / 103ms / 104ms |
| Normal → Visual | 78ms / 104ms / 105ms / 108ms |
| Panel 打开 | `kbhint.keyboard.focus` 后 `panelResolved=true`，webview 收到 8–11 条消息 |
| 手动模式循环 | AUTO → Normal → Insert → Visual → VisualLine → VisualBlock → Replace → Commandline → Disabled → AUTO 全部通过 |
| 三源 keybindings | 用户 0、扩展 119、默认 471 条；总解析映射 235 条/模式 |
| 布局切换 | `ansi60` → `colemak` → `ansi60` 实时切换，面板收到 layout 消息 |
| Colemak 键位 | `h/j/k/l` 分别落在物理 H/Y/N/U；`k` 在物理 N、`j` 在物理 Y |
| Colemak 原生事件 | 发送物理 G 键（Colemak `d`）产生前缀 `["d"]`，物理 W 完成后清除 |
| 点击执行（真机） | `pressKey` 路径：`d`→`d` 经 `vim.remap` 实际删除一行；修饰键帽切换 Ctrl；命令帽执行 `kbhint.cycleManualMode` |
| 无 VSCodeVim（真机） | `mode=Disabled`、自动导入扩展键位 88 条、`defaultModifiers=["Ctrl"]` 暴露 23 个 Ctrl 键帽、手动模式循环可用 |
| 辅助进程 | `helperStatus=ok`，`listeningRequested=true` |

### 真实 OS 按键（被动监听）

用宿主 shell 的 System Events 权限（VS Code 子进程无该权限）在测试宿主运行期间发送真实按键：

- 发送 `d`：kbhint 状态 `prefix=["d"], pressed="d"`。
- 发送 `w`：前缀清空，完成 `dw` 组合。
- 辅助进程全程 `helperStatus=ok`，同一按键仍被 VSCodeVim 正常处理，无吞键。

### VSCodeVim 模式读取的实际路径（计划 §9.1 修订）

VSCodeVim 1.33.1 的 `activate()` 返回 `undefined`，`extension.exports` 为空。探针验证：

- 模块级确实导出 `getAndUpdateModeHandler`。
- 通过 Node 模块加载同一 `main` 可取得已激活实例；`vimState.currentMode` 随 `i` 从 0 变为 1。
- 但「缓存 handler 后只读 `currentMode`」在扩展宿主里会拿到文档打开瞬间的另一个 handler 实例。改为每 100ms 重新解析 handler 后，模式更新稳定通过（上表延迟）。

### 键盘布局

- 单元测试覆盖：布局继承、物理码到 Colemak 字母、Shift 字符（`;`→`:`、`o`→`O`）、反向查找、键帽图例、原生事件规范化、状态机高亮落点。
- 真机 e2e：切到 Colemak 后 Normal 层 `h/j/k/l` 标签分别出现在物理 H/Y/N/U；切回 ANSI 后恢复。
- 原生监听：Colemak 下按物理 G（`d`）出现 operator-pending 前缀，按物理 W 完成组合，证明布局换算贯穿原生事件链路。

### 点击执行

- 集成测试：命令帽调用 `executeCommand`；Vim 帽调用 `vim.remap` 并同步本地前缀；修饰键帽只切换手动层。
- 真机 e2e：与 webview 点击共用同一 `pressKey` 路径，验证 `dd` 删除行、修饰键切换、命令执行。
- webview 的实际鼠标点击未自动化（需要 DOM 自动化），但其消息处理路径已被集成测试覆盖。

## 未验证 / 受环境限制

| 项 | 原因 | 复现 / 建议 |
| --- | --- | --- |
| 物理按住 Ctrl / Alt / Shift | 无法物理按键；AppleScript 合成的修饰键事件未被 uiohook/CGEventTap 观测到（普通键正常） | 人工按住 Ctrl 观察 Ctrl 层，Ctrl+Shift 观察交集层 |
| 真机失焦清空 | 无法在测试宿主内稳定夺焦 | 手动点击其他应用再回来，确认无卡键 |
| 面板视觉外观 / 截图 | `screencapture` 无屏幕录制权限，未生成图片（也未写入仓库） | 在正常会话中运行 `kbhint: Show Keyboard` 目测 |
| Windows / Linux | 只有 macOS 机器 | 对应平台跑 `npm test` 与手动验收 |
| 用户 VSCodeVim 自定义键位导入 | 测试 profile 未配置 `vim.*ModeKeyBindings`（导入计数 0） | 在真实 settings.json 配置后运行 `kbhint: Import VSCodeVim Key Mappings` |
| 物理按键下的前缀超时 | 依赖物理输入 | 按 `d` 后等 1s，确认候选消失 |

## M0 技术 spike 结论

1. **VSCodeVim 模式读取**：模块级导出可用；`extension.exports` 在 1.33.1 为空，必须模块兜底。数值枚举 Normal=0、Insert=1 已实测。
2. **uiohook-napi**：真实 VS Code 进程中辅助进程可启动并收到普通 keydown；无 Accessibility 权限时原生层直接 `SIGABRT`（stderr：`Accessibility API is disabled!`），不是 JS 异常，客户端据此置 `permission-required` 且不重启。
3. **不影响输入**：辅助进程只 `start()` 监听，不调用 `keyTap`/`keyToggle`；真机按键同时被 VSCodeVim 与 kbhint 正常处理。
4. **生命周期**：扩展激活即启动；`stop()` 发送 shutdown + `SIGTERM`；崩溃指数退避，最多配置次数。
5. **权限拒绝降级**：已实测权限阻塞路径；面板显示权限提示、手动修饰键按钮和模式选择始终可用。
6. **默认快捷键 JSON**：`workbench.action.openDefaultKeybindingsFile` 打开虚拟文档后读取文本，真机导入 471 条。
7. **扩展贡献遍历**：`vscode.extensions.all[].packageJSON.contributes.keybindings`，真机导入 119 条。

## plan.md §18 验收对照

| 验收项 | 状态 | 说明 |
| --- | --- | --- |
| 安装 VSCodeVim 和 kbhint 后面板正常打开 | 已验 | e2e `panelResolved=true` |
| Normal 显示常用 Vim 图标 | 已验 | 内置映射 + jsdom 渲染测试 |
| 按 `i` 切 Insert 且 150ms 内更新 | 已验 | 26–79ms |
| 按 `v` 切 Visual | 已验 | 78–108ms |
| 按住 Ctrl / Ctrl+Shift 显示对应层 | 待物理按键 | 状态机单测覆盖 |
| 松开修饰键恢复基础层 | 已验（逻辑） | 单测 |
| 按 `d` 显示 operator-pending 候选 | 已验 | 真实 OS 按键 |
| 输入原样进入 VS Code | 已验 | 真机按键同时被 VSCodeVim 处理 |
| 失焦无卡键 | 已验（逻辑） | 单测 + 窗口状态监听 |
| Accessibility 拒绝时降级提示与手动按钮 | 已验 | 权限阻塞实测 + 面板提示/按钮 |
| 导入用户 keybindings 与扩展贡献并显示来源/置信度 | 已验（数据） | 0 / 119 / 471；UI 徽章未截图 |
| 不宣称为完全精确 | 已落实 | README、面板提示、置信度字段 |
| 日志/持久化无按键文本 | 已落实 | 辅助进程只发物理码；无持久化、无网络 |

## 已知限制

- VSCodeVim 导出 API 不是稳定契约；升级后模块兜底可能失效，失效时自动降级为手动模式。
- VS Code keybinding 的 `when` 求值、权重与运行时 resolver 无法通过公开 API 复现，导入为近似结果。
- 一个物理键帽同时承载多个映射时只显示优先级最高的标签；Shift 层可显示大写映射。
- 合成修饰键事件不代表物理修饰键行为，Ctrl/Alt/Shift 实时层仍需人工按键复核。
