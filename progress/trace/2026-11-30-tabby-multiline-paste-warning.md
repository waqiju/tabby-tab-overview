# 2026-11-30 Tabby 多行粘贴弹窗关闭与 Bracketed Paste 机制

## 1. 问题与诉求
- **现象**：Tabby 每次粘贴多行文本都会弹出确认框（`Paste multiple lines?`），在日常命令行操作与主屏幕运行的交互式 CLI 工具中频繁打断输入流程。
- **诉求**：关闭烦人的多行粘贴弹窗，并厘清关闭后的防误执行安全机制（`enable-bracketed-paste`）。

## 2. Tabby 源码排查
- 查看 `node_modules/tabby-terminal/dist/index.js`（第 467–495 行）及 `typings/config.d.ts`：
  - **触发条件**：在非备用屏幕模式（`!this.alternateScreenActive`）下，若粘贴内容包含 `\r` 或 `\n` 且 `terminal.warnOnMultilinePaste` 为 `true`（默认值），则调用 `this.platform.showMessageBox` 弹出 `Paste multiple lines?` 确认框。
  - **单行末尾换行优化**：若开启 `terminal.trimWhitespaceOnPaste` 且粘贴内容仅末尾带单个 `\n`（`data.indexOf('\n') === data.length - 1`），Tabby 会在触发多行检测前裁掉末尾换行符，避免复制单行命令多带一个换行时误弹窗。
  - **屏幕模式差异**：进入备用屏幕的应用（如 `vim`、`less`）本身不会触发该弹窗；但在主屏幕运行的 REPL / AI CLI 仍受此开关控制。

## 3. 安全性与 `enable-bracketed-paste` 确认
- **作用机制**：`enable-bracketed-paste` 是 GNU Readline 的配置项，用于开启 **括号粘贴模式（Bracketed Paste Mode）**。终端在粘贴内容前后包裹控制序列 `\e[200~` 与 `\e[201~`，Shell 或编辑器据此区分“粘贴文本”与“手敲键盘”：
  1. 多行文本粘贴进命令行缓冲后不会立刻逐行执行，需人工确认并按回车才执行；
  2. 在编辑器中不会误触发快捷键或自动缩进错乱。
- **两端支持情况**：
  - **Tabby 侧**：`terminal.bracketedPaste` 默认开启。
  - **Shell 侧**：Zsh、Fish、Bash 5.1+ 默认已开启；老版本 Bash（如 Bash 4.x）可在 `~/.inputrc` 中添加 `set enable-bracketed-paste on`。

## 4. 配置落地
- 定位 Windows 宿主机 Tabby 配置文件：`/mnt/c/Users/qianjun/AppData/Roaming/tabby/config.yaml`。
- 在 `terminal:` 节点下新增 `warnOnMultilinePaste: false`（第 259 行），并提示重启 Tabby 使其生效（重启前避免在运行中的 UI 设置里保存其他选项，防止内存旧配置覆盖文件）。
