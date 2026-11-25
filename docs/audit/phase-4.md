# Phase 4 — Functional correctness checkpoint

Target was b72ad9d2f89cf82382a8d583500a5c0d1679dc90 on Windows and Node 22. All product runtime probes used archives of that commit or synthetic fixtures written into those disposable archives.

## Runtime and suites

- The page sweeps visited the tracked page routes, using placeholder IDs for dynamic pages. A successful final navigation can be a redirect or an error shell, so each sweep row is partial. The [feature truth table](feature-truth-table.md) includes per-page console, page errors, failed requests and rendered controls from the underlying captures.
- The first Sol run timed out in navigation with outbound downloads blocked. The synthetic-font retry reached a ready fixture canvas, enumerated fit-view zoom options, expanded Layers, opened Change history, brought up a second tab and reached ready again after a reload. The empty-state phrase used in the history check did not match. Four blocked-resource console messages occurred under browser network isolation. [Initial attempt](evidence/s2-sol-browser-run.txt) · [Retry output](evidence/s2-sol-retry-browser-run.txt) · [Retry trace](evidence/s2-sol-retry-browser-trace.zip)
- Of 44 selected test files, 41 returned exit 0 and three returned exit 1. Geometry/browser oracle and Tailwind 3 responsive checks also returned exit 0, and Move CSS compatibility reproduced the documented synthetic harness failure at line 16. [Selected suites](evidence/s2-tests.json) · [Geometry](evidence/s2-extra-geometry-browser-oracle.test.ts.txt) · [Tailwind 3](evidence/s2-extra-responsive-tailwind3.test.ts.txt) · [Move baseline](evidence/s2-extra-move-css-compatibility.test.ts.txt)
- Reorder safety passed the reported target and permutation assertions before the route validation assertion failed. The request at test/reorder-safety.test.ts:221 does not supply the mutation token, and JSON serialization turns NaN into null. The raw suite does not prove that authenticated route validation fails. [Reorder output](evidence/s2-test-reorder-safety.txt)
- Imported draft and Apply outcome stopped on a missing repositories.json during imported scope resolution. The raw fixture setup does not establish a valid registered repository. These two failures leave the corresponding full workflows unverified. [Draft output](evidence/s2-test-imported-draft.txt) · [Apply output](evidence/s2-test-apply-outcome.txt)
- The four Apply race cases and separate process crash suite passed. Existing metadata tests cover App/Pages routers, Vite, monorepo and malformed manifests. Remix/Astro runtime imports and native browser execution for the corpus projects remain unverified. [Race](evidence/s2-test-apply-review-race.txt) · [Crash](evidence/s2-test-apply-crash-recovery.txt) · [Metadata](evidence/s2-test-project-compatibility.txt)
- Direct format tests observed exact LF/CRLF, tabs, Unicode and long-file edits and Undo, Windows path case, ordinary internal junction resolution, and clean refusals for dynamic classes. The sampled capitalized tag is a JSX shape probe, with no actual styled-components runtime. S2-01 records the confirmed non-draft BOM failure. The draft route preserved the BOM through Apply and Undo. [Format output](evidence/s2-sol-format.txt) · [BOM route output](evidence/s2-sol-bom-route.txt)

The Windows fault-injection probe left both original files intact when the read-only attribute or a FileShare.Read handle prevented replacement. The same proposals saved after clearing the obstacle and Undo restored both files. This checked the engine recovery path with disposable files. [Write-failure output](evidence/s2-sol-write-failure.txt)

A targeted Chromium workflow selected 100% zoom, moved a source-mapped heading, checked that Preview left source bytes intact, undid and redid the draft, saved and verified the saved classes in a new tab. The first harness checked Redo at a fixed 500 ms and observed the old class. A fresh archive with a condition-based wait passed. [First attempt](evidence/s2-sol-gestures-run.txt) · [Successful repeat](evidence/s2-sol-gestures2-run.txt) · [Trace](evidence/s2-sol-gestures2-trace.zip)

## Coverage limits

The control census is a baseline for completing valid repository import and UI controls, settings, shortcuts, saved-edit Undo in UI, cross-tab draft reconciliation and real scanner and billing flows. Remix/Astro runtime tests and all original Tailwind configurations remain open. The suite and corpus use separate fixtures. Use the truth table for the behavior and layer actually reached.

Raw artifacts without the s2-sol prefix, including suites, two page sweeps, clone records and direct guard output, were produced before the model handoff. The continuing corpus process was launched before the handoff. Sol independently reviewed its source and summarized its final row data. Browser retry, BOM validation, cleanup and final verification were performed in the continuation.

## Real source corpus

The runner parsed eligible native JSX elements with static class strings in five cloned React and Tailwind projects. It proposed one supported style operation per location. For an accepted edit it saved an unchanged copy of the source to a disposable Tailwind 4.3.3 workspace, used product Apply and Undo, and checked the target literal plus surrounding source with an independent Babel parser. The final byte check compared the restored file with the original.

| Git remote | Full SHA | License | Distinct attempts | Verified Apply and Undo |
| --- | --- | --- | ---: | ---: |
| https://github.com/timlrx/tailwind-nextjs-starter-blog.git | `b45bef66b40c63b6f57c15ee8cd090682238df4c` | MIT | 127 | 90 |
| https://github.com/ixartz/Next-js-Boilerplate.git | `b83157a8018f55b926a3c25a4b7a7e14b0dfbc35` | MIT | 65 | 62 |
| https://github.com/shadcn-ui/taxonomy.git | `298a8857c7128a0d121e7f699dfd729f23b3966d` | MIT | 114 | 90 |
| https://github.com/steven-tey/precedent.git | `3be40205d7cdf56082cd284f07f12251b9208f79` | MIT | 64 | 59 |
| https://github.com/vercel/commerce.git | `f7521d57d29f0eb3d23c1399cf9bb299d61fcd21` | MIT | 12 | 10 |

**311 distinct edits verified** from 382 distinct candidates. 65 AST refusals, 6 no-op proposals and 0 Apply errors were recorded. 35 properties had a verified saved edit out of 37 attempted. Accepted rows were checked for wrong targets and exact original-byte restoration. Refusal counts by reason and the property list are available in the machine-readable summary.

The source came from the pinned clones. The verifier used a shared Tailwind 4.3.3 fixture. Native project compilers, monorepo execution and browser imports were outside this corpus. The corpus covers static utility edits. Other controls and dynamic syntax are described in the focused tests.

[Clone provenance](evidence/s2-corpus-repositories.json) · [Rows](evidence/s2-corpus-engine-results.json) · [Runner output](evidence/s2-corpus-engine-summary.txt) · [Independent aggregation](evidence/s2-sol-corpus-verification.json)

The runner was stopped after reaching the sample target across five projects. The fifth project was sampled before its per-project cap. The final count comes from verified rows, since the stopped process did not emit its end-of-run summary. [Stop record](evidence/s2-sol-corpus-stopped.txt)
