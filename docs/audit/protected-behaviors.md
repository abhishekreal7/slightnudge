# Protected behaviors observed in Session 2

- Keep class edits local to the selected literal and preserve surrounding source. The corpus checker compared all other static JSX class literals and every character outside the chosen literal, then compared saved and restored bytes. Retain this oracle when extending supported properties. [Corpus rows](evidence/s2-corpus-engine-results.json)
- Preserve LF, CRLF, Unicode and tabs during the sampled literal edit and exact Undo, including in a file above 10,000 lines. Keep these as byte-level assertions. [Format probe](evidence/s2-sol-format.txt)
- Preserve the UTF-8 BOM on the tested draft Preview, Apply and Undo path. Add the same assertion to non-draft coverage when addressing S2-01. [Route probe](evidence/s2-sol-bom-route.txt)
- Refuse unresolved class calls, interpolated templates, conditionals and CSS module expressions in the sampled editor cases. Keep explicit refusal assertions when adding expression support. [Format probe](evidence/s2-sol-format.txt)
- Preserve local ownership and exact Undo for the tested component edits. Keep cross-file caller and shared-definition tests. [Ownership](evidence/s2-test-component-ownership.txt) · [Props](evidence/s2-test-component-props.txt)
- Recover the sampled Apply crash boundaries without replay and preserve unrelated history. Refuse the late outside write in the review race and preserve exact Undo. Keep the independent process crash and outside-write simulations. [Crash](evidence/s2-test-apply-crash-recovery.txt) · [Race](evidence/s2-test-apply-review-race.txt) · [Undo recovery](evidence/s2-test-undo-recovery.txt)
- Enforce the local mutation guard and deny a missing session token for the sampled handler methods. Preserve direct guard tests and add ordinary HTTP assertions per guarded method. [Guard output](evidence/s2-controls.txt) · [HTTP output](evidence/s2-sol-retry-browser-run.txt)
- Attach a local fixture source canvas after first load, second-tab load and reload, and open Layers on command. Preserve that ready-state assertion in fit-view browser coverage. [Browser output](evidence/s2-sol-retry-browser-run.txt)

- Preserve the original source when a read-only file or a Windows file handle prevents replacement. Allow the same reviewed edit to save after the obstacle clears and retain exact Undo. [Write-failure output](evidence/s2-sol-write-failure.txt)

- Previewing a Move should update the canvas while preserving source until Save. Draft Undo and Redo should restore the expected classes. A fresh tab should load the saved class values. Keep the condition-based browser assertion alongside byte checks for Preview and Save. [Gesture workflow](evidence/s2-sol-gestures2-run.txt)

## Session 3

- Keep the last 100 ordinary edit records and retain unresolved Undo intent through unrelated changes. Preserve invalid history bytes when reporting corruption. Add byte checks for eviction at the limit, the oldest retained revision, and preservation of malformed input. [Retention results](evidence/s3-p5-retention) · [Invalid JSON and Undo intent](evidence/s3-p5-engine.txt)
- A competing same-file edit must resolve to one accepted source revision and one matching history receipt. A distinct-file busy response must permit explicit retry while independent roots retain separate histories. Keep the gated two-process tests and same-base two-tab Apply and reload test. [Process pairs](evidence/s3-p5-races-repeat.json) · [Two-tab Apply](evidence/s3-p5-tabs.json)
- Keep the Layers keyboard path to the mapped fixture heading, and restore focus to Change history when Escape closes it. Exercise real Tab and Enter events and retain a visible-focus assertion in the fit view. Keep the supported browser smoke at source readiness and Layers expansion. [Keyboard](evidence/s3-p7-focused.json) · [Browser engines](evidence/s3-p7-engines-repeat.json)
