# SlightNudge Invariant Sweep State

- **Active branch**: `feat/sweep-latest`
- **Worktree**: `C:\dev\vibecheck\scratch\sweep-latest`
- **Base commit**: `cde690b` (`feat/visual-studio-framer`) + clean snapshot of working tree (`5d994f6`)

## Progress
- **Done**:
  - Cleanly branched `C:\dev\vibecheck\scratch\sweep-latest` (`feat/sweep-latest`) from `feat/visual-studio-framer` + latest working tree (`5d994f6`), keeping main `C:\dev\vibecheck` untouched.
  - Restored SlightNudge `/icon.svg` logo + brand link in `windowMode` topbar and wired vertical press-up/down text-size scrubbing (`textSizeCenterZone` + `startFontSizeScrub`) (`a586fc1`).
  - Part 1: Authored 50 numbered invariants across 7 families in `docs/editor/invariants.md`.
- **In Progress**:
  - Part 2: `lib/editor/capabilities.ts` capability model & full migration of `EditorWorkspace`, `RightToolDock`, `FramerControls`, `ConstraintControls`, `LayoutControls`, `SlightNudgeOverlay` + table-driven & static enforcement tests.
- **Next**:
  - Part 3: Port and run Playwright Sweep Harness (`npm run sweep:quick` / `npm run sweep`).
  - Part 4: Fix clusters until zero failures on supported profile.
  - Part 5: Visual consistency gate (tokens, PNG baselines, contact sheet).
  - Part 6: Release gate & final closeout.

## Sweep Counts per Run
| Run | Scope | Checked Elements | Total Failures | Top Clusters | Notes |
|---|---|---|---|---|---|
| Baseline | Pending Part 3 | — | — | — | Harness being ported to `feat/visual-studio-framer` docks |

## Resume Commands
```powershell
Set-Location C:\dev\vibecheck\scratch\sweep-latest
npx tsc --noEmit
npx tsx test/capabilities.test.ts
npx tsx --test test/static-capability-enforcement.test.ts
```
