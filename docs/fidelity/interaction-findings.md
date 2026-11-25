# Interaction and state

The draft status model distinguishes actual Save, pending, failed and uncertain state in its targeted test. The UI gesture gate returns false on an inadmissible gesture, so a source preview request is avoided on that path. The previous popup is absent. The source path does not tell the user why that gesture was cancelled. [Source](C:/dev/vibecheck-fidelity-tools/current-ui-20261120/snapshot/components/slightnudge/EditorWorkspace.tsx:1978) · [Test output](evidence/targeted-tests.txt)

The current receipt store passed 500 fast-check runs and 2,383 commands at seed 20261120, scoped to two independent tab stores and two projects. The warmed browser case also saved and undid one edit. Two earlier previews timed out, with one client request abort observed. This is a reliability signal in the disposable harness; the cause and frequency are unverified. Full seeded browser sessions, crash points, external editing and restart remain open. [Model output](evidence/receipt-model-retry.txt) · [Browser cycle](evidence/warm/cycle.json) · [Retry log](evidence/retry-probe.log)

### Live Multi-Tab Concurrent CAS Race (Verified)
A dual-browser simultaneous save race was executed in a disposable workspace on free port 52502. Tab A (proposing `text-4xl`) and Tab B (proposing `text-5xl`) against the same base fixture (`fixtures/1-plain-static.tsx`) clicked Save simultaneously.
- **Mutual Exclusion:** Tab A succeeded with HTTP 200 (`editId: 3c28e4e1-1845-41c8-b778-7ab18d8aaa1d`), while Tab B was cleanly rejected with HTTP 409 (`code: "SOURCE_CHANGED"`).
- **Zero Disk Corruption:** `@babel/parser` verified valid JSX on disk. Disk file contained only `text-4xl`; losing draft `text-5xl` was never partially merged.
- **Evidence:** [dual-verification-results.json](evidence/dual-verification/dual-verification-results.json).
