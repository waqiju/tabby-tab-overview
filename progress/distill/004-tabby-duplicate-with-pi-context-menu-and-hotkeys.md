# 004 - Tabby `Duplicate with pi` 右键菜单插槽与热键接管模式

## 1. `HotkeysService` 冲突匹配与默认值让位
- `tabby-core` 的 `HotkeysService` 每次键盘触发仅通过 `matchActiveHotkey()` 匹配并触发单个热键 ID。
- 若插件新增的默认热键与 Tabby 内置热键（如 `split-bottom` 默认绑定 `Ctrl-Shift-D`）重叠，内置热键可能抢先匹配。
- **最佳实践**：在插件的 `ConfigProvider.defaults.hotkeys` 中显式将冲突的内置热键覆盖为空数组（例如 `'split-bottom': []`），既能让插件默认值生效、又不强制改写用户的 `config.yaml`，同时保留用户在 **Settings → Hotkeys** 中随时自定义覆盖的能力。

## 2. Tabby 右键菜单分组分隔线与无缝插槽模式
- Tabby 会为每个独立的 `TabContextMenuItemProvider` 自动加上分隔线形成独立分组。
- 当希望把插件菜单项无缝插入内置菜单分组（例如放在 `CommonOptionsContextMenu` 的 `Duplicate` 与 `Pin` 之间）并按当前会话状态动态显隐时：
  1. 不单独在 `NgModule.providers` 注册新的 `TabContextMenuItemProvider`；
  2. 通过 `injector.get(TabContextMenuItemProvider as any, [])` 检索已注册实例，按 `constructor?.name === 'CommonOptionsContextMenu'` 定位内置菜单提供者并做幂等标记（`Symbol`）；
  3. 包装其 `getItems(tab, tabHeader)`，结合 `translate.instant('Duplicate')` / `commandLabel === 'Duplicate tab'` 定位插入索引，返回浅拷贝后的新数组，避免原地修改内部状态。

## 3. 基于 `TabRecoveryService` 的零竞态 Duplicate 命令注入
- `AppService.duplicateTab(tab)` 内部调用 `TabsService.duplicate(tab)`，流程为：`getFullRecoveryToken(tab)`（不传 `includeState`）→ `recoverTab(cloneDeep(token))` → `create(dup)`。
- 对于 `SplitTabComponent`，子终端组件是在 `ngOnInit` 中依据恢复状态异步创建的，直接在 `await app.duplicateTab(tab)` 返回后操作新 Tab 的终端实例存在竞态问题。
- **最佳实践**：用 `WeakMap<BaseTabComponent, PiLaunchRequest>` 在 `duplicateTab()` 调用前后通过 `try / finally` 维护一次性标记；在 `getFullRecoveryToken` 包装中**严格限定 `!options?.includeState`** 时才向 token 附加 `piLaunch`，并在 `recoverTab` 中转入 `tabParams.inputs.__piLaunch`。这样既能穿透 `SplitTabComponent` 异步子 Tab 恢复、消除竞态，又绝不会污染 `includeState: true` 的持久化恢复状态。

## 4. 跨 Bundle 终端判定与状态源原则
- Tabby 插件将 `tabby-*` 设为 webpack `externals`，判断 `SplitTabComponent` 或终端 Tab 时应使用鸭子类型（`typeof tab.getFocusedTab === 'function'`、`typeof tab.sendInput === 'function'`），避免跨 bundle `instanceof` 失效。
- 判断终端当前是否在运行 `pi` 应以 `PiResumeStore`（由 `pi` 扩展通过 OSC `0` start/clear 实时维护）为准，不依赖 Tab 标题（退出 `pi` 后 shell 未必立即重置标题）。
