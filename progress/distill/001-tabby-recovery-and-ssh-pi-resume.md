# 001: Tabby Recovery Token Contract & Cross-SSH `pi` Resume

## 1. Recovery Token Contract (`includeState`)
- `TabRecoveryService.getFullRecoveryToken(tab, options)` has two distinct semantics in the `tabby-tab-overview` + `tabby-pi-companion` setup:
  - `{ includeState: true }`: used by Tabby auto-recovery and workspace snapshot save/dedup (`WorkspaceService`). Causes `PiResumeStore` to attach `piResume` and `sshResume`.
  - `{ includeState: false }` (or omitted): used by `duplicateTab`, attaching `piLaunch` only when explicitly requested via `markForDuplicateLaunch`.
- Always pass `{ includeState: true }` in both snapshot **save** and **restore-time open-tab inspection**, otherwise `piSessions` / `sshResume` persistence and deduplication silently miss active sessions.

## 2. Scrollback Stripping Invariant (`savedState`)
- Passing `{ includeState: true }` causes `tabby-terminal` to serialize xterm scrollback into `token.savedState`.
- In `tabby-tab-overview` (`src/workspaces.ts`), always:
  1. Keep `'savedState'` in `VOLATILE_TOKEN_KEYS` so `computeTokenFingerprint()` ignores volatile terminal buffers during non-`pi` tab deduplication.
  2. Strip `savedState` recursively (`stripSavedState()`) before writing workspace snapshot JSON so snapshots remain compact and restored tabs do not replay stale terminal output before running `pi --session`.

## 3. ConPTY-Safe OSC & Cross-SSH Signaling
- Windows ConPTY strips custom OSC codes (e.g. `7770`), so terminal-to-plugin signals use OSC `0` payloads (`__PI_RESUME__:...` and `__TABBY_SSH__:...`) intercepted by `xterm.parser.registerOscHandler(0, ...)` before touching tab titles.
- **Local/WSL activation marker (`TABBY_PI_COMPANION` + `WSLENV`)**: Tabby sets `TERM_PROGRAM=Tabby` on Windows local PTYs but does not forward it via `WSLENV`, so WSL guest shells cannot rely on `TERM_PROGRAM`. `tabby-pi-companion` wraps `tabby-local`'s `PTYInterface.spawn` to inject `TABBY_PI_COMPANION=1` and append `TABBY_PI_COMPANION/u` to `WSLENV` (case-insensitive key lookup, deduplicated, non-mutating) when `autoResume !== false`.
- **Extension gating rule**: `tabby-resume.ts` activates only when `TABBY_PI_COMPANION === "1"` (and neither `TMUX` nor `STY` is set), making it a complete no-op outside Tabby (e.g., Windows Terminal, VS Code, tmux/screen, or Tabby without the plugin). Avoid blacklisting `WT_SESSION`, as Tabby launched from Windows Terminal inherits it.
- OpenSSH servers commonly allow `AcceptEnv LANG LC_*` by default; passing `LC_TABBY_PI_COMPANION=1` with `-o SendEnv=LC_TABBY_PI_COMPANION` propagates activation across SSH hops without modifying remote `sshd_config`.
- Restoring remote SSH + `pi` via `ssh -t` + `exec "${SHELL:-/bin/bash}" -lic '...'` avoids fragile sleep timers, survives password/auth prompts, loads login + interactive `PATH` (e.g., macOS `~/.zprofile` + `~/.zshrc`), and ends with `; exec "${SHELL:-/bin/bash}" -l` + `pop`/`clear` OSC so exiting `pi` or inner SSH hops returns cleanly to the parent shell and updates stack state.

## 4. WSL Build/Deploy Toolchain Gotcha
- In WSL, `npm` on the default `PATH` can resolve to Windows Node.js while `node_modules/.bin/webpack` contains Linux symlinks. Run builds and deploys using Linux nvm Node:
  ```bash
  PATH="$HOME/.nvm/versions/node/v22.22.1/bin:$PATH" npm run deploy
  ```
