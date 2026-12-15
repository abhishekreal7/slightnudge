# SlightNudge bug audit

Started December 8, 2026. The audit covers the working tree, including existing local changes. Findings require a reproducible failure before a patch. Authentication, payments, and database migrations receive review findings only.

## Verification baseline

The repository CI runs the TypeScript check, `npm test`, geometry UI integration tests, duplicate/delete/wrap tests, and the offline production build. The standard production build is being checked separately in a disposable snapshot of the working tree. The historical release gate runs committed revisions. Working-tree regression checks use the local source.

## Audit order

| Pass | Directory or core flow | Status |
| --- | --- | --- |
| 1 | Authentication, sessions, and request proxy | First pass recorded |
| 2 | Billing, checkout, and webhooks | First pass recorded |
| 3 | Database access, ownership, and migrations | First pass recorded |
| 4 | Hosted site and audit-run APIs | First pass recorded |
| 5 | Audit worker, browser, and pipeline | Queue review recorded, live execution unverified |
| 6 | Editor API validation and cloud transforms | First pass recorded |
| 7 | Project import, repository storage, and preview adapters | First pass recorded |
| 8 | Editor draft, save, undo, and source mutation | First pass recorded |
| 9 | Preview bridge, selection, and editor geometry | First pass recorded |
| 10 | Editor client state and application pages | First pass recorded |
| 11 | CLI, supporting utilities, and build configuration | First pass recorded |

## 1. Authentication, sessions, and request proxy

Trace the hosted login and local CLI callback into session storage, the request proxy, and protected-route identity checks. Examine session expiry, identity changes, token persistence, and the local/hosted boundary.

## Focused shared editor check on December 14, 2026

This check covers draft replay and the shared preview bridge. The full directory audit remains open.

| Finding | Root cause | Change |
| --- | --- | --- |
| Background draft verification discarded unsubmitted text in another element | Draft replay always canceled the active text session. A browser regression reproduced the loss of the editable field, and the replay path had no reason to touch that element. | Keep the active editable element and its snapshot during disjoint draft replay. Updated `lib/slightnudge/source-canvas-bridge.ts` and its revision in `lib/slightnudge/source-canvas-contract.ts`. Added the regression to `test/source-rendered-bridge.test.ts`. |
| Browser coverage was missing from CI | The unit and build job did not run the editor browser suite. Several existing timing regressions were also outside the suite command. | Added the editor job in `.github/workflows/ci.yml` and included draft timing, stale document, and rendered bridge tests in `package.json`. |

The end-to-end test in `test/draft-edit-while-updating.browser.test.ts` also exercises typing through a delayed formatting response, then reload, Save, and Undo. The production build started successfully in an isolated workspace using mocked fonts. Hosted load and cross-browser coverage remain open.

Local verification passed. The final `npm run test:editor-parity` run passed all seven test files. `npm test`, `npm run typecheck`, and the related geometry and component checks passed.

Unconfirmed. The first suite run timed out finding the card while polling the initial touch resize. Touch tests passed on rerun at both widths and both zoom levels. The timeout has no confirmed cause.

## Core flow audit on December 14, 2026

