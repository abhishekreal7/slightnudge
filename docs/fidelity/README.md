# Current SlightNudge website and editor audit

**Verdict:** The current full-page editor does render at the browser's native width in the sampled cases. The public website and playground have confirmed usability defects. The audit has not certified the editor across all advertised operations.

**Target:** `feat/visual-studio-framer` at `cde690b7084f315235e3b46735fd420fd85180ac`, plus a 57-file SHA-256 overlay of the current working files. This deliberately captures the current website, the present Apex Studio fixture and the current interface. The old checkout and live server were excluded. [Exact manifest](evidence/manifest.json)

| Priority | Finding |
|---|---|
| 1 | Guide and Pricing overflow by 41 px at 768 CSS px. Reproduced in two Chromium contexts. NEW-001 |
| 2 | Full view follows real viewport width and native CSS breakpoints at 390, 768 and 1440 px without editor scaling. |
| 3 | Full still exposes a Canvas zoom selector, although the full canvas does not mount the scaling stage. NEW-002 |
| 4 | A selected feature heading changed from 20 to 30 px in draft and after Save/reload, then returned to 20 px after Undo. Source was unchanged in draft, Save changed exactly one token, and Undo restored the original bytes. |
| 5 | Two browser attempts did not complete Preview, including one observed aborted request. A warmed retry completed. The cause and reliability rate are unverified. |
| 6 | The computed styles matched between Preview and Save. The screenshots had a 4 px scroll mismatch. A simple aligned pixel comparison still exceeded tolerance, so pixel fidelity remains open. |
| 7 | Independent Babel-to-instrumented DOM checks found zero wrong targets and zero layer mismatches in 300 seeded static cases. Portals, repeated instances and HMR identity are out of that sample. |
| 8 | Gesture admission can cancel silently and avoids an unsafe write. The previous popup is absent. NEW-004 |
| 9 | The homepage, workspace, editor and return links worked. The Apex sample still has six unresolved fragment links. NEW-005 |
| 10 | Assets cards show a plus with no action handler. NEW-003 |

[Confirmed defects](defects.md) · [Coverage ledger](coverage-ledger.md) · [Release gates](release-gates.md) · [Decisions](decision-table.md)

## What I did NOT verify

All operation and context combinations, 300 real-project Apply/Undo replays across five repositories, full CSS provenance, portal and HMR identity, concurrent browser writes, restart/crash recovery, accessibility across the whole product, and performance budgets remain open. This audit wrote only evidence and tooling. The main fixture and legacy audit documentation changed independently during the run. The report applies to the fixed snapshot, not those later worktree changes. See [resume state](STATE.md) and [closeout](evidence/closeout.txt).
