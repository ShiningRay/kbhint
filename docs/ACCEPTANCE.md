# kbhint 验收记录

## 环境

- 日期：2026-12-18
- 机器：macOS 26.6.2（25G83），Apple Silicon（arm64）
- VS Code：1.151.0（`/Applications/Visual Studio Code.app`）
- Node：24.7.0，npm：11.5.1
- VSCodeVim：1.33.1（装入项目内 `.vscode-ext` 用于测试，不影响用户全局扩展）

## 本机已验证

| 项 | 证据 |
| --- | --- |
| TypeScript 类型检查 | `npm run typecheck` 通过 |
| 单元 + 集成测试 | `npm test`：16 个文件、89 个用例全部通过 |
| 构建 | `npm run build`：extension / native helper / webview 三个产物生成 |
| VSIX 打包 | `npm run package` 生成 `.vsix` |
| VSCodeVim 导出 API | 1.33.1 的 `dist/extension.js` 含 `getAndUpdateModeHandler`，上游 `extension.ts` 也显式导出 |
| 无 Accessibility 权限的降级 | 实测 `uIOhook.start()` 在无权限时使辅助进程 `SIGABRT`（stderr：`Accessibility API is disabled!`）；客户端识别后置为 `permission-required` 且不再重启 |
| 辅助进程生命周期逻辑 | `helperClient` 单测覆盖启动、JSONL 分片、事件转发、指数退避、放弃重启、权限阻塞、停止 |
| Webview 注册与消息闭环 | `activation` 集成测试：命令、状态栏、Panel view provider、layout/options/view/notice、手动按钮、模式选择、配置变更 |
| 三源 keybindings 导入 | `importKeybindings` 集成测试：用户 JSONC、扩展贡献、默认文档、平台覆盖、跳过纯字符、去重、来源与置信度 |
| VSCodeVim 设置导入 | `vimSettings` 集成测试：8 类设置、模式映射、`<leader>`、命令标签 |
| 布局与渲染 | jsdom 测试：行/键数量、状态 class、图标、标签、tooltip、宽度、空格键 |

## 本机未能验证（需要 GUI 桌面会话 / 系统权限）

| 项 | 原因 | 真机步骤 |
| --- | --- | --- |
| VS Code 窗口内实际渲染 | 沙箱无法启动 VS Code 图形窗口（`code` CLI 能读版本，但 GUI 启动不出现在本会话） | 用 `code --extensionDevelopmentPath=<repo>` 或 F5 启动 Extension Development Host，打开 `kbhint: Show Keyboard` |
| 全局 Ctrl / Alt / Shift 事件 | 当前进程未获 macOS Accessibility 权限，辅助进程被系统中止 | 系统设置 → 隐私与安全性 → 辅助功能，勾选 VS Code，重启 VS Code，运行 `kbhint: Diagnose Keyboard Listener` 并按任意键 |
| 真实 VSCodeVim 模式轮询 | 需要扩展宿主中的活动编辑器 | 在开发宿主内安装 VSCodeVim，打开文件，切换 `i` / `v` / `Esc`，观察模式徽章 |
| 默认快捷键 JSON 虚拟文档 | 需要真实 VS Code 命令 | 运行 `kbhint: Import VS Code Keybindings`，查看输出面板统计与来源/置信度 |
| Windows / Linux | 仅 macOS 机器 | 在对应平台跑 `npm test` 与手动验收 |
| 端到端测试套件 | 需要 GUI | 见下方命令 |

## 端到端（真机）

`test/e2e/suite/index.js` 已准备好，在真实桌面会话中运行：

```bash
code --extensionDevelopmentPath="$PWD" \
  --extensionTestsPath="$PWD/test/e2e/suite/index.js" \
  --user-data-dir="$PWD/.vscode-dev" \
  --extensions-dir="$PWD/.vscode-ext" \
  --disable-gpu "$PWD"
```

套件检查：扩展激活、7 个命令注册、VSCodeVim 可激活、辅助进程失败不影响宿主、手动模式仍可用。

## plan.md §18 验收清单对照

| 验收项 | 状态 | 说明 |
| --- | --- | --- |
| 安装 VSCodeVim 和 kbhint 后键盘面板正常打开 | 待真机 | Panel view 已注册，GUI 未验证 |
| Normal 模式显示常用 Vim 功能图标 | 已实现 | 内置映射 + 渲染测试 |
| 按 `i` 切换到 Insert，150ms 内更新 | 已实现 | 100ms 轮询；真实 VSCodeVim 未验证 |
| 按 `v` 切换到 Visual，图标更新 | 已实现 | 同上 |
| 按住 Ctrl 显示 Ctrl 层，Ctrl+Shift 显示交集层 | 已实现 | 状态机单测；真实事件未验证 |
| 松开修饰键恢复当前模式基础层 | 已实现 | 状态机单测 |
| 按 `d` 显示 operator-pending 下一跳 | 已实现 | 前缀树单测 |
| 所有键盘输入原样进入 VS Code，无丢键、无拦截 | 设计保证 | 被动监听，无 keyTap/keyToggle；真机待验 |
| 窗口失焦后无键帽卡死 | 已实现 | `onDidChangeWindowState` + `handleBlur` 单测 |
| Accessibility 被拒时显示降级提示和手动按钮 | 已验证 | 本机实测权限中止 + 客户端降级 |
| 能导入用户 keybindings 与已启用扩展贡献，并显示来源/置信度 | 已实现 | 集成测试；真实 VS Code 待验 |
| 不将重建结果宣称为 VS Code 运行时完全精确 | 已落实 | README、UI notice、置信度字段 |
| 日志和持久化数据中不出现用户按键文本 | 已落实 | 辅助进程只发物理码；无持久化；输出面板只记生命周期 |

## M0 技术 spike 结论

1. **VSCodeVim 模式读取**：上游 `extension.ts` 导出 `getAndUpdateModeHandler()`，返回 `ModeHandler`；`vimState.currentMode` 是数值 `Mode` 枚举（Normal=0 … Disabled=12）。适配器已按其数值映射，未知值退化为 Normal。
2. **uiohook-napi**：darwin-arm64 预构建产物随包安装，模块可加载；无 Accessibility 权限时原生层直接 abort，而不是抛 JS 异常。这决定了客户端必须按 stderr 与退出信号判断权限状态。
3. **不影响输入**：辅助进程只调用 `uIOhook.start()` 并监听事件，不调用 `keyTap` / `keyToggle`。
4. **辅助进程生命周期**：由 `NativeHelperClient` 管理，扩展停用时 `SIGTERM`；崩溃指数退避，最多 `kbhint.maxHelperRestarts` 次。
5. **权限拒绝降级**：已实测。权限提示 + 手动修饰键按钮 + 手动模式选择始终可用。
6. **默认快捷键 JSON**：通过 `workbench.action.openDefaultKeybindingsFile` 打开虚拟文档后读取文本，JSONC 解析；不需要文件系统路径。
7. **扩展贡献遍历**：`vscode.extensions.all[].packageJSON.contributes.keybindings`，按 `process.platform` 选择 `key` / `mac` / `win` / `linux`。

## 已知限制

- VSCodeVim 的导出 API 不是稳定契约，升级后可能失效；失效时自动降级。
- VS Code keybinding 的 `when` 条件、权重和运行时 resolver 无法通过公开 API 复现，导入结果是近似。
- 一个物理键帽同时承载多个映射时只显示优先级最高的一个标签（例如 `g` 与 `G`），Shift 层可显示大写映射。
- Wayland 下的全局监听需要额外系统配置，未验证。