| Flow | Suspected failure and verification | Result |
| --- | --- | --- |
| Authentication and proxy | Checked hosted account verification, the CLI callback, and production route boundaries. Account-isolation and production-boundary tests passed. The legacy dev token-override test failed its historical expectation. | NEEDS HUMAN REVIEW for the token contract. Also verify refresh-token persistence when a Server Component encounters an expired cookie. No changes to auth. |
| Billing and webhooks | Traced provider verification, paid event validation, duplicate fulfillment, and subscription event chronology. Payment and editor billing tests passed, including 50 concurrent retries for one purchase. | No confirmed fulfillment bug. Concurrent subscription metadata updates were reviewed as a possible race and remain unconfirmed. |
| Database and migrations | Checked account ownership, paid unlock, job rollback, and profile access against isolated PostgreSQL. | Migration tests passed. No migration changes. |
| Hosted site and audit-run routes | Injected a queue write failure using the in-memory database. The create-run endpoint returned HTTP 500 but left a run marked queued with no job. | NEEDS HUMAN REVIEW. Creation of the run and its queue entry needs a durable transaction to distinguish a failed write from a lost response. |
| Worker queue | Marked a claimed fixture job as abandoned with an old lock timestamp. A replacement worker could not claim it. | NEEDS HUMAN REVIEW. Restart recovery needs a lease that prevents two workers from processing the same job. Workers and live scans were left outside the runtime test. |
| Editor API and cloud transforms | Checked request validation, revision checks, expected refusals, draft retries, and response loss. | Existing cloud, gesture admission, and preview recovery checks passed. No confirmed bug in these checks. |
| Project import and preview adapters | Checked adapter installation, preserved project configuration, rollback, connection retries, and fixture imports for Next.js, Vite, Astro, Vue, Svelte, and static HTML. | Five focused adapter and connection test files passed. |
| Draft, Save, and Undo | Checked source-operation serialization, process-exit recovery, old-revision protection, and draft persistence. | The recovery suite passed. Browser verification is recorded below. |
| Shared preview bridge and geometry | Replaced a styled phrase in WebKit. The browser rewrote a neighboring space as a nonbreaking space and the editor saved it in the styled run. | Fixed in `lib/slightnudge/formatted-text-edit.ts` and `lib/slightnudge/source-canvas-bridge.ts`. The regression in `test/text-span.test.ts` failed before the patch and passed afterward. |
| Editor client state and pages | Checked queued operations and editor route handling. The legacy obstruction test needs its separate control preview server. The historic state checksum test differs from this working tree and its fixture. | The client queue and routing tests passed. The legacy checks remain open. No workspace history or fixture changes were made to satisfy them. |
| CLI, test harness and build | Checked CLI config, workspace framework detection, and local performance guard. Concurrent fixture tests reproduced a server port collision. | The CLI and focused checks passed. Fixture servers now ask the OS for a port directly. Three simultaneous starts and cleanup passed. |

### Browser results

Chrome 158 and Playwright WebKit 27.2 passed the complete imported-project scenario, including interrupted Move, reconnect, further editing, Save, and Undo. Playwright Firefox 157 passed the final rerun and an earlier run, with intermittent failures in between. The failing points were opening the text editor after reconnect and finding the rendered headline after a successful Save. NEEDS HUMAN REVIEW for the Firefox instability. The diagnostic test can be run with `SLIGHTNUDGE_EDITOR_BROWSER=firefox`. The new WebKit CI check uses the same test.

The local editor suite passed all seven test files. Both the targeted touch run and the full suite passed at 375px and 768px in Fit at 75% and Full at 150%. The original touch lookup timeout has not recurred. The reproduced fixture-port collision was separate. Browser parity used isolated fixtures. Native Safari and hosted load remain unverified.

Verification passed for `npm test`, `npm run typecheck`, the recovery suite, the formatted text regression, and a disposable production build with mocked fonts. The legacy dev token override, fixed-history checksum, and fixed-port toolbar test did not pass in this workspace.

### Reconnect, Save, and touch follow-up

- Reproduced a same-session race by delivering a navigation message from the old preview after the replacement was ready. The old message disconnected the replacement. Navigation messages now carry their document ID and can only disconnect that document. The imported-project test delivers the retired message after reconnect and verifies the replacement stays ready.
- Firefox traced an Edit text click into the preview behind the toolbar. The toolbar moved by 22px when the preview's native handle positions arrived. The first placement now waits for that report when applicable, with a bounded fallback. The imported-project test holds the first report and verifies that a visible Edit text target stays clickable in the same location.
- After Save, the source contained the new headline and the editor received the new bridge session, but Firefox's browser trace still referenced the preceding frame. Explicit preview refreshes now replace the iframe. The browser test checks the written source and the live text and layout after Save, and the original text after Undo.
- The original initial touch resize timeout has not recurred in the plain fixture. Preview navigation, readiness, card presence, and pointer events are now recorded on test failure. A forced reconnect during a held phone resize restored the controls and wrote no edit. Move, resize, and double-tap text then passed at both widths and both zoom levels.

The imported-project workflow passed on Chrome 158, Playwright Firefox 157, and Playwright WebKit 27.2. Each run verified editing immediately after reconnect, the written source and rendered preview after Save, and restoration of both source and preview on Undo. Native Safari was unavailable in this Windows workspace.

A broader run passed six of seven test files and hit a Save timeout in the built-in canvas when frame replacement also applied there. Frame replacement is now scoped to imported previews. The built-in draft regression passed on rerun, including typing through verification, reload, Save, and Undo. TypeScript, `npm test`, and the disposable production build with mocked fonts also passed.

### Audit run queue recovery

