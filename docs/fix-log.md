# Fidelity fix log

| Fix | Commit | Regression and result |
|---|---|---|
| F1 | 51690eb | fidelity-dimensions.test.ts failed on identical state reference before the guard and passed after. geometry-ui-integration.test.ts (12) and studio-recovery.test.ts passed. Follow-up commits resolved readiness and all six Chromium replays passed. |
| F2 | d246ac9 | fidelity-max-width.test.ts failed on the redundant Size control and passed with Constraints only. responsive-scopes.test.ts and appearance-layout.test.ts passed. The browser fixture also verified exact base and md tokens and computed widths through Save and reload. |
| F3 | ebacd08 | fidelity-draft-status.test.ts failed on the clean copy and passed all status cases after the fix. continuous-draft.test.ts passed. Kept the existing pending count and write/recovery semantics. |
| F4 | a52ca35 | fidelity-class-spans.test.ts failed on whitespace normalization and passed replacement, append, effects removal, inverse and no-op. Appearance, responsive scope, isolation and token Undo suites passed. Refuse JS-escaped spellings that lack a direct token span. |
| F5 | 72e2610 | fidelity-href.test.ts failed on initializer rewrite then passed all literal forms, exact inverse, escaping and rel ownership. Component actions, bridge and button suites passed. Explicit rel=opener refuses, and only the marked generated rel can be removed. |
| F6 | 1843874 | fidelity-cascade.test.ts failed on equal-specificity CSS before the fix and passed equal/higher/important/inline refusals and valid acceptance. Runtime ownership and source-rendered bridge tests passed. Unlayered draft CSS yields to authored order. |
| F7 | 90f3ee1 | Non-draft BOM preview failed 400 before and passed with exact Save/Undo afterward. Baseline accessibility wiring and Tailwind 3 and responsive suites passed. Kept webpack parser change scoped to the verifier. The production build compiled without verifier warnings. Default and selected editor axe scans reported zero serious or critical violations. |
| F8 | 5437751 | Missing handoff regression failed; 52 layout and gesture cases, geometry intent (69), geometry integration (12), and container-move passed. Reorder engine assertions passed. Legacy preview validation failed at the baseline missing-session-token status assertion. The real-project browser gesture matrix remains open. |
| F9 | cf5cf51 | fidelity-zoom.test.ts failed 2 versus 4, then passed. Geometry, Apply review race and source-operation locking suites passed. The follow-up browser test verified handles at 300% and 400%, ordered stale saves and overlapping saves from two tabs. |
| F10 | 08d5e39 | fidelity-honesty.test.ts failed on missing Beta metadata then passed five metadata cases and legacy UI checks. Existing compatibility suite passed. Project capability flags are unchanged. |
| F1 follow-up | 1ed062e | The first guard did not stop the Full view browser loop. Removing the render-driven effect eliminated the repeated warnings. The remaining readiness stall required the bridge acknowledgement follow-up. |
| Browser follow-up | ab9b9a9 | The bridge readiness regression timed out before the fix and passed afterward. Delay acknowledgement until setup succeeds and keep origin/session checks. Keep Saving tied to Apply, drop unverified keyboard resize state, and darken two remaining axe text colors. |
| F3 follow-up | f30502e | Removed a false Saved badge after queued previews. The badge regression failed before the change and passed with draft-status and client-queue suites. Browser tests identify the exact style preview response and warm the read-only route paths. |
| F8 follow-up | 39f1a84 | Verify final rendered width before retaining a resize draft and supply the copyable prompt on bridge and engine refusals. Cascade checks use final values when CSS transitions are still running. The browser scope test checked exact base and md file bytes and computed widths after reload. |
| Verification follow-up | d5b4c97 | Gesture tests check exact source proposals or copyable refusal content. Handoffs include direction and wrapping where applicable. The typed cascade probe and nine related bridge/HMR regression suites passed. Browser concurrency and high-zoom hit areas passed. Disposable copies skip environment files and developer history. |

## Implementation decisions

