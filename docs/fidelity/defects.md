# Confirmed defects

## NEW-001 · P2 · Guide and Pricing overflow at tablet width

At 768 CSS px, open /how-it-works or /pricing and compare scrollWidth to innerWidth. The document is 809 px wide. Header CTA and footer utilities overrun the viewport.

Confirmed overflowing boxes; exact CSS rule interaction unverified. Reflow shared navigation and footer at the available width. Effort S. Confidence High for the stated scope.

[routes.json](evidence/routes.json) · [tablet-independent.json](evidence/tablet-independent.json).

## NEW-002 · P2 · Full editor exposes a zoom selector outside the scaling path

At 768px open /editor?view=full and inspect Canvas zoom. Follow its setter and EditorSurface's Full branch. Visible control suggests scaling, but Full does not mount CanvasStage. The value still feeds geometry math. Overlay impact is unverified.

Confirmed selector visibility and source wiring. Remove editor-specific scaling control from Full and keep native layout. Effort S. Confidence High for the stated scope.

[tablet-independent.json](evidence/tablet-independent.json).

## NEW-003 · P3 · Assets templates imply an insertion that is unwired

Inspect the five template cards and their plus icons in LeftToolDock.tsx:256. The pointer cursor and plus suggest an action with no matching handler.

Confirmed in JSX. Remove insertion styling or label the cards as examples. Effort S. Confidence High for the stated scope.

[ui-inventory.json](evidence/ui-inventory.json).

## NEW-004 · P2 · Gesture admission can cancel silently

Trace a classifier rejection in EditorWorkspace.tsx:1978. Source safety is preserved; the user can see cancellation without an explanation. Browser behavior across layouts remains unverified.

Confirmed early return before request and before user feedback. If needed, show a neutral inline outcome in existing chrome. Keep old popup removed. Effort S. Confidence High for the stated scope.

[targeted-tests.txt](evidence/targeted-tests.txt).

## NEW-005 · P3 · Six playground fragment links have no destination

Open Apex Studio and inspect Engine, Pricing, Sign in, Interactive Demo, Privacy and Terms links. These six destinations cannot navigate to a sample section.

Confirmed missing IDs in the rendered iframe. Connect real destinations or remove placeholder links. Effort S. Confidence High for the stated scope.

[navigation.json](evidence/navigation.json).