| Failure | Root cause and fix | Files |
| --- | --- | --- |
| Accepted runs could remain queued forever after the job write failed | The run insert committed before job creation. The worker now repairs missing jobs for queued runs using the run ID as the job ID. A retry also preserves a job that was written before the response was lost. | `app/api/runs/route.ts`, `lib/db/client.ts`, `lib/pipeline/run-queue.ts`, `worker/index.ts` |
| Interrupted worker jobs remained running indefinitely | A claim had no expiration or heartbeat. Workers now renew active claims and reconcile expired jobs. A confirmed terminal result survives an interruption. If execution was interrupted, the run fails visibly and its encrypted credentials are cleared. Retrying work with uncertain effects could repeat an action, so interrupted execution requires a new run. The development runner uses the same claim path. | `lib/pipeline/run-queue.ts`, `lib/pipeline/runner.ts`, `lib/db/client.ts`, `worker/index.ts`, `app/api/runs/route.ts` |

`test/run-queue.test.ts` covers the failed enqueue response, concurrent repair and claim, a renewed lease racing expiration, recovery after an interruption, a duplicate claim, and a rollout grace period for pre-upgrade workers. All five regressions passed within `npm test`. `npm run typecheck` passed, and a fresh disposable production build with mocked fonts started and returned HTTP 200. The queue fault tests run against isolated in-memory fixtures. The live staging Supabase API exposes the hosted editor tables and returned `PGRST205` for `runs` and `jobs`. That prevents validation of the audit-run worker on this staging database.

### Touch timeout follow-up

The Chromium touch suite timed out looking up the fixture card for a resize after a successful Move at 375px in Full at 150%. The saved draft was still present and the trace recorded no browser error or failed request. Two reruns passed at 375px and 768px in Fit at 75% and Full at 150%, including canceled touch, reconnect, double-tap text, and native scroll and zoom outside the controls. The timeout remains unexplained. The failure trace now records whether the card and gesture surface exist in the active preview document when Playwright times out.

### Hosted editor load and restart verification

- The production-mode app ran locally against the authorized live Supabase project. Six concurrent accounts staged 24 mixed text, Move, and Resize edits across Apex, Haven, and KeyMail at 1,281 ms p95. All six drafts, including layout, survived an app process restart. Competing saves produced one accepted revision and one conflict on each project. The conflicting draft survived and Undo restored the exact original source.
- Chromium verified draft reconnect and successful recovery after dropped Save and Undo replies. Move and Resize survived reconnect on each project. Save and Undo recovered after actual app restarts, with no duplicate revision and with exact geometry and source restored by Undo. The live run restarted the app ten times. The managed Supabase instance stayed running.
- In the separate PGlite database fixture, 24 concurrent accounts staged 96 edits at 1,095 ms p95. All drafts survived the app restart. Save conflicts and Undo passed for each project, and source remained intact after reopening the database from disk.
- Every browser drag sent zero draft requests while the pointer was down. Move and Resize were 16.7–16.8 ms p95 in five of six measurements. KeyMail Move reached 50.0 ms p95 and 66.8 ms p99 on this test workstation, so the run does not establish a consistent frame budget across projects.
- Playwright WebKit 27.2 passed the desktop imported plain-CSS workflow for interrupted Move, reconnect, further editing, live Resize, Save, and Undo. Native Safari remains unverified in this Windows environment.

### Audit-run schema provisioned in staging

The designated Supabase project had the hosted editor schema and was missing the initial audit-run tables. Applied the repository’s initial schema, server-only table grants, and account profile synchronization together in one transaction after testing them in PGlite. Existing accounts received their required profile rows. Recorded the initial migration as applied. The payment fulfillment migration was outside this rollout.

A temporary account exercised the real Supabase API. Its profile was provisioned, a run with a missing job was repaired, two concurrent workers produced one claim, and the expired claim reached a terminal failed run. A second job reached completed in both tables. Verified RLS and server-only table grants for the audit-run and hosted editor tables. The fixture account and its dependent records were removed.

### KeyMail Move software compositing

In an isolated KeyMail trace, Move measured 33.4 ms p95 and 50.0 ms p99. Chromium spent most of the missed-frame time in software compositing. A test that suppressed the selected element’s temporary `will-change: transform` measured 16.7 ms p95 and 16.8 ms p99 over the same 384-sample drag path. The shared bridge now omits that hint when its existing renderer probe confirms software rendering. The regression failed before the change and passed after it, while moving the actual element. The earlier resize and wrapped-text checks still pass.

