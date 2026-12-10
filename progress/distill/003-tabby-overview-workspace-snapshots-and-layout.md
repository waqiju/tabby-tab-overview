# 003: Tab Overview Workspace Snapshots & Frameless Overlay Layout

## 1. Decoupled Snapshot Persistence via `TabRecoveryService`
- Implement workspace save/restore on top of Tabby's native `TabRecoveryService` (`getFullRecoveryToken(tab, { includeState: true })` and `recoverTab(token)` + `app.openNewTabRaw(params)`; see [001-tabby-recovery-and-ssh-pi-resume.md](001-tabby-recovery-and-ssh-pi-resume.md) for the `includeState` & `savedState` stripping contract).
- This preserves split panes, CWDs, and companion-plugin state (`piResume`, `sshResume`) with zero direct dependency between plugins.
- Write each snapshot atomically (`*.json.tmp` → `renameSync`) to a new timestamped JSON file rather than overwriting a single file, preventing accidental data loss from saving while few tabs are open.

## 2. Safe Restore Mechanics (Append + Smart Dedup + Stagger)
- **Append by default**: Never close existing tabs during restore.
- **Smart deduplication (`planRestoreEntries`)**:
  - Deduplicate `pi` tabs by extracted `sessionFile` / `sessionId` set (recursively traversing split tokens).
  - Deduplicate non-`pi` tabs using a multiset of canonicalized JSON token fingerprints (ignoring volatile keys such as `tabColor`, `disableDynamicTitle`, and `savedState`).
- **Staggered launch**: Launch restored tabs sequentially with a ~250ms delay between creations to avoid ConPTY/CPU spikes when opening 10+ terminals at once, and restore focus to `TabOverviewTabComponent` if the user triggered restore from a pinned Overview tab.

## 3. Frameless Overlay Header Safe Area & Mode Parity
- Keep core workspace actions (`Save` / `Restore`) available in both Overlay (`Ctrl+Shift+O`) and Pinned Tab modes so cold-start recovery from an empty window works in one step.
- In Electron frameless fullscreen overlays, keep header controls out of the top-right corner where OS window controls (`— □ ×`) live. Place left-aligned workspace controls and overlay controls together separated by a subtle `1px` vertical divider (`Tab Overview  N tabs  [Save] [Restore]  |  [Pin] [Esc]`), and render transient status text after the action group so status updates never shift buttons.

## 4. Popover Keyboard Isolation in Global-Shortcut Overlays
- When an overlay registers a `window` `keydown` listener with `{ capture: true }`, short-circuit grid navigation and destructive shortcuts (`Enter`, arrows, `1`–`9`, `Delete`/`Backspace`) whenever an inline popover is open—intercepting only `Escape` to close the popover without dismissing the overlay.
