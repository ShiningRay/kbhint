# Changelog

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