The development-mode comparison recorded the frame improvement and timed out waiting for the Save confirmation after a development-server restart and page reload. The production-mode retest against live Supabase passed reconnect, Save, and Undo across ten app-server restarts. All three projects restored the exact original source and geometry after Undo. KeyMail Move measured 16.8 ms at p95 and p99 across 384 frames. All six drag measurements passed the software frame gate. Six concurrent accounts staged 24 edits at 1,145 ms p95, and every draft survived restart.

Added a test that holds the first Move draft response, starts the next Resize at 375px in Full at 150%, then delivers the response with Resize still active. The four phone and tablet scenarios passed. The updated bridge also passed a focused repeat at 375px, preserving both the new position and the new size through both confirmed drafts. The earlier intermittent card-lookup timeout remains unexplained.

The updated bridge passed the desktop imported-project workflow in Playwright WebKit 27.2, including interrupted Move, reconnect, further edits, Resize, Save, and Undo. Native Safari is unavailable on this Windows host. `npm test`, `npm run typecheck`, and the disposable production build passed.

### Sustained staging verification

The production-mode test app used live Supabase and ran 18 drafting accounts alongside a recovery account for 370 seconds, including the final operations already in flight. It verified 1,743 staged drafts at 2,519 ms p95 and 51 Save/Undo cycles. The cycles replayed the saved receipts and verified the exact original source after every Undo. All 292 transport retries occurred during app restarts and recovered. The test recorded zero service retries. Chromium also verified reconnect, Save, and Undo on Apex, Haven, and KeyMail, including eight app restarts while the sustained workload was active. The fixture cleanup passed.

KeyMail Move reached 33.4 ms p95 and 50.0 ms p99 during the sustained run. The other five drag measurements were 16.7–16.8 ms p95. A separate Playwright WebKit 27.2 desktop run passed the imported editor workflow. No connected phone or tablet or native Safari session was available for physical-device testing.

The touch trace confirmed a readiness race in the forced-reconnect test. The test could observe the previous iframe’s ready flag after the replacement navigation committed and read from an empty document. The test now waits for the ready replacement document and card, then verifies the resize control after selecting the card again. The earlier intermittent timeout after Move remains a separate investigation.

The corrected Chromium touch run passed the phone and tablet matrix, including six repeats at 375px in Full view at 150% after a delayed Move response. Three of those repeats used 2× CPU slowdown. The original timeout did not recur. The full test suite, typecheck, and production-mode staging build passed.

### KeyMail Move under sustained load

Traced actual pointer input while 19 accounts exercised hosted staging. The selected paragraph already used `will-change: auto`. The editor still forced a transform layer for its outline and handles, and both the controls and the coordinate feedback used 3D transforms. Chromium recorded substantial software draw work during missed frames. A paired check in the same loaded KeyMail preview reproduced 49.9 ms p99. Keeping both editor surfaces in 2D brought both comparison passes to 16.8 ms p99, with the element moving the same 52 pixels each time.

The shared bridge now uses 2D translation for the Move controls and coordinate feedback when it detects software rendering. It also omits the controls’ forced layer hint in that case. The new browser regression failed on the previous forced hint before the change.

The six-minute production-mode retest against live Supabase verified 1,767 staged drafts and 48 Save/Undo cycles across 19 accounts. All 315 transport retries recovered. The harness classified 306 as occurring during an app restart. Draft staging measured 4,029 ms p95 including retries. Apex, Haven, and KeyMail passed browser reconnect, Save, and Undo after app restarts, restoring the exact source and layout.

KeyMail Move measured 16.8 ms p95 and 33.3 ms p99 across 204 frames in the uninstrumented run. The run recorded 2.4% missed refresh intervals and reported percentiles. The desktop regression passed, including line wrap and attached handles. Emulated touch passed at 375px and 768px in Fit at 75% and Full at 150%, including a preview reconnect and resize during a delayed Move response. The test suite, typecheck, and production build passed.

### KeyMail Move worst frames

The trace of actual pointer input under a 19-account staging load recorded 33.4 ms p95, 49.9 ms p99, and 83.3 ms maximum. Chromium spent 68.2 ms drawing software compositor quads during the worst interval. KeyMail's 24px fixed navigation backdrop blur was still active during that interval. The frame-pressure check disabled it in the preview afterward. The instrumented run also showed expensive software draw work after the backdrop was simplified, so the backdrop explains part of the slow tail.

