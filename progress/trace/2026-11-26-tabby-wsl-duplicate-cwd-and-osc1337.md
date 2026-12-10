# 2026-11-26 Tabby WSL Duplicate 目录污染与 OSC 1337 上报修复

## 1. 问题现象
- 在 Windows 下使用 Tabby 打开 WSL 标签页并运行 `pi` 后，右键点击标签页选择 **Duplicate**，新标签页报错并回退到家目录 `~`：
  ```text
  <3>WSL (...) ERROR: CreateProcessParseCommon:711: Failed to translate y...
  ```
- 普通的 bash 标签页执行 Duplicate 通常正常，唯独运行 `pi` 的标签页容易触发。

## 2. 根因排查
- 排查 Tabby 内置插件 [tabby-local/dist/index.js](file:///mnt/c/Users/qianjun/AppData/Local/Programs/Tabby/resources/builtin-plugins/tabby-local/dist/index.js)：
  1. `Session` 在 Windows 平台下会对每段终端输出调用 `guessWindowsCWD()`，匹配正则：
     ```js
     const windowsDirectoryRegex = /([a-zA-Z]:[^\:\[\]\?\"\<\>\|\x1b]+)/mi
     ```
     该正则不要求冒号后必须跟 `\`，且遇到 ANSI 转义符 `\x1b` 会截断。
  2. `pi` 是带大量 ANSI 颜色码的 TUI，一旦输出包含以 `y:`（或 `s:`、`v:`）结尾并紧跟 `\x1b[...` 的词（如 `Summary: \x1b[...`），正则会匹配出 `"y: "`，经 `trim()` 后得到 `"y:"`。
  3. 宿主机 Windows 挂有网络映射盘 `Y:`（`\\diezhi.local\shares\公共`，以及 `S:`、`V:`），`fs.stat("y:")` 返回 `isDirectory() === true`，导致 `this.guessedCWD` 被污染为 `"y:"`。
  4. 当 WSL bash 未配置目录上报（`this.reportedCWD` 为空）且 Windows 侧无法读取 WSL 内部进程 CWD 时，`getWorkingDirectory()` 回退到 `this.guessedCWD`（`"y:"`）。Duplicate 将 `cwd: "y:"` 传给 `wsl.exe`（且因存在 `explicitCWD` 而省略 `--cd ~`）；但 WSL 不会自动挂载 Windows 网络盘（`/mnt/` 下只有 `c d e f h`），最终 `wsl.exe` 翻译路径失败报错并回退 `~`。

## 3. 初版修复、迁移与踩坑
1. **初版修复与共享迁移**：
   - 先在 `~/.bashrc` 通过 `PROMPT_COMMAND` 添加 OSC 1337 上报 `\e]1337;CurrentDir=$PWD\a`，以填充 `session.reportedCWD` 绕开 `guessWindowsCWD`。
   - 随后按共享需求将 `export PI_SKIP_VERSION_CHECK=1` 与 `__tabby_report_cwd` 一起从 `~/.bashrc` 迁移到跨机共享脚本 `/mnt/d/1_Workspace/draft/windows/m105/profile_wsl.sh`。
2. **新问题暴露**：
   - 迁移生效后，无论是 Duplicate 还是 Tabby 重启后的自动恢复，WSL 标签页全部回退到 `~` 目录。
3. **二次排查**：
   - 查看 [tabby-local/dist/index.js](file:///mnt/c/Users/qianjun/AppData/Local/Programs/Tabby/resources/builtin-plugins/tabby-local/dist/index.js) 与 [tabby-electron/dist/index.js](file:///mnt/c/Users/qianjun/AppData/Local/Programs/Tabby/resources/builtin-plugins/tabby-electron/dist/index.js)：当上报原始 Linux 路径（如 `/mnt/d/1_Workspace/bot`）时，`resolveGuestCWD(cwd, fsBase)` 会将其拼接为 `\\wsl$\Ubuntu-22.04\mnt\d\1_Workspace\bot`。
   - Windows/WSL 对这类跨 `\mnt\<drive>` 的 `\\wsl$` UNC 路径无法正常作为启动工作目录，校验失败后 Tabby 回退使用 `homeDirArgs: ["--cd", "~"]`。
   - 此前普通 bash 标签页之所以能保留 `/mnt/d/...` 目录，是因为 `profile_wsl.sh` 原先的 `tell_windows_terminal_cwd` 会输出 `$(wslpath -w "$PWD")`（即 `D:\...`），恰好被 `guessWindowsCWD` 命中。

## 4. 最终修复与验证
- 更新 `/mnt/d/1_Workspace/draft/windows/m105/profile_wsl.sh` 中的 `__tabby_report_cwd`，改为通过 `wslpath -w "$PWD"` 上报原生 Windows 路径，同时保存/恢复 `$?` 并保留 `PROMPT_COMMAND` 防重复拼接：
  ```bash
  __tabby_report_cwd() {
      local rc=$?
      local win_pwd
      win_pwd=$(wslpath -w "$PWD" 2>/dev/null) || win_pwd="$PWD"
      printf '\e]1337;CurrentDir=%s\a' "$win_pwd"
      return "$rc"
  }
  ```
- **验证**：`bash -n` 语法检查通过；`bash -ic` 实测在 `/mnt/d/1_Workspace/tabby-tab-overview` 下输出 `^[]1337;CurrentDir=D:\1_Workspace\tabby-tab-overview^G`，在 `$HOME` 下输出 `^[]1337;CurrentDir=\\wsl.localhost\Ubuntu-22.04\home\adam^G`，且 `false` 后调用退出码仍保持 `1`。由于路径不以 `/` 开头，`resolveGuestCWD` 原样透传，既能精确继承目录又继续设置 `reportedCWD` 绕开 `guessWindowsCWD`。

## 5. 附带排查：`pi resume` 未生效原因
- 排查发现与 OSC 1337 无关：
  - `~/.pi/agent/extensions/tabby-resume.ts`（11:34 更新）要求进程环境变量 `TABBY_PI_COMPANION === "1"` 才上报恢复状态。
  - 核对 `/mnt/c/Users/qianjun/AppData/Roaming/tabby/log.txt` 第 5413 行及运行中的 `pi` 进程 `/proc/<pid>/environ`，Tabby 直到 17:25 重启后才首次加载注入 `TABBY_PI_COMPANION` / `WSLENV` 的新版 `tabby-pi-companion`；重启前保存的快照（`20261126-171150-835a.json`）中 `piSessionCount` 为 `0`，重启后新开 tab 运行 `pi` 即可正常记录与恢复。
