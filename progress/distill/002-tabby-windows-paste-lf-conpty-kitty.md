# 002 - Windows ConPTY 粘贴纯 LF 触发 Kitty CSI-u 机制与 Tabby 插件热补丁模式

## 1. Windows ConPTY + Kitty 协议的 `0x0A` 陷阱
- **核心规律**：Windows ConPTY 将 `0x0D`（`\r`）解析为普通 `Enter`，而将裸 `0x0A`（`\n`）映射为 `Ctrl+Enter` 按键事件（并附带 `Left Ctrl` 松开事件）。
- 当终端内的 TUI（如 `pi-tui`）开启了带释放报告的 Kitty Keyboard Protocol（`\x1b[>7u`）时，任何直接送入 ConPTY 的纯 `\n` 都会被编码为 `\x1b[13;5u\x1b[57442;1:3u`。
- 凡是向 Windows ConPTY 写入粘贴文本（尤其是来源为 WSL/Linux CLI 或 Electron 应用的剪贴板），必须将 `\r?\n` 统一转为 `\r`（或在进入 Tabby `replaceAll('\r\n', '\r')` 前补齐为 `\r\n`）。

## 2. 快速识别 `[13;5u[57442;1:3u` 类伪乱码
- `13;5u` = Kitty CSI-u `Ctrl+Enter` 按下；`57442;1:3u` = `Left Ctrl` 松开（`:3` 为 release）。
- 当编辑器只剥离控制字符 `ESC`（`\x1b`）而未解码上述按键 CSI-u 时，就会在每个换行处留下可见文本 `[13;5u[57442;1:3u`。看到该特征可直接定位为「裸 `\n` 进入开启了 Kitty 协议的 ConPTY」。

## 3. 安全 Monkey-Patch `BaseTerminalTabComponent.prototype.paste`
- Tabby 的 `async paste()` 在**首个 `await` 之前**同步调用 `this.platform.readClipboard()`。
- 插件侧无需复制或重写整段 `paste()`（避免丢掉多行粘贴确认框、bracketed paste、空格裁剪等上游逻辑）：
  - 以 `Symbol` 标记防重入；
  - 在 `origPaste.apply(this, args)` 外层临时包装 `this.platform.readClipboard` 返回值；
  - 记住 `Object.prototype.hasOwnProperty.call(platform, 'readClipboard')`，并在 `try ... finally` 中按原样恢复（有自有属性则赋值恢复，否则 `delete` 还原原型链继承）。

## 4. WSL 非交互 Shell 构建 Node 项目的 PATH 陷阱
- 在非交互式 bash（如自动化工具调用）中不会加载 `~/.bashrc` 的 nvm 初始化脚本，直接运行 `npm` / `node` 可能回退到 Windows 宿主机上的 `/mnt/d/Program Files/nodejs/npm` 并出现找不到 Linux `node` 或挂起现象。
- 构建与部署 `tabby-*` 插件时，应显式将 Linux nvm bin 目录置于 `PATH` 最前（如 `export PATH="/home/adam/.nvm/versions/node/v22.22.1/bin:$PATH"`）。