In the same KeyMail preview during staging load, three pairs of real-pointer drags moved the paragraph 52 pixels each. The baseline runs recorded maxima of 66.7, 50.1, and 50.0 ms. Applying the existing temporary backdrop simplification with the first pointer movement produced maxima of 33.3, 33.4, and 33.3 ms. Both sets measured 16.8 ms p99.

The shared desktop Free Move path now applies the existing backdrop optimization on the first translated frame when the preview renderer is confirmed to be software. This reuses the existing viewport and stacking-context safeguards. The browser regression failed before the fix and passed after it. It verifies that pressing the handle preserves the backdrop, dragging skips the large blur, and canceling restores it. The staging harness now reports maximum frame intervals alongside p95 and p99.

Chromium touch emulation passed at 375px and 768px in Fit at 75% and Full at 150%. It verified Move, Resize, and double-tap text editing, a preview reconnect during a held resize, and a resize that stayed active when a delayed Move draft response arrived. `npm test`, `npm run typecheck`, and the disposable production build passed.

The uninstrumented 19-account staging rerun recorded the following frame intervals using real browser pointer input. All three projects passed reconnect, Save, and Undo after lost responses and app-server restarts, restoring the exact original source and layout. Neither Move nor Resize sent draft traffic while the pointer was held.

| Project and gesture | Frames | p95 | p99 | Max |
| --- | ---: | ---: | ---: | ---: |
| KeyMail Move | 192 | 16.8 ms | 16.8 ms | 16.8 ms |
| KeyMail Resize | 191 | 16.7 ms | 16.8 ms | 16.8 ms |
| Haven Move | 195 | 16.8 ms | 33.3 ms | 50.0 ms |
| Haven Resize | 191 | 16.8 ms | 16.8 ms | 16.8 ms |
| Apex Move | 201 | 16.8 ms | 50.0 ms | 50.0 ms |
| Apex Resize | 221 | 16.8 ms | 33.4 ms | 116.7 ms |

The sustained workload ran for 374 seconds including completion of requests in flight. It verified 1,805 staged drafts and 53 Save/Undo cycles. All 313 transport retries occurred during app restarts and recovered. The service recorded zero retries. Draft staging measured 2,867 ms p95 and 9,269 ms max including retries. The staging test passed fixture cleanup and removed its disposable workspace.

### Haven Move and Apex Resize frame spikes

The Haven Move trace under load recorded one 33.4 ms gap immediately after the first Move update changed the fixed nav backdrop and rebuilt the quote card's backdrop layer. Chromium spent about 21 ms on the resulting software draw. Repeated drags in the same staging preview measured maxima of 83.4, 33.3, and 16.8 ms with immediate backdrop changes. Two trials that suppressed the initial changes measured 16.8 ms max. Trials that kept the nav change alone peaked at 50.1 and 16.8 ms.

The Apex Resize trace peaked at 50.0 ms in a software draw that was already in flight when the first resize activated the backdrop budget. Later 33 ms gaps coincided with raster work while the large decorative blurs were still active. The same real-pointer resize sequence measured maxima of 183.3, 50.0, and 100.0 ms with the original budget. Early backdrop simplification alone measured 133.4 and 116.7 ms. Simplifying both the backdrop and large decorative blurs at the start measured 16.8 and 33.4 ms. The heading resized from 896 to 768 CSS pixels and wrapped live from two to three lines in each trial.

The shared preview engine now defers rebuilding contextual backdrop layers for Move on a preview that has been keeping up at idle. A preview that has already missed two refresh intervals in close succession can still simplify at the first Move sample, and later misses can trigger the previous adaptive fallback. On desktop software Resize, the engine now prepares affected backdrops and large decorative blurs together before changing the box width. Both changes reuse the existing preview-only styles and restore them at the end of the gesture. Browser regressions reproduced the early Haven layer rebuild and the unsimplified Apex decoration before the fix, then passed with the revised budget.

The uninstrumented production-mode rerun measured Haven Move at 16.7 ms p95, 16.8 ms p99, and 16.8 ms max over 423 frames, with zero missed refreshes. Apex Resize measured 33.3 ms p95, 50.0 ms p99, and 116.7 ms max over 614 frames. Its idle max was 133.3 ms. Apex's follow-up traces verified all six effects were already simplified before later drag gaps. During one 116.7 ms gap the longest raster task consumed just 0.7 ms of thread CPU, and the renderer's main-frame work consumed about 5 ms of thread CPU. The traces also showed long software draws while idle and at the start of Resize. The paired tests confirmed the blur-related improvement. The sustained run still reproduced the Apex worst-frame problem under contention.

