# 003 - Tabby WSL CWD 获取机制、OSC 1337 上报与正则猜测陷阱

## 1. Tabby 获取工作目录的优先级与 OSC 解析限制
- 在 `tabby-local` 中，`Session.getWorkingDirectory()` 按以下优先级获取 CWD：
  1. `this.reportedCWD`（由 `OSCProcessor` 捕获）；
  2. `this.pty.getWorkingDirectory()`；
  3. `this.guessedCWD`（Windows 平台下对终端输出做正则猜测）。
- `tabby-terminal` 的 `OSCProcessor` **仅解析 OSC 1337 的 `CurrentDir=`**（不解析 OSC 7），且若路径以 `~` 开头会用宿主机 Windows 的 `os.homedir()` 展开，因此 WSL 侧切勿直接上报 `~`。

## 2. `guessWindowsCWD` 的正则污染陷阱
- `tabby-local` 使用 `/([a-zA-Z]:[^\:\[\]\?\"\<\>\|\x1b]+)/mi` 从终端输出中猜测 Windows 路径，不要求冒号后紧跟 `\` 且遇到 `\x1b` 截断。
- 当 Windows 宿主机挂载了网络映射盘（如 `S:`、`V:`、`Y:`）时，彩色 TUI 输出中的 `<字母>: \x1b[...` 会被截成 `<字母>:`，并通过 `fs.stat` 目录校验污染 `guessedCWD`。
- 由于 WSL 不自动挂载 Windows 网络映射盘，Duplicate 将该盘符传给 `wsl.exe` 时会触发 `ERROR: CreateProcessParseCommon:711: Failed to translate <drive>:` 并回退到 `~`。

## 3. WSL 下正确上报 OSC 1337 的方式
- **不要直接上报原始 POSIX `$PWD`**：`tabby-local` 的 `resolveGuestCWD(cwd, fsBase)` 会把以 `/` 开头的路径拼接为 `\\wsl$\<Distro>\...`；对于 `/mnt/<drive>/...` 等挂载路径，拼出的 `\\wsl$\<Distro>\mnt\d\...` 无法作为 `wsl.exe` 有效启动目录，导致 Duplicate 与重启恢复全部回退到 `homeDirArgs: ["--cd", "~"]`。
- **应通过 `wslpath -w "$PWD"` 上报原生 Windows 路径**：
  - `/mnt/d/...` 转换为 `D:\...`；
  - WSL 原生目录（如 `$HOME`）转换为 `\\wsl.localhost\<Distro>\home\...`。
  - 非 `/` 开头路径会被 `resolveGuestCWD` 原样透传，同时 `reportedCWD` 被填充，彻底绕过 `guessWindowsCWD`。

## 4. `PROMPT_COMMAND` Hook 与跨机共享规范
- 挂入 `PROMPT_COMMAND` 的上报函数需注意：
  - 首行保存 `local rc=$?` 并在末尾 `return "$rc"`，避免覆盖上一条命令的退出状态码；
  - 通过 `case ";${PROMPT_COMMAND:-};"` 做去重判断，防止重复 `source` 导致 Hook 堆叠；
  - 将通用配置沉淀到跨机共享脚本（如 `profile_wsl.sh`），而非散落在单机 `~/.bashrc` 中。

## 5. `tabby-pi-companion` 环境注入的生效边界
- `tabby-pi-companion` 通过打补丁的 `PTYInterface.spawn` 注入 `TABBY_PI_COMPANION=1` 及 `WSLENV` 的 `TABBY_PI_COMPANION/u`。
- 只有重启 Tabby 加载新插件后**新创建的 PTY 标签页**才会携带该环境变量；旧标签页中已运行的 `pi` 进程不会触发 `tabby-resume.ts` 上报恢复状态。
