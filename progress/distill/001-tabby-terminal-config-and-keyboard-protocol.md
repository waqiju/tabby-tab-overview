# 001 - Tabby Terminal Config, Hotkeys & Keyboard Protocol

## 1. WSL2 环境下的 Tabby 配置路径与注意事项
- Windows 宿主机的 Tabby 配置文件位于 `/mnt/c/Users/qianjun/AppData/Roaming/tabby/config.yaml`。
- 部分配置项（如 `terminal.detectProgress`）未暴露在 Settings UI 中，需直接编辑 `config.yaml`。
- **防覆盖原则**：修改 `config.yaml` 后应直接重启 Tabby，不要先在运行中的 Tabby Settings UI 修改保存其他选项，否则内存配置会覆盖手工改动。

## 2. Tab 顶部蓝色进度条机制
- `terminal.detectProgress`（默认 `true`）会在非备用屏幕模式下扫描终端输出中的 `0~100%` 数字，并在标签页顶部显示 `3px` 蓝色 `.progressbar`，5 秒无新百分比输出后自动消失。
- 当运行频繁打印百分比的 CLI/TUI 时若不想受干扰，可在 `config.yaml` 的 `terminal:` 下显式设置 `detectProgress: false`。

## 3. Tabby 快捷键机制与 Windows Terminal 的差异
- `ctrl-c` 为特殊逻辑：有选中文本时复制，无选中文本时向终端发送 `\x03`。
- `paste` 默认绑定为 `Ctrl-Shift-V` / `Shift-Insert`；如需与 Windows Terminal 一致，在 `hotkeys.paste` 中补充 `Ctrl-V` 即可（保留原按键作为备选）。
- 通过 `HotkeyProvider` 注册并匹配的热键会在 `xterm.js` 发送原始控制字符前被 Tabby 拦截。

## 4. 扩展键盘协议（Kitty Keyboard Protocol / `CSI u`）
- **背景**：老式 ASCII 仅传递字节流，无法区分 `Enter`、`Ctrl+Enter`、`Shift+Enter`（均发送 `\r`）。现代 TUI 需通过握手机制开启 `CSI u`（如 `Ctrl+Enter` 对应 `\x1b[13;5u`）。
- **现状与策略**：上游 `@xterm/xterm` 6.1.0+ 已提供 `vtExtensions.kittyKeyboard`，Tabby 正在推进升级适配。在 Tabby 原生支持前，不应在通用插件中自行实现完整 Kitty 协议，而应采用轻量单键热键方案；该 `send-ctrl-enter` 能力目前已归属于 `tabby-pi-companion`（不再放在 `tabby-tab-overview` 中）。

## 5. Tabby 插件开发 TypeScript 踩坑
- 扩展 `BaseTabComponent` 定义窄化接口（如 `TerminalTabLike`）时，不要重声明父类已有的必选属性（如 `hasFocus?: boolean`），否则会导致接口继承冲突（TS2430）及类型谓词不可赋值（TS2677）。

## 6. 多行粘贴确认弹窗与括号粘贴模式（Bracketed Paste）
- **弹窗触发条件**：Tabby 默认开启 `terminal.warnOnMultilinePaste: true`，在非备用屏幕（`!alternateScreenActive`）下只要粘贴内容含 `\r` 或 `\n` 即弹窗；若仅想避免单行末尾多带一个 `\n` 误触发，可开启 `terminal.trimWhitespaceOnPaste: true`。
- **无弹窗安全替代方案**：依靠 **Bracketed Paste Mode**（粘贴内容由 `\e[200~` 与 `\e[201~` 包裹），多行内容粘贴后停留在输入缓冲待回车确认，不会立即执行也不会触发编辑器自动缩进错乱。
- **两端生效条件**：Tabby 默认开启 `bracketedPaste`；Shell 侧 Zsh / Fish / Bash 5.1+ 默认开启，老版本 Bash 可在 `~/.inputrc` 中添加 `set enable-bracketed-paste on`。满足该条件后可直接设 `terminal.warnOnMultilinePaste: false`。

## 7. Tab 标签页右上角按钮自定义与防误触（Custom CSS + Config）
- **原生开关与右键菜单**：`TabHeaderComponent` 原生通过 `terminal.hideTabOptionsButton` 控制 `...` 按钮、通过 `terminal.hideCloseButton` 控制 `×` 关闭按钮。隐藏 `...` 后，任意 Tab 上**右键**仍可弹出包含 `Close` / `Close other tabs` 等项的 `TabManagementContextMenu`（`weight = 99`）。
- **多 Tab 防误触实践（仅激活 Tab 常驻 `×`）**：当打开 20+ Tab 时，隐藏 `...` 并通过 `appearance.css` 禁用非激活 Tab 按钮与 hover 渐变遮罩，同时让激活 Tab 常驻显示 `×` 且将标题右侧渐变遮罩由原生 `80px` 收窄至 `36px`（防文字重叠）：
  ```css
  tab-header:not(.active) .buttons { display: none !important; }
  tab-header:not(.active):hover .name { -webkit-mask-image: none !important; }
  tab-header.active .buttons { opacity: 1 !important; }
  tab-header.active .name:not(.no-hover) {
    -webkit-mask-image: linear-gradient(black 0 0), linear-gradient(to left, transparent 0%, transparent 50%, black 100%);
    -webkit-mask-size: calc(100% - 36px) auto, 36px auto !important;
    -webkit-mask-repeat: no-repeat;
    -webkit-mask-position: left, right;
  }
  ```
- **存储位置与同步**：`appearance.css` 并非独立文件，而是 `%APPDATA%\tabby\config.yaml` 中的字段（对应 UI 的 **Settings → Appearance → Custom CSS**）；换机可通过 Tabby 内置 **Settings → Config sync** 自动同步，或同步 `config.yaml` / 随插件打包分发。
