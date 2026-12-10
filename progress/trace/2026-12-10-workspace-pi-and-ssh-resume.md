# 2026-12-10: Workspace `pi` & SSH Auto-Resume Evolution

## 1. Workspace Snapshot Missing `pi` Sessions (`tabby-tab-overview` `6e87073`)
- **Symptom**: Restoring `20261202-162233-b81d.json` recreated tabs whose titles showed `π - bot` / `π - f_engine`, but `piSessionCount` was `0`, `hasPiSession` was `false`, `piSessions` was `[]`, and no `piResume` existed in the recovery tokens.
- **Root Cause**:
  - `tabby-pi-companion` (`PiResumeStore.patchTabRecovery`) only attaches `piResume` when `options?.includeState` is `true` (so `duplicateTab` with `includeState: false` does not clone active sessions).
  - `WorkspaceService.saveWorkspace()` and `WorkspaceService.restoreWorkspace()` in `src/workspaces.ts` called `tabRecovery.getFullRecoveryToken(tab)` without `{ includeState: true }`, omitting `piResume` during both snapshot save and restore-time deduplication.
- **Secondary Pitfall & Fix**:
  - Passing `{ includeState: true }` also causes `tabby-terminal` to include `savedState` (xterm scrollback dump) in tokens, which bloats snapshot JSON and breaks `computeTokenFingerprint()` deduplication for non-`pi` tabs.
  - Added `'savedState'` to `VOLATILE_TOKEN_KEYS`, added recursive `stripSavedState()` before saving snapshots in `saveWorkspace()`, and passed `{ includeState: true }` in both `saveWorkspace()` and `restoreWorkspace()`.
  - Built and deployed `tabby-tab-overview@0.1.0` via `npm run deploy`.

## 2. SSH + Remote `cwd` + Nested `pi` Auto-Resume & Smart Duplicate (`tabby-pi-companion` `5a11230`)
- **Symptom**: Opening a local WSL shell and running `ssh m106` (macOS/zsh) only restored the local shell directory on recovery, losing both the SSH connection / remote working directory and any remote `pi` session.
- **Changes**:
  - Created `shell/tabby-ssh-integration.sh` (bash & zsh compatible, activated only when `TABBY_PI_COMPANION=1` or `LC_TABBY_PI_COMPANION=1` and outside `tmux`/`screen`):
    - Wraps interactive `ssh` invocations (skipping non-interactive commands/flags such as `ssh host cmd`, `-N`, `-G`, `-O`, `-W`), emitting ConPTY-safe OSC `0` `__TABBY_SSH__:push:<b64>` with `localCwd` and `args`, forwarding `LC_TABBY_PI_COMPANION=1` via `-o SendEnv=LC_TABBY_PI_COMPANION`, and emitting `__TABBY_SSH__:pop` on exit.
    - Tracks remote working directory changes inside SSH sessions (`SSH_CONNECTION`) via `precmd` (zsh) / `PROMPT_COMMAND` (bash), emitting `__TABBY_SSH__:cwd:<b64>`.
  - Updated `pi-extension/tabby-resume.ts` to activate on either `TABBY_PI_COMPANION=1` or `LC_TABBY_PI_COMPANION=1`.
  - Updated `src/resume.ts` (`PiResumeStore`, `PiResumeTerminalDecorator`, `buildResumeCommand`, `buildLaunchCommand`) to track multi-hop `SshResumeState` stacks, persist `sshResume` when `includeState: true`, and reconstruct nested `cd` → `command ssh -t` → `exec "${SHELL:-/bin/bash}" -lic ...` commands (preserving interactive login `PATH`, restoring remote `cwd` even without `pi`, and dropping cleanly into an interactive login shell + `pop`/`clear` OSC on exit).
  - Updated `src/duplicatePi.ts` so `Ctrl-Shift-D` and the tab context menu support **Duplicate with pi** over SSH as well as **Duplicate SSH** (plain SSH at remote `cwd`).
- **Deployment**:
  - Deployed `tabby-pi-companion@0.1.0` locally (Tabby plugin, `~/.pi/agent/extensions/tabby-resume.ts`, `~/.pi/agent/tabby-ssh-integration.sh`, and WSL `~/.bashrc`).
  - Deployed `tabby-resume.ts`, `tabby-ssh-integration.sh`, and `~/.zshrc` hook to remote `m106` (macOS).
