# 2026-11-26 `pi` 扩展 OSC 0 信号仅限 Tabby 生效（`TABBY_PI_COMPANION` + `WSLENV`）

## 1. 问题与现象
- **现象**：`tabby-pi-companion` 配套的 `pi` 扩展 `tabby-resume.ts` 无条件在 `session_start`（延迟 350ms）、`turn_end` 与 `session_shutdown` 时向 `process.stdout` 写入 OSC `0` 序列 `\x1b]0;__PI_RESUME__:start:<base64>\x07`（或 `clear`）。
- **影响**：在 Tabby 中，`PiResumeTerminalDecorator` 通过 `xterm.parser.registerOscHandler(0, ...)` 静默吞掉了带 `__PI_RESUME__:` 前缀的载荷；但在 **Windows Terminal**、VS Code、WezTerm 等非 Tabby 终端（或未安装插件的 Tabby）中无人拦截，终端直接将其渲染为标签页/窗口标题（显示 `__PI_RESUME__:start:eyJjIjoiL21ud...`）。

## 2. 调查过程
1. **排查 Tabby 环境变量透传**：
   - 查看 Tabby 内置 `tabby-local/dist/index.js`：Tabby 在启动本地 PTY 时确实注入了 `TERM_PROGRAM: 'Tabby'`，但并未将其写入 `WSLENV`。
   - 实测 Tabby 下运行的 WSL `bash` 进程（`/proc/941204/environ`）：`WSLENV=` 为空，WSL 内的 `pi` 进程完全看不到 `TERM_PROGRAM`。
   - 对比 Windows Terminal 下的 WSL 进程：主动设置了 `WSLENV=WT_SESSION:WT_PROFILE_ID:` 透传进 WSL。
2. **定位 Tabby 侧注入点**：
   - `tabby-local` 导出了 Angular DI token `PTYInterface`（由 `tabby-electron` 提供 `ElectronPTYInterface`），所有本地与 WSL 终端均经由 `ptyInterface.spawn(command, args, ptyOptions)` 启动，`ptyOptions.env` 为传给 `node-pty` 的最终环境变量。
3. **边界判断（白名单 vs 黑名单）**：
   - 若仅靠 `!process.env.WT_SESSION` 排除 Windows Terminal，从 Windows Terminal 命令行启动 Tabby 调试时会继承 `WT_SESSION` 导致误判，且无法覆盖 VS Code / WezTerm / 未装插件的 Tabby。
   - 改用正向标记 `TABBY_PI_COMPANION === "1"`，同时排除 `TMUX` / `STY` 终端复用器嵌套，避免在 Tabby 内开 `tmux`/`screen` 时污染外层标题。

## 3. 方案落地（`tabby-pi-companion` commit `904a675`）
1. **Tabby 插件侧**（`src/ptyEnv.ts`、`src/index.ts`）：
   - 新增 `injectCompanionEnv(env, isWindows)` 与 `patchLocalPtySpawn(injector, hostApp, config, log)`，在 `PiCompanionService` 初始化时包装 `PTYInterface.spawn`（用 Symbol 防重复包装，浅拷贝 `ptyOptions` 与 `env` 不修改原对象）。
   - 当 `config.store?.piCompanion?.autoResume !== false` 时，注入 `TABBY_PI_COMPANION=1`；在 Windows 上兼容大小写查找 `WSLENV` 键并去重追加 `TABBY_PI_COMPANION/u`（单向透传至 WSL）。
2. **`pi` 扩展侧**（`pi-extension/tabby-resume.ts`）：
   - 在入口添加 `isTabbyCompanionActive()`：仅当 `process.env.TABBY_PI_COMPANION === "1"` 且未设置 `TMUX` / `STY` 时注册 hook；否则立即 `return`，零定时器、零 OSC 输出。
3. **文档与部署**：
   - 更新 `README.md` 并执行 `npm run deploy`，同步部署至 `%APPDATA%\tabby\plugins\node_modules\tabby-pi-companion` 与 `~/.pi/agent/extensions/tabby-resume.ts`。

## 4. 执行插曲与验证
- **WSL PATH 插曲**：非登录 `bash` 未加载 nvm，`npm run deploy` 误调 Windows 侧 `/mnt/d/Program Files/nodejs/npm`（`node.exe` 跨 WSL interop）导致挂起；切回 `/home/adam/.nvm/versions/node/v22.22.1/bin` 后编译打包正常完成。
- **验证结果**：
  - `diff -u pi-extension/tabby-resume.ts ~/.pi/agent/extensions/tabby-resume.ts` 一致。
  - 单元测试 `injectCompanionEnv`（7/7）与 `tabby-resume.ts`（4/4）全部通过。
