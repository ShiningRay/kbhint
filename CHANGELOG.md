# Changelog

## 0.2.0

- 新增键盘字符布局选择：`kbhint.layout` 支持 `ansi60`（US/QWERTY）与 `colemak`。
- 物理键码按布局换算为 Vim 键位，键帽图例同步切换；Colemak 下 `k`/`j`/`l` 高亮物理 N/Y/U 键。
- 原生监听事件、状态机高亮与 webview 渲染共用同一布局映射。
- 新增布局单元测试与真机 e2e（布局切换、Colemak 物理按键前缀）。

## 0.1.0

首个可用版本。

- ANSI 60% 键盘面板，键帽状态：mapped / active / modifier / prefix / next。
- VSCodeVim 模式适配（Normal / Insert / Visual / VisualLine / VisualBlock / Replace / Commandline / Disabled），失败时手动模式兜底。
- 原生辅助进程被动监听 Ctrl / Alt / Shift，JSONL 协议，仅传物理键码与修饰键；崩溃指数退避重启，权限不足时降级。
- 前缀树与和弦：`d`、`c`、`y`、`g`、`z`、`Ctrl+w`，可配置超时。
- Normal / Insert / Visual 内置策展映射。
- VSCodeVim 设置、VS Code 用户 / 扩展 / 默认 keybindings 导入，带来源与置信度。
- `kbhint.mappings` 用户自定义映射与优先级合并。
- 单元与集成测试、CI、打包脚本。
