# SlightNudge Invariant Sweep State

- **Active branch**: `feat/sweep-latest`
- **Worktree**: `C:\dev\vibecheck\scratch\sweep-latest`
- **Base commit**: `cde690b` (`feat/visual-studio-framer`) + clean snapshot of latest working tree (`5d994f6`)
- **Merge status**: **NOT merged** into `feat/visual-studio-framer` (`C:\dev\vibecheck` and port `3000` remain untouched).

## Progress
- **Done**:
  - Cleanly branched `C:\dev\vibecheck\scratch\sweep-latest` (`feat/sweep-latest`) from `feat/visual-studio-framer` + latest working tree (`5d994f6`).
  - Restored SlightNudge `/icon.svg` logo + brand link in `windowMode` topbar and wired vertical press-up/down text-size scrubbing (`a586fc1`).
  - Part 1 (`2df906f`): Authored 50 numbered invariants (`INV-01`..`INV-50`) across 7 families in [docs/editor/invariants.md](file:///C:/dev/vibecheck/scratch/sweep-latest/docs/editor/invariants.md).
  - Part 2 (`ed19e0a`): Built [lib/editor/capabilities.ts](file:///C:/dev/vibecheck/scratch/sweep-latest/lib/editor/capabilities.ts) (`capabilitiesFor`), migrated overlay/toolbar/inspector/docks onto it, and added table-driven + static enforcement tests.
  - Part 3 (`c83810f`..`ce9a78f`): Built [tools/sweep/sweep-harness.ts](file:///C:/dev/vibecheck/scratch/sweep-latest/tools/sweep/sweep-harness.ts) (`npm run sweep`, `npm run sweep:quick`) and recorded baseline quick-sweep failures (540 failures across 16 clusters).
  - Part 4 (`bc35ed4`..`391501e`): Eliminated all 16 baseline clusters and protected fidelity regressions (`SWEEP(quick)` -> 0 failures).
  - Part 5 (`a468015`): Added design tokens (`--sn-overlay-*`, `--sn-dock-*`), fixed `.aspectLockBadge` collision and dock panel radius parity, and passed [tools/sweep/visual-consistency-gate.ts](file:///C:/dev/vibecheck/scratch/sweep-latest/tools/sweep/visual-consistency-gate.ts) (`tokenFailures=0`, `baselines=8`, `failedScreens=0`).
  - Part 6 (`3b2312c`..`ef20975`): Fixed horizontal explicit-width resize targeting (`w-[240px]`), built & passed [tools/sweep/production-smoke.ts](file:///C:/dev/vibecheck/scratch/sweep-latest/tools/sweep/production-smoke.ts) (`PROD_SMOKE_PASS`), raised `checkApplyOutcomeAPI` timeout (`15000ms`), preserved responsive margins in `applyMarginInline`, fixed root full-width `<div>` `[s]` handle archetype, forwarded `data-sn-id`, keyed `selectionBoxRef` by `geometry.key`, and passed full `npm run sweep` (`elements=1274`, `checks=19633`, `edits=152`, `failures=0`, `clusters=0`).

## Sweep Counts per Run
| Run | Scope | Elements | Checks | Total Failures | Clusters | Breakdown (S/H/O/C/W/V/A) | Notes |
|---|---|---|---|---|---|---|---|
| Baseline (Quick, `ce9a78f`) | `saas-sample`, `m0-control-lab`, `m0-overfit-lab`, `editor-fixture-1`, `/fixtures/1`, `/`, `/pricing`, `/workspace` | 653 | 2545 | 540 | 16 | 23 / 208 / 293 / 16 / 0 / 0 / 0 | `handlesEsc=14`, `edits=30(ok=0,refused=20)`, `controls=11`; top clusters: `INV-22` (184), `INV-24` (104), `INV-15` (66), `INV-17` (65), `INV-11` (55) |
| Post-Stage-C Budget Quick (`54a2850`) | Quick targets | 653 | 2609 | 0 | 0 | 0 / 0 / 0 / 0 / 0 / 0 / 0 | `handlesEsc=31`, `edits=30(ok=1,undoExact=1)`, `controls=9`, `duration=381.4s` |
| **Final Gate (Full, `ef20975`)** | All 21 targets: `saas-sample`, `m0-control-lab`, `m0-overfit-lab`, `editor-fixture-1..5`, `legacy:/fixtures/1..5`, `app:/..` | **1274** | **19633** | **0** | **0** | **0 / 0 / 0 / 0 / 0 / 0 / 0** | `handlesEsc=51`, `edits=152(ok=7,refused=145,undoExact=7)`, `controls=11`, `duration=1132.7s` |

## Fixed Clusters & Root Causes
1. **Baseline Overlays/Handles (`bc35ed4`, `74c53ee`)**: Replaced dark `.sn-drop-line.is-invalid` (`INV-22`), removed idle handle `box-shadow` halos (`INV-15`), cleared `.moveAnchor` from outline & `'n'` handle (`INV-17`/`INV-24`), computed stage zoom for `<40px` edge suppression (`INV-18`), removed scroll sync lag & normalized iframe offset (`INV-04`/`INV-07`), unified legacy `SlightNudgeOverlay` handles (`INV-01`/`INV-14`), and kept Left dock rail recoverable on `Escape` (`INV-21`).
2. **Baseline Inspector/Controls/Fidelity (`a8bf36b`, `21cb5f9`, `b0bd525`, `06e0b93`)**: Added accessible names & plain disabled reasons on all buttons/selects (`INV-28`/`INV-32`/`INV-47`), restored `EditorSectionBoundary`, cascade order, lazy dimensions, `draftStatusLabel`, and single max-width control.
3. **Part 5 Visual Tokens & Baselines (`a468015`)**: Added `--sn-overlay-*` and `--sn-dock-*` CSS tokens, matched right/left dock corner radius (`16px`), relocated `.aspectLockBadge`, and generated 8 PNG baselines + contact sheet with `tokenFailures=0`.
4. **Part 6 Full-Width Resize & Recovery & Fixture Edge Cases (`3b2312c`..`ef20975`)**:
   - Fixed horizontal resize on fixed-width `w-*` elements (`ast-nudger.ts`, `direct-manipulation-engine.ts`, `EditorWorkspace.tsx`, `source-canvas-bridge.ts`).
   - Kept pointer drag listeners mounted across re-renders and guarded transient iframe navigation (`8f9ffcf`, `3eaa11f`).
   - Raised `checkApplyOutcomeAPI` timeout (`3000ms` -> `15000ms`) so cold webpack compile on reload never triggers false `APPLY_UNCERTAIN` (`08f6ed5`).
   - Guarded `applyMarginInline` against clobbering responsive `sm:/md:/lg:` margins (`ae6c2a4`).
   - Added `context.viewportWidth` fallback in `capabilitiesFor` for root full-width `<div>` `[s]` archetype & forwarded `data-sn-id` on `EditorWorkspace` (`68f77c2`).
   - Keyed `SourceProjectCanvas` `selectionBoxRef` wrapper with `geometry.key` to eliminate stale inline rect carry-over (`ef20975`).

## Remaining Clusters
- **0 remaining clusters** across the supported matrix (`SWEEP(full)` on `ef20975`: `0` selection, `0` handles, `0` overlays, `0` controls, `0` writes, `0` consistency, `0` accessibility failures; `npm run sweep:visual`: `tokenFailures=0`, `failedScreens=0`; `npm run sweep:smoke`: `PROD_SMOKE_PASS`).

## Verified Checks on Latest Build (`ef20975`)
- `npx tsc --noEmit` -> exit `0`
- `npx tsx --test test/capabilities.test.ts test/static-capability-enforcement.test.ts test/selection-style.test.ts test/sweep-batch1.test.ts test/sweep-batches234.test.ts test/sweep-batch5.test.ts test/sweep-resize-width.test.ts test/sweep-responsive-overlay-margin.test.ts test/visual-consistency-gate.test.ts test/text-size-scrubber.test.ts test/direct-manipulation-math.test.ts test/fidelity-baseline-regressions.test.ts test/fidelity-cascade.test.ts test/fidelity-dimensions.test.ts test/fidelity-draft-status.test.ts test/fidelity-max-width.test.ts` -> **181 passed, 0 failed**
- `npx tsx test/resize-plan.test.ts` -> PASS
- `npm test` (`unit`, `payments`, `security-hardening`, `analytics-funnel`) -> exit `0`
- `npm run build` (`next build --webpack`, 46 routes) -> exit `0`
- `npm run sweep:visual` -> `VISUAL_GATE: tokenFailures=0 baselines=8 failedScreens=0 contactSheet=docs/editor/evidence/screens/contact-sheet.html`
- `npm run sweep:smoke` -> `PROD_SMOKE_PASS: prod200And501=true initialWidth=192px resizedWidth=240px undoHashMatch=true duration=209.8s`
- `npm run sweep` -> `SWEEP(full): elements=1274 checks=19633 handlesEsc=51 edits=152(ok=7,undoExact=7) controls=11 failures=0 clusters=0 duration=1132.7s`

## Cleanup & Recommended Next Step
- **Temp & Process Cleanup**: Verified `$env:TEMP\sn-*` temporary sweep/smoke/visual workspaces removed and zero orphan sweep/visual/smoke `node.exe` processes remain (only the explicitly requested live preview daemon on `127.0.0.1:3001` was started).
- **Recommended Next Step**: Approve merging `feat/sweep-latest` into `feat/visual-studio-framer` in `C:\dev\vibecheck`, removing obsolete earlier worktrees (`scratch/sweep`, `scratch/sweep-2`), and restarting port `3000` on the merged build.
