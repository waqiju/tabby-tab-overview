# 2026-11-25: Tab Overview Workspace Snapshots & Overlay Header Layout

## 1. Motivation & UI Placement Decision
- **Goal**: Eliminate the anxiety of closing or losing 10+ concurrent terminal tabs and active `pi` TUI threads, turning Tabby from a disposable shell window into a persistent workstation with explicit Save / Restore snapshots.
- **Evaluated Options**:
  - **Main Toolbar Icons** (next to Overview / Settings): Rejected because it clutters the main chrome, increases misclick risk between unlabelled Save/Restore icons, lacks visual context of which tabs are open, and has no natural space for feedback or multi-snapshot selection.
  - **Tab Overview Header** (chosen): Placed two subtle icon-only pill buttons (`Save` and `Restore`) immediately after the `N tabs` counter in `TabOverviewView`, paired with a global `Ctrl+Shift+S` quick-save hotkey. Provides WYSIWYG confirmation of open tabs before saving and inline status feedback.

## 2. Named Workspace Snapshot Implementation (`6b2dab2`)
- **Icons (`src/types.ts`)**: Added `SAVE_ICON_SVG` and `RESTORE_ICON_SVG` (`16x16` stroke SVGs).
- **Snapshot Service (`src/workspaces.ts`)**:
  - Added `WorkspaceService` (`@Injectable()`) and pure testable helpers (`extractPiSessionsFromToken`, `computeTokenFingerprint`, `planRestoreEntries`, `formatDefaultWorkspaceName`, `generateSnapshotId`).
  - Saves each snapshot atomically (`*.json.tmp` → rename) under `<Tabby config dir>/workspaces/<id>.json` (falling back to `~/.tabby-workspaces`).
  - Uses Tabby's native `TabRecoveryService.getFullRecoveryToken()` / `recoverTab()` + `app.openNewTabRaw()` so split layouts, CWDs, and `tabby-pi-companion` `piResume` state are preserved without cross-plugin coupling.
  - **Append + Smart Deduplication**: Restoring appends missing tabs without closing active ones; skips already-open `pi` sessions (matched by `sessionFile` / `sessionId`) and skips already-open non-`pi` tabs (multiset matching via canonical JSON token fingerprint).
  - **Staggered Launch**: Restores tabs sequentially with a `250ms` stagger (`DEFAULT_STAGGER_MS`) and keeps `TabOverviewTabComponent` focused when triggered from a pinned Overview tab.
- **Popovers & Hotkey (`src/overlay.ts`, `src/overviewTab.ts`, `src/index.ts`)**:
  - **Save popover**: Pre-fills local timestamp (`YYYY-MM-DD HH:mm`) with auto-focus/select so `Enter` saves immediately or typing sets a custom workspace name.
  - **Restore popover**: Lists snapshots newest-first with timestamp, tab count, `pi` session count badge, per-item delete (`×`), and `Open folder` footer link.
  - **Keyboard isolation**: While a popover is open, `TabOverviewView.handleKeyDown` short-circuits grid navigation/close shortcuts and only handles `Esc` to dismiss the popover.
  - Added `SAVE_WORKSPACE_HOTKEY_ID = 'save-tab-workspace'` (`Ctrl-Shift-S`).
- *Evolution note*: Later in `6e87073` (traced in [2026-12-10-workspace-pi-and-ssh-resume.md](2026-12-10-workspace-pi-and-ssh-resume.md)), `{ includeState: true }` and recursive `savedState` stripping were added so `piResume` / `sshResume` are consistently captured without bloating snapshot files.

## 3. Overlay Header Layout Fix (`0cb4265`)
- **Symptom**: Setting `margin-left: auto` on `.tto-actions` pushed `Pin` and `Esc` to the far right of the fullscreen overlay, colliding directly with Tabby's frameless Windows titlebar controls (`— □ ×`).
- **Options Considered**:
  1. **Keep Save/Restore in both Overlay & Pinned modes, left-aligned with divider** (chosen).
  2. Show Save/Restore only in Pinned Tab Overview mode (rejected because cold-start recovery at `0 tabs` via `Ctrl+Shift+O` is much smoother with Restore directly available in Overlay).
- **Fix**:
  - Removed `margin-left: auto` from `.tto-actions` so `Pin` / `Esc` stay in the left safe area.
  - Added a `1px` `.tto-divider` between `[Save] [Restore]` and `[Pin] [Esc]` (`Tab Overview  N tabs  [Save] [Restore]  |  [Pin] [Esc]`).
  - Moved `.tto-ws-status` to the trailing end of `topbar` (after `.tto-actions`) so transient status messages never shift action buttons.