The rerun verified 957 staged drafts and 30 Save/Undo cycles across 19 accounts in 386 seconds including requests in flight. All 626 transport retries recovered, including 514 during app restarts. Draft staging measured 18,966 ms p95. Apex, Haven, and KeyMail recovered browser reconnect, Save, and Undo after lost responses and app restarts and restored exact source and geometry. KeyMail's browser Resize finished after the sustained workload window. The disposable workspace was removed. The desktop regression, `npm test`, `npm run typecheck`, and the disposable production build passed.

One concurrent touch run timed out on the first Move response while Next.js was compiling the development draft route. The touch harness now warms that route with a GET before any gesture. A subsequent concurrent run completed both phone cases and timed out reading the tablet card after a successful Move response. With the staging and trace processes finished, the isolated Chromium touch rerun passed all four cases at 375px and 768px, including double-tap text editing, reconnect during a held resize, and Resize during a delayed Move response. The isolated run used the original touch assertions and timeouts.

### Apex post-blur stalls and verified load coverage

The previous post-fix Apex trace showed a 116.7 ms gap after all six effects had already been simplified. The renderer main-frame task took 114.1 ms elapsed and used 5.4 ms of thread CPU. Its animation-frame callback used 2.0 ms of CPU, including 0.4 ms of layout CPU. An overlapping background raster task used 6.4 ms of thread CPU across 1,037.9 ms elapsed. These traces localize most of the gap to elapsed time off CPU in Chromium's rendering pipeline. The specific scheduler decision or blocked dependency remains undetermined.

The new isolated production-mode runs used the existing shared-engine fix. The traced Apex Resize measured 16.7 ms p95 and 16.8 ms p99 and max over 202 frames. The headline changed from 896 × 155.5 to 768 × 233.25 CSS pixels before release. An uninstrumented run measured 16.7 ms p95 and 16.8 ms p99 and max over 196 Resize frames. Both measurements took place during the 19-account workload, with no draft traffic sent by the browser while its pointer was held.

The load harness now records elapsed time and completed background drafts at pointer down and up. It also requires the reconnected draft to match the displayed geometry before the workload expires. The browser order can put KeyMail first, independent of the workload's project order. When the preview changes documents before a release and before any draft request, the uninstrumented browser test verifies the previous draft geometry and allows one fresh drag. Only the completed gesture counts as a resize sample.

In the KeyMail-first production-mode run, KeyMail Resize lasted from 34.6s to 38.0s in the configured eight-minute load window. The background accounts completed 18 drafts during that drag. Resize measured 16.8 ms p95, p99, and max over 197 frames, and the browser reconnected to the exact draft geometry at 40.3s. Browser Save and Undo then recovered their lost responses after app restarts and restored the exact original source and layout. Apex Resize later measured 16.7 ms p95, 16.8 ms p99, and 16.8 ms max over 200 frames while 20 background drafts completed.

After the browser recovery exercises, eight comparison drags used the same Apex preview while the background load was still active. The existing engine stayed at 16.8 ms max in all three baseline samples. Applying the blur budget at the pointer event instead of the next frame also reached 16.8 ms in both samples. A two-dimensional feedback label reached 16.8 and 33.3 ms. Pausing the two decorative animations reached 33.4 ms. Every drag changed the headline from 896 × 155.5 to 768 × 233.25 CSS pixels. The investigation changed the test harness and retained the existing shared rendering path.

The first traced staging attempt stopped after upstream staging requests failed. A second attempt lost its recording document during an unreleased Haven Resize and ended before exercising KeyMail. The KeyMail-first run completed browser Move, Resize, reconnect, Save, and Undo for all three projects while the sustained workload was active. Haven Resize also measured 16.8 ms max and recovered at 130.0s.

The desktop regression passed with live wrapping, unwrapping, and attached handles. A separate Chromium touch run after frame measurements passed all four phone and tablet cases at 375px and 768px, including a reconnect during held Resize and a Resize during a delayed Move response. The test suite, typecheck, and disposable production build passed.

The completed 19-account run lasted 494 seconds including requests already in flight. It verified 2,501 staged drafts and 71 Save/Undo cycles. Draft staging measured 1,946 ms p95. All 226 transport retries recovered, including 206 during app restarts, and the service recorded zero retries. The live test fixtures and disposable workspace were cleaned up.