- F1 measures the project on bridge events and keeps the existing state object for identical dimensions. The handshake checks source, session and generation and retries until the instrumented document is ready.
- F2 retains the existing Constraints control and responsive state bindings. Maximum width uses one source-edit path.
- F3 shows Save confirmation only after the write succeeds, then returns to the idle label. Preview, memory-only and uncertain operations have their own feedback.
- F4 changes only the affected token spans. It refuses a JavaScript escape mapping that cannot be edited as a direct token span.
- F5 preserves authored attributes. It refuses explicit `rel=opener` for a new tab and removes only a `rel` attribute marked as generated by the editor.
- F6 defers to the project's cascade and checks the intended computed values. It reports the overridden property and drops the proposed preview when verification fails.
- F7 keeps the production editing guard and limits the webpack parser setting to the verifier module. Layer nesting remains accessible without nested interactive elements.
- F8 conservatively refuses unresolved source mappings, coordinate-distorting transforms and unsafe drag translations. A verified width or node arrangement proceeds through the existing engine and bridge.
- F9 caps zoom at 400% and keeps handle hit areas sized in screen pixels. Conflict handling continues to use the existing file locks and write-time comparison.
- F10 removes the inert Pages button, narrows legacy Media copy to the handler's read-only behavior and leaves Beta project types available with an explicit support limit.

## Final validation

The batch started from `b72ad9d2f89cf82382a8d583500a5c0d1679dc90` on `fix/fidelity-batch` in `C:\dev\vibecheck\scratch\fix-fidelity`. The implementation and verification helper changes are confined to this worktree. Audit inputs and raw logs are retained locally as untracked references.

- TypeScript passed with `tsc --noEmit --incremental false`. The disposable production build rendered 46 of 46 static pages without the audited Tailwind verifier warning. The test copy substitutes font responses and disables Next's unrelated upgrade prompt.
- Production editing smoke reached Preview and received HTTP 501 from the existing local-editing guard. The three production Save and Undo cycles are blocked at Preview. The development browser replay exercises the editing path. See `fidelity-production-release.log` and `proxy.ts`.
- The final engine and regression battery ran 64 suites. 61 passed. `apply-outcome` and `imported-draft` reproduced the baseline missing test repository registry. `move-css-compatibility` reproduced its baseline assertion failure. The separate targeted `reorder-safety` run reproduced the baseline missing-session-token status failure. Eight additional bridge and HMR suites passed, along with focused reruns of the cascade and source bridge suites. See `fidelity-final-suite.log`, `fidelity-final-extra-suite.log` and `fidelity-final-bridge-suite.log`.
- All eight real Undo process-exit cases passed, including receipts, outside edits and conflict refusal. The receipt model ran 500 cases and 2,383 commands. See `fidelity-final-undo-recovery.log` and `fidelity-protected-session-model.log`.
- All 311 previously verified source edits passed exact Apply and Undo on the five pinned repositories. The replay covered 90 `tailwind-nextjs-starter-blog` edits, 62 `Next-js-Boilerplate` edits, 90 `taxonomy` edits, 59 `precedent` edits and 10 `commerce` edits. See `fidelity-corpus-replay-retry.log`.
- The static mapping rerun found zero wrong targets and layer mismatches in 300 cases. The 60 geometry measurements had a maximum error of 0.02161 CSS px. See `instrumented-identity.json` and `fidelity-protected-geometry-contexts.log`.
- Chromium verified exact base and configured `md` Maximum width tokens, 448 px and 576 px respectively, through Save and a clean reload. Both axe scans reported zero violations in the tested editor document. See `fidelity-scope-exact.log` and `fidelity-axe-green.log`.
- All six development Chromium replays of seed 20261120 completed the 25 commands, three each in Full and Fit. Every run passed the 10-second readiness assertion after immediate reload, restored exact fixture bytes, observed zero React maximum-update-depth warnings and issued no new write requests after Undo. Chromium logged generic page `Event` errors during the run. See `fidelity-undo-reload-final.log`.
- The protected heading fixture reached 36 px in draft and after Save and reload with identical heading screenshots. Saved Undo restored the original source, computed font size and screenshot. The real authored paragraph font-size rule refused a second edit, kept its styles and preserved the pending heading draft. See `fidelity-heading-protected.log`.
- Pointer cancellation left source unchanged and Save disabled for move and resize. The external file change survived HMR with the original target selected and remained byte-exact after an owned server restart. The first restart had a Chromium navigation interruption. The retry warmed the restarted editor route and checked readiness and the exact external source on the same tab. See `fidelity-restart-result/checks.json` and `fidelity-restart-retry-result/checks.json`.

