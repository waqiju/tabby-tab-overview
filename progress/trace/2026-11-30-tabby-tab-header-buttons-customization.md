# 2026-11-30 Tabby Tab Header 右上角按钮自定义与防误触

## 背景与初始需求
- 场景：在 Tabby 中同时打开 20+ 个 Tab 时，单个 Tab 宽度较窄，切换 Tab 时很容易误触右上角的 `×` 关闭按钮。
- 初始设想：希望 Tab 右上角只保留 `...`（更多）一个按钮，并将 `Close` 放到更多菜单里。

## `tabby-core` 源码调研结论
查看 `node_modules/tabby-core/dist/index.js` 中的 `TabHeaderComponent` 与 `TabManagementContextMenu`：
1. **原生独立开关**：`TabHeaderComponent` 模板中两个按钮已分别受配置控制：
   - `config.store.terminal.hideTabOptionsButton` 控制 `...` 按钮；
   - `config.store.terminal.hideCloseButton` 控制 `×` 关闭按钮。
2. **原生菜单与右键**：`TabManagementContextMenu`（`weight = 99`）原生已包含 `Close`、`Close other tabs`、`Close tabs to the right`、`Close tabs to the left`；且 `TabHeaderComponent` 通过 `@HostListener('contextmenu')` 绑定右键直接弹出同一上下文菜单。
3. **激活态与样式细节**：
   - `TabHeaderComponent` 通过 `@HostBinding('class.active')` 标记当前激活 Tab；
   - 默认 `.buttons` 为 `opacity: 0`，仅在 `:host:hover` 时变为 `opacity: 1`；
   - `:host:hover .name:not(.no-hover)` 在标题右侧预留了 `80px` 渐变遮罩（用于给两个按钮让位）。

## 方案演进与最终实现
1. **确定交互方案**：用户调整需求为——全局隐藏 `...` 更多按钮（需要更多操作时通过右键 Tab 打开菜单），非激活 Tab 隐藏全部按钮，仅当前激活的 Tab 显示 `×` 关闭按钮。
2. **初版配置修改**（`/mnt/c/Users/qianjun/AppData/Roaming/tabby/config.yaml`）：
   - 在 `terminal:` 下增加 `hideTabOptionsButton: true`；
   - 在 `appearance.css` 中隐藏 `tab-header:not(.active) .buttons`、取消非激活 Tab 的 hover 标题遮罩，并将激活 Tab hover 时的遮罩宽度从 `80px` 收窄为 `36px`。
3. **二次调整（激活 Tab 常驻显示 `×`）**：
   - 按用户要求将激活 Tab 的 `×` 改为**无需 hover 即常驻显示**（`tab-header.active .buttons { opacity: 1 !important; }`）；
   - 将 `36px` 右侧渐变遮罩常驻应用到 `tab-header.active .name:not(.no-hover)`，避免未 hover 时长标题直接与 `×` 按钮重叠；
   - 使用 PyYAML 校验 `config.yaml` 语法通过。

## 配置位置与跨机同步说明
- `appearance.css` 并非独立文件，而是 `%APPDATA%\tabby\config.yaml` 中的 `appearance.css` 字段，对应 Tabby 设置界面的 **Settings → Appearance → Custom CSS**。
- 跨机同步方式：开启 Tabby 内置 **Settings → Config sync** 自动同步；或直接拷贝/同步 `config.yaml`（注意脱敏/避免公开包含敏感 SSH 配置的文件）；也可将 CSS 打入自定义插件随插件分发。
