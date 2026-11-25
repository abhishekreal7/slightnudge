# Interface honesty

| Surface | Classification | Evidence and constraint |
|---|---|---|
| Full view | REAL | Natural width and native responsive breakpoints in all sampled sizes. |
| Canvas zoom in Full | MISLEADING | Visible on the 768 px probe while Full bypasses the stage that implements scaling. |
| Move and resize | CONTEXT-DEPENDENT | Admission checks ownership and layout. A refused gesture has no inline reason after the old popup was removed. Keep native viewport unchanged. |
| Assets template cards | UNWIRED | The cards look clickable and show a plus. No insertion handler is present on the cards or plus. [Source](C:/dev/vibecheck-fidelity-tools/current-ui-20261120/snapshot/components/slightnudge/LeftToolDock.tsx:256) |
| Eraser | UNVERIFIED | EditorWorkspace declares state, but no visible entry or mutation was found from those declarations. |
| Apex sample project claims | MISLEADING if read as SlightNudge promises | The editable sample contains Zero-Latency Hot Reload and Enterprise Git Safety Locks copy. Keep an explicit sample identity and measure claims before treating them as product promises. [Fixture](C:/dev/vibecheck-fidelity-tools/current-ui-20261120/snapshot/fixtures/1-plain-static.tsx:354) |
| Website identity | REAL in sampled routes | No Northstar text on 12 public route/width observations. [Output](evidence/routes.json) |
| Browser import and setup | CONTEXT-DEPENDENT | Local public project workflow only; adapters and project compatibility gate editing. Fresh import not exercised. |