## Release gates

The states below apply to the complete populations specified in `docs/fidelity/release-gates.md`.

| Gate | State | Verification on this branch and remaining coverage |
|---|---|---|
| Admissibility | Open | Verified the specified cascade refusals, absence of writes on refusal and 52 classifier cases. The full advertised operation-by-context browser matrix remains open. |
| Identity | Open | 300 static identity cases passed. Real-project portals and identity across HMR remain open. |
| Preview fidelity | Open | The heading pixels and computed font size matched between preview and clean reload. The scoped Maximum width browser regression passed. Full operation coverage and the guarded production Save/Undo smoke remain open. |
| Locality and scope | Open | Exact class spans, href forms, BOM and the browser base/`md` source and computed width checks passed. Operation-by-context locality and reflow verification remain open. |
| Exact inverse and Undo | Open | The class-span and href inverse tests and eight Undo process-exit cases passed. Exact inverse and render restoration across all supported operations remain open. |
| Repeatability | Open | The unchanged-value and responsive-scope tests passed. Independence across all advertised operation pairs remains open. |
| Real source corpus | Pass | All 311 previously verified edits replayed with exact Apply and Undo across the five pinned repositories. |
| Reload and restart | Open | Six seeded Full/Fit replays, the protected one-change Save and Undo and external edit through HMR and restart passed. Broader seeded recovery coverage remains open. |
| Conflicts and crash | Pass | Eight real Undo process-exit cases and isolated same-file FIFO passed. Chromium verified ordered stale saves and overlapping saves from two tabs. The losing tab showed a conflict and the file contained exactly the winning revision. |
| Geometry and authoring | Open | The 60 geometry cases passed. All 52 classifier cases produced exact source proposals or copyable refusals. Measured handles passed at 300% and 400%. Exact committed gestures in every real-project layout remain open. |
| Accessible state | Open | Default and selected axe scans, audited labels and the status model passed. Keyboard paths and value announcements for all actionable controls remain open. |
| Performance | Open | The implementation-only brief excludes a new performance study. |

## Disposable resources

All 30 owned Next.js server process IDs were gone at verification. The browser workspaces below are under `C:\Users\abhis\AppData\Local\Temp`. One failed startup left its workspace folder in place. Automatic command review rejected the targeted removal of that folder.

