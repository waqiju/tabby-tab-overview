# 2026-11-25 Tabby Windows Paste Bare LF (`\n`) → `[13;5u[57442;1:3u`

## 1. 现象与对比
- **现象**：在 Tabby（Windows 宿主机 + WSL）的 `pi` TUI 中，使用 `pi-session-manager` 的 `Ctrl+Y` 复制子树或从飞书复制多行文本并粘贴时，原本换行的位置全部变成 `[13;5u[57442;1:3u`，整段内容被压成一行。
- **对比**：同样的内容在 Windows Terminal 中粘贴正常，从记事本等传统 Windows 应用复制粘贴到 Tabby 也正常。

## 2. 根因调查（4 环节因果链）

1. **剪贴板来源包含纯 LF（`\n`）而非 CRLF（`\r\n`）**
   - `pi-session-manager/extensions/garden-clipboard.ts` 通过 `lines.join("\n") + "\n"` 生成纯 `\n` 文本写入剪贴板。
   - 飞书（Electron/Chromium）复制多行消息时也常往 Windows 剪贴板写入纯 `\n`。
   - 记事本等传统 Windows 应用写的是 `\r\n`，因此不触发该问题。

2. **Tabby Windows 端 `paste()` 漏处理纯 `\n`（直接根因）**
   - `tabby-terminal/src/api/baseTerminalTab.component.ts` 中 `BaseTerminalTabComponent.paste()` 实现为：
     ```ts
     if (this.hostApp.platform === Platform.Windows) {
         data = data.replaceAll('\r\n', '\r')
     } else {
         data = data.replaceAll('\n', '\r')
     }
     ```
   - 非 Windows 平台会把所有 `\n` 转为 `\r`；Windows 分支只处理 `\r\n` → `\r`，导致纯 `\n`（`0x0A`）原样包裹在 `\x1b[200~...\x1b[201~` 中写入 PTY。
   - 而 Windows Terminal 粘贴时会将 `\r\n` 和单独的 `\n` 统一归一化为 `\r`。

3. **Windows ConPTY 将 `0x0A` 映射为 `Ctrl+Enter`（叠加 Kitty Keyboard Protocol）**
   - Tabby 通过 ConPTY（`tabby-local/src/session.ts` 启用 `useConptyDll`）运行 WSL。
   - ConPTY 输入解析中 `0x0D`（`\r`）对应普通 `Enter`，而裸 `0x0A`（`\n`）会被合成为 `Ctrl+Enter` 按键事件并伴随 `Left Ctrl` 松开事件。
   - `pi-tui` 启动时向终端发送 `\x1b[>7u`（flags = 7，含按键释放事件）开启 Kitty 键盘协议，于是 ConPTY 将这两个事件编码为：
     - `\x1b[13;5u`（`13` = Enter，`5` = Ctrl 按下）
     - `\x1b[57442;1:3u`（`57442` = Left Ctrl，`:3` = key release）

4. **`pi-tui` 编辑器剥离 `ESC` 留下可见尾巴**
   - `@earendil-works/pi-tui/dist/components/editor.js` 的 `Editor.handlePaste` 只解码 `A-Z` / `a-z` 的 CSI-u（如 `\x1b[106;5u`），未处理 `13;5u` / `57442;1:3u`。
   - 随后的字符过滤 `.filter((char) => char === "\n" || char.charCodeAt(0) >= 32)` 删掉 `\x1b`（ASCII 27），于是 `[13;5u[57442;1:3u` 直接插入输入框。

## 3. 方案选型与实施（`tabby-pi-companion` commit `352dfd3`）
- **决策**：在 `tabby-pi-companion` 中通用修复 Tabby 粘贴行为（同时覆盖 `pi-session-manager`、飞书及所有纯 LF 来源），而非仅修改 `pi-session-manager` 输出 `\r\n`。
- **实现**：
  - 新增 `src/pasteNewlines.ts`：
    - `normalizeClipboardNewlinesForWindows(text)`：`text.replace(/\r?\n/g, '\r\n')`，将纯 `\n` 补齐为 `\r\n`（保留已有 `\r\n` 和 `\r`），再交由 Tabby 原生 `replaceAll('\r\n', '\r')` 统一转为 `\r`。
    - `patchWindowsPasteNewlines(hostApp, config)`：仅在 `Platform.Windows` 下以 `Symbol('piCompanionPastePatched')` 幂等包装 `BaseTerminalTabComponent.prototype.paste`，在 `origPaste` 同步调用 `this.platform.readClipboard()` 期间临时套用归一化并在 `finally` 中按 `hasOwnProperty` 原样恢复 `platform.readClipboard`。
  - 修改 `src/index.ts` 与 `README.md`：新增配置项 `piCompanion.normalizePasteNewlines`（默认 `true`），在 `PiCompanionService` 构造时启用补丁。
- **构建与部署踩坑记录**：
  - 非交互式 bash 未加载 nvm `PATH`，直接运行 `npm run deploy` 会落到 Windows 侧 `/mnt/d/Program Files/nodejs/npm` 并挂起；显式设置 `PATH="/home/adam/.nvm/versions/node/v22.22.1/bin:$PATH"` 后使用 Linux Node `v22.22.1` 成功编译并部署至 `%APPDATA%\tabby\plugins\node_modules\tabby-pi-companion`。
- **验证**：通过 `node` 加载 `dist/index.js` + mock `BaseTerminalTabComponent` 断言 `"a\nb\n"` → `"a\rb\r"`、`"a\r\nb\nc\r"` → `"a\rb\rc\r"`、空串、抛异常恢复 `readClipboard` 及配置关闭透传，全部通过（`ALL_VERIFICATION_ASSERTIONS_PASSED`），提交 `352dfd3` 并推送至 `tabby-pi-companion` `origin/main`。
