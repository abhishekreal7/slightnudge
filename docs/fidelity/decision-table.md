# Provisional decisions

| Operation | Recommendation | Evidence and protection |
|---|---|---|
| Native Full view | KEEP | Match the window width. Keep responsive styling and browser scrolling. Do not depend on canvas zoom or a fixed artboard. |
| Guide/Pricing tablet shell | FIX, NEW-001 | Reflow header and footer using their actual available width. Require zero horizontal overflow and visible CTA at tablet sizes. |
| Full-view zoom control | CUT from Full, NEW-002 | Disconnect control from full-view geometry. Keep normal scrolling, breakpoints, pointer alignment, and browser-native accessibility magnification. Scope: EditorWorkspace selector and EditorSurface view routing. |
| Assets cards | CUT actionable treatment, NEW-003 | Leave genuine Assets navigation. Remove the misleading plus affordance or label examples clearly. Test that no stray structure edit runs when browsing assets. |
| Refused direct gestures | FIX, NEW-004 | Preserve source admission and visual rollback. Offer a subtle inline outcome only where needed, without restoring the old floating warning. |
| Current reviewed edit path | KEEP where verified | Preserve exact edit and undo, acceptance evidence, compiler validation and receipt semantics. |
| Other inventory rows | Pending | Requires runtime verification before final KEEP/FIX/HAND OFF/CUT. |

No code changes are proposed to automatically zoom or rescale the website for editing.