| Temporary workspace | Loopback port | Process IDs | Verified cleanup |
|---|---:|---|---|
| `sn-fidelity-fix-34a64144-92c6-4621-82ad-6f6ed24fa134` | 54001 | 15664 | Server stopped. Folder removed. |
| `sn-fidelity-fix-ef59791e-2f7e-4686-9c7b-8e71727f59a5` | 54001 | 2256 | Server stopped. Folder removed. |
| `sn-fidelity-fix-f1463a54-9ab6-4699-aeac-9ad8860abe45` | 54001 | 12764 | Server stopped. Folder removed. |
| `sn-fidelity-fix-a1ae0ddc-85ed-42b3-b560-27e2501c450c` | 54001 | 20068 | Server stopped. Folder removed. |
| `sn-fidelity-fix-5c55408b-7922-4fe1-b990-4208e302516f` | 54000 | 38512 | Server stopped. Folder removed. |
| `sn-fidelity-fix-0aa7fd2c-677c-4480-b300-0c97f30e2566` | 54000 | 29072 | Server stopped. Folder removed. |
| `sn-fidelity-fix-af97520c-6afc-43ee-aede-71e0ea50c950` | 54000 | 35428 | Server stopped. Folder removed. |
| `sn-fidelity-fix-ec6f58f2-2b26-4489-a8c6-26255a688b05` | 54001 | 36496 | Server stopped. Folder removed. |
| `sn-fidelity-fix-d0c16949-62d6-401b-a27b-fd2e5918fd5e` | 54001 | 39736 | Server stopped. Folder removed. |
| `sn-fidelity-fix-c7895f08-3573-4018-81c9-692b13efb326` | 54000 | 15168 | Server stopped. Folder removed. |
| `sn-fidelity-fix-7b8efab7-fd6f-46b2-8381-70c07898968e` | 54000 | 33552 | Server stopped. Folder removed. |
| `sn-fidelity-fix-6ef41b93-4e47-4f18-8f98-8345edc72d77` | 54000 | 6484 | Server stopped. Folder removed. |
| `sn-fidelity-fix-fc9c161d-82ab-46ad-b91c-feab8224c5a6` | 54000 | 31440 | Server stopped. Folder removed. |
| `sn-fidelity-fix-c83dd8c3-5d0e-4448-a104-ab93d39a6658` | 54000 | 23844 | Server stopped. Folder removed. |
| `sn-fidelity-fix-db69355b-40c1-4229-9b49-c267334d04f1` | 54000 | 22632 | Server stopped. Folder remains. |
| `sn-fidelity-fix-1ac5748f-9c88-482d-9304-03594aac8535` | 54001 | 44316 | Server stopped. Folder removed. |
| `sn-fidelity-fix-62aa257c-8326-49dc-831d-1b265186c7a0` | 54100 | 26524 | Server stopped. Folder removed. |
| `sn-fidelity-fix-36eabf97-3aa0-4744-b954-a9aa9e92a253` | 54100 | 6148 | Server stopped. Folder removed. |
| `sn-fidelity-fix-d389b0bb-94d9-47f8-b0cd-9a6a46d43705` | 54100 | 9512 | Server stopped. Folder removed. |
| `sn-fidelity-fix-9c486c47-99a7-4bc0-bedd-7061648ddcd9` | 54100 | 46004 | Server stopped. Folder removed. |
| `slightnudge-fidelity-e5fUmj` | 49675 | 17028, 22308 | Server stopped. Folder removed. |
| `slightnudge-fidelity-dubOdk` | 57714 | 36612, 12572 | Server stopped. Folder removed. |
| `sn-fidelity-fix-bd4dc2ac-30cf-420d-a4b9-e6c6fdf705c2` | 54001 | 30624 | Server stopped. Folder removed. |
| `sn-fidelity-fix-b079f832-a1b2-42dc-8b4b-773c26bee49b` | 54000 | 17604 | Server stopped. Folder removed. |
| `sn-fidelity-fix-3caa1e30-ef3a-4087-9724-0cd11c24125c` | 54002 | 38852 | Server stopped. Folder removed. |
| `sn-fidelity-fix-16ab54fa-efba-45b4-8d41-de6f7eda9c53` | 54001 | 31448 | Server stopped. Folder removed. |
| `sn-fidelity-fix-68c42fd3-79ea-4c22-bf32-3515cf28e67f` | 54000 | 17952 | Server stopped. Folder removed. |
| `sn-fidelity-fix-8da6ec93-27d3-43f4-bb55-8f28c55e6af3` | 54000 | 42096 | Server stopped. Folder removed. |

The pre-existing engine tests left six disposable fixture directories in the same temporary location. They contain test output from `component-ownership` (`sn-component-owner-C6hJJS`), `component-props` (`sn-component-props-XrCs6Z`), `icon-properties` (`sn-icon-properties-pwqSR5`), `icon-replacement` (`sn-icon-replacement-tD8ECG`), `multi-file-crash` (`sn-group-crash-pJk8QB`) and `multi-file-group` (`sn-multi-file-FmqINI`).

Both pinned-corpus replay folders, `sn-fidelity-replay-C3f4DE` and `sn-fidelity-replay-gmwrdn`, were removed by the replay runner. The first attempt needed a compiler setup correction. The second completed all 311 cases.
