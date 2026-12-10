# 2026-11-25 Tabby Tab Progress Bar & Hotkeys (`Ctrl+V` / `Ctrl+Enter`)

## 1. Tab 左上角蓝色进度条排查与关闭
- **现象**：Tab 标签顶部偶尔出现一条蓝色短条（如 `π - bot` 标签页）。
- **根因**：非插件 bug，而是 Tabby 内置功能：
  - `tabby-terminal` 默认开启 `terminal.detectProgress: true`，在非备用屏幕（`!alternateScreenActive`）下用正则 `/(^|[^\d])(\d+(\.\d+)?)%([^\d]|$)/` 匹配输出中的 `0~100%` 并调用 `setProgress(percentage)`。
  - `tabby-core` 在标签页顶部渲染 `3px` 高 `.progressbar`；收到不含百分比的输出或静默超过 5 秒（`debounceTime(5000)`）后自动清除。
- **处理**：该项未暴露在 Settings UI 中，直接在 Windows 侧配置 `/mnt/c/Users/qianjun/AppData/Roaming/tabby/config.yaml` 的 `terminal:` 下添加 `detectProgress: false`。

## 2. `pi` TUI 中 `Ctrl+V` 与 `Ctrl+Enter` 行为差异
- **`Ctrl+V` 无反应（`Ctrl+C` 正常）**：
  - Tabby 内置 `ctrl-c` 有智能逻辑：有选区时复制，无选区时发送 `\x03`。
  - Tabby 默认 `hotkeys.paste` 为 `Ctrl-Shift-V` / `Shift-Insert`，未绑定 `Ctrl-V`，因此按 `Ctrl+V` 会把原始 `\x16` 发给终端（而在 `pi` TUI 中粘贴图片常用 `Alt+V`）。
  - **处理**：在 `config.yaml` 的 `hotkeys.paste` 中追加 `Ctrl-V`。
- **`Ctrl+Enter` 失效**：
  - 传统终端传输字节流而非结构化按键事件；Tabby 当前内置的 `xterm.js` 对回车键（`keyCode === 13`）仅判断 `altKey`，完全忽略 `ctrlKey` / `shiftKey`，统一发送 `\r`。
  - 现代 TUI（如 `pi`）依赖扩展键盘协议（Kitty Keyboard Protocol / `CSI u`）区分修饰键。
  - 社区现状：上游 `@xterm/xterm` 6.1.0+ 已合入 `vtExtensions.kittyKeyboard`（PR `#5600`），`Eugeny/tabby` 正在推进迁移与兼容修复（如 `#11667`、`#11718`、`#11902`、`#11912`），尚无成熟的独立 Kitty 协议插件。

## 3. `Ctrl+Enter` 临时补丁与后续演进
- **实现（commit `291ed24`）**：
  - 在 `tabby-tab-overview` 中注册 `send-ctrl-enter` 热键（默认 `Ctrl-Enter`，发送 `\x1b[13;5u`），并通过 `document.activeElement` 检查避免误拦截非终端输入框输入。
  - 排查并修复 TypeScript 编译错误：`BaseTabComponent` 已定义必选 `hasFocus: boolean`，扩展接口 `TerminalTabLike` 不应重声明 `hasFocus?: boolean`（会触发 TS2430 / TS2677）。
- **后续演进（commit `b8e12e3`）**：
  - `Send Ctrl+Enter` 热键随后从 `tabby-tab-overview` 迁移至独立的 `tabby-pi-companion` 插件中维护，保持本插件职责单一。
