# SlightNudge Invariant Sweep State

- **Active branch**: `feat/sweep-latest`
- **Worktree**: `C:\dev\vibecheck\scratch\sweep-latest`
- **Base commit**: `cde690b` (`feat/visual-studio-framer`) + clean snapshot of working tree (`5d994f6`)

## Progress
- **Done**:
  - Cleanly branched `C:\dev\vibecheck\scratch\sweep-latest` (`feat/sweep-latest`) from `feat/visual-studio-framer` + latest working tree (`5d994f6`), keeping main `C:\dev\vibecheck` untouched.
  - Restored SlightNudge `/icon.svg` logo + brand link in `windowMode` topbar and wired vertical press-up/down text-size scrubbing (`textSizeCenterZone` + `startFontSizeScrub`) (`a586fc1`).
  - Part 1 (`2df906f`): Authored 50 numbered invariants (`INV-01`..`INV-50`) across 7 families in [docs/editor/invariants.md](file:///C:/dev/vibecheck/scratch/sweep-latest/docs/editor/invariants.md).
  - Part 2 (`ed19e0a`): Built [lib/editor/capabilities.ts](file:///C:/dev/vibecheck/scratch/sweep-latest/lib/editor/capabilities.ts) (`capabilitiesFor`), migrated overlay/toolbar/inspector/docks onto it, and added 87 table-driven tests (`test/capabilities.test.ts`) + 14 static enforcement assertions (`test/static-capability-enforcement.test.ts`).
  - Part 3 (`c83810f`..`ce9a78f`): Built [tools/sweep/sweep-harness.ts](file:///C:/dev/vibecheck/scratch/sweep-latest/tools/sweep/sweep-harness.ts) (`npm run sweep`, `npm run sweep:quick`) and captured baseline quick sweep counts.
- **In Progress**:
  - Part 4: Working through all 16 failure clusters in order of count and severity with regression tests first (`red -> green`).
- **Next**:
  - Re-run `npm run sweep:quick` after each batch, then full `npm run sweep`.
  - Part 5: Visual consistency gate (tokens, computed-style audit, PNG baselines, contact sheet).
  - Part 6: Release gate (tsc, production build, full battery, full sweep, prod E2E smoke) & final closeout.

## Sweep Counts per Run
| Run | Scope | Elements | Checks | Total Failures | Clusters | Breakdown (S/H/O/C/W/V/A) | Notes |
|---|---|---|---|---|---|---|---|
| Baseline (Quick, `ce9a78f`) | `saas-sample`, `m0-control-lab`, `m0-overfit-lab`, `editor-fixture-1`, `/fixtures/1`, `/`, `/pricing`, `/workspace` | 653 | 2545 | 540 | 16 | 23 / 208 / 293 / 16 / 0 / 0 / 0 | `handlesEsc=14`, `edits=30(ok=0,refused=20)`, `controls=11`; top clusters: `INV-22` (184), `INV-24` (104), `INV-15` (66), `INV-17` (65), `INV-11` (55) |

## Baseline Cluster Queue (`ce9a78f`)
1. `INV-22::overlays.dark-guide-lines` (184, critical) — `.sn-drop-line.is-invalid` (`#71717a`)
2. `INV-01::selection.box-missing` (5, critical) — `/fixtures/1` legacy overlay missing `[data-sn-selection-box="true"]`
3. `INV-09::handles.text-mismatch` (1, critical) — `<h1>` rendered `[]` instead of `[e, w]`
4. `INV-24::overlays.move-grip-on-outline` (104, high) — `.moveAnchor` sits on `top: 0` outline
5. `INV-15::handles.idle-halo` (66, high) — `.handleDot` renders idle `box-shadow` halo
6. `INV-17::handles.move-grip-overlap` (65, high) — `.moveAnchor` overlaps `'n'` handle
7. `INV-11::handles.full-width-section-mismatch` (55, high) — `<section>`/`<nav>` rendered `[]` instead of `[s]`
8. `INV-08::selection.encloses-sibling` (14, high) — inspect sibling overlap / padding rules
9. `INV-28::controls.preview-did-not-stage-or-refuse` (9, high) — `padding`/`Corner Radius`/`Shadow preset`
10. `INV-28::controls.disabled-no-reason` (6, high) — disabled `<select>` missing `title`/reason
11. `INV-21::overlays.escape-strands-left-dock` (5, high) — `LeftToolDock` hides rail on `Escape`
12. `INV-18::handles.short-edge-not-suppressed` (4, high) — `<40px` height rendered `e`/`w` handles
13. `INV-04::selection.stale-after-scroll` (2, high) — cross-origin scroll 150ms debounce + scale offset
14. `INV-06::selection.layers-canvas-mismatch` (2, high) — canvas click mismatch on `m0-control-lab`
15. `INV-32::controls.preview-400.shadow-preset` (1, high) — HTTP 400 on `Shadow preset`
16. `INV-12::handles.container-mismatch` (17, medium) — `<a>`/`<section>` handles mismatch/missing

## Resume Commands
```powershell
Set-Location C:\dev\vibecheck\scratch\sweep-latest
npx tsc --noEmit
npx tsx test/capabilities.test.ts
npx tsx --test test/static-capability-enforcement.test.ts
npm run sweep:quick
```
