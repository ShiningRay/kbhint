# Changelog

## 0.3.0

- 键帽可点击执行：Vim 提示经 `vim.remap` 重放并在本地状态机同步，命令类提示直接运行 VS Code 命令。
- 前缀键点击展开下一跳候选；修饰键帽点击切换手动修饰层。
- 键帽支持键盘聚焦与 Enter / Space 触发。
- 按下物理键时对应键帽高亮，并在松开后保留 120ms 最短闪现；Vim 模式切换不再立即清掉按住键的高亮。
- 无 VSCodeVim 时默认 `VIM OFF` 并自动导入扩展贡献的 VS Code keybindings。
- 新增 `kbhint.defaultModifiers`：配置默认视为按住的修饰键，常显对应操作层。
- 键帽悬停/聚焦显示富文本帮助：说明、序列、模式、来源、置信度、命令与点击动作；替换原生 title。
- 真机 e2e 验证点击 `d` `d` 实际删除一行、修饰键切换与命令帽执行。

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
