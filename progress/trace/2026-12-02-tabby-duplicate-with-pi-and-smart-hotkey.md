# 2026-12-02 Tabby `Duplicate with pi` 右键菜单与 `Ctrl-Shift-D` Smart Duplicate

## 背景与痛点
- 在多 Agent 工作流中，经常需要在当前 `pi` 会话所在目录再开一个全新的 `pi` 会话。
- 此前通过 Tabby 右键 `Duplicate` 复制标签页后，还需在新打开的 shell 中手动输入 `pi` 并等待启动。

## 方案讨论与决策
1. **交互形式取舍**：
   - 对比了独立菜单项 + 快捷键、后台静默打开、直接改写 `Duplicate`、在 `Tab Overview` 增加快捷按钮等方案。
   - 用户确认冷启动等待不是痛点，优先解决「手动输入 `pi`」的操作摩擦，决定保留原 `Duplicate` 语义并采用 **独立右键菜单项 + Smart 快捷键**。
2. **快捷键选型与冲突排查**：
   - 排查 `tabby-core` 默认热键与现有插件热键后发现：
     - `Ctrl-Shift-P` 同时冲突 Tabby `command-selector` 与 `pi` 反向切模型；
     - `Ctrl-Shift-O` / `Ctrl-Shift-S` 已被 `tabby-tab-overview` 分别占用（`toggle-tab-overview` / `save-tab-workspace`）；
     - 原分屏快捷键中 `split-right`（`Ctrl-Shift-S`）已被占走，`split-bottom`（`Ctrl-Shift-D`）仅剩半边，且用户几乎不使用分屏。
   - 最终决定将 **`Ctrl-Shift-D`** 绑定为 **`Duplicate tab (smart)`**：若当前焦点终端正在运行 `pi`，则执行 `Duplicate with pi`；否则执行普通 `app.duplicateTab()`；同时在默认热键中清空 `split-bottom`。

## 实现与二次打磨（`tabby-pi-companion`）
1. **初版实现**（[resume.ts](file:///mnt/d/1_Workspace/tabby-pi-companion/src/resume.ts)、[duplicatePi.ts](file:///mnt/d/1_Workspace/tabby-pi-companion/src/duplicatePi.ts)、[index.ts](file:///mnt/d/1_Workspace/tabby-pi-companion/src/index.ts)）：
   - 在 `PiResumeStore` 中增加 `pendingDuplicateLaunches`（`WeakMap<BaseTabComponent, PiLaunchRequest>`），通过 `markForDuplicateLaunch` / `clearDuplicateLaunch` 在 `app.duplicateTab(tab)` 调用期间临时挂载 `piLaunch`。
   - 在 `patchTabRecovery` 的 `getFullRecoveryToken` 包装中，**仅当 `!options?.includeState` 时**将 `piLaunch` 写入临时 duplicate token，不污染持久化 `tabsRecovery`；在 `recoverTab` 中将其透传到 `tabParams.inputs.__piLaunch`。
   - 将 `PiResumeTerminalDecorator.scheduleResume` 抽离为通用的 `scheduleCommand()`，支持恢复重连与 `Duplicate with pi` 共用：有记录 `cwd` 时先 `cd` 再启动全新 `pi`（不带 `--session`），无记录时直接执行 `pi`，用户提前按键即立即取消自动输入。
   - 在 `PiCompanionConfigProvider.defaults.hotkeys` 中配置 `duplicate-tab-smart: ['Ctrl-Shift-D']` 与 `'split-bottom': []`。
2. **右键菜单位置与显隐条件调整**：
   - 初版通过注册独立的 `TabContextMenuItemProvider` 实现，导致菜单项出现在顶部并带有一条额外分隔线，且对所有终端 Tab 都显示。
   - 按用户反馈改为：通过 `Injector` 获取所有 `TabContextMenuItemProvider`，定位内置 `CommonOptionsContextMenu` 并包装其 `getItems(tab, tabHeader)`，仅当 `tabHeader === true` 且焦点终端在 `PiResumeStore` 中有活跃 `pi` 状态时，将 `Duplicate with pi` 无缝插入 `Duplicate` 与 `Pin` 之间。
3. **验证与部署**：
   - 使用 Linux nvm Node（`v22.22.1`）执行 `npm run deploy` 与 `npx tsc --noEmit`，构建、部署及类型检查均通过；已在 `tabby-pi-companion` 提交并推送至 `origin/main`（`c19a19a`）。
