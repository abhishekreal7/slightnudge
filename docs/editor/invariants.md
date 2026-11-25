# SlightNudge Editor Invariants

Authoritative machine-verifiable contract for selection chrome, handles, overlays, docks/inspector controls, source writes, design-token consistency, and accessibility across SlightNudge (`EditorWorkspace`, `LeftToolDock`, `RightToolDock`, `FramerControls`, `ConstraintControls`, `LayoutControls`, `AppearanceControls`, `SourceProjectCanvas`, `SlightNudgeOverlay`).

Each invariant specifies a unique ID, family, norm, machine check procedure, pass tolerance, and root-cause fingerprint prefix for automated sweep clustering.

---

## Family 1: Selection (`selection`)

### INV-01 — Border-Box Selection Alignment
- **Rule**: The rendered selection frame (`[aria-label="Selected source element"]` / `[data-sn-selection-box]`) equals the selected element's screen border box across all zoom levels (`50%`, `100%`, `200%`), widths (`375`, `768`, `1280`, `1536`), and themes (`light`, `dark`).
- **Machine Check**: Measure `selRect = frame.getBoundingClientRect()` and `elRect = element.getBoundingClientRect()` mapped into host viewport coordinates. Assert `max(|selRect.left - elRect.left|, |selRect.top - elRect.top|, |selRect.width - elRect.width|, |selRect.height - elRect.height|) <= 0.5`.
- **Fingerprint**: `selection.box-mismatch`

### INV-02 — Post-Resize Geometry Synchronization
- **Rule**: Immediately after committing or cancelling a handle resize drag, the selection frame matches the target element's updated border box within `0.5 px` without stale cached coordinates.
- **Machine Check**: Sample `selRect` and `elRect` on the animation frame immediately following `pointerup` / resize completion (<= 150 ms). Assert edge deltas `<= 0.5 px`.
- **Fingerprint**: `selection.stale-after-resize`

### INV-03 — Post-Reflow Tight Content Fit
- **Rule**: When text wraps, font size changes, responsive width changes, or sibling flow shifts cause reflow, the selection box updates immediately to match the actual element border box (never remaining artificially taller than wrapped text or enclosing unrelated siblings).
- **Machine Check**: Compare `selRect.height` against `elRect.height` immediately after viewport width change (`1280 -> 375`), typography property change, or inline text edit. Assert `|selRect.height - elRect.height| <= 0.5` and no sibling element overlaps `selRect` due to stale height.
- **Fingerprint**: `selection.stale-after-reflow`

### INV-04 — Post-Scroll Selection Alignment
- **Rule**: Scrolling the canvas viewport or nested scroll container updates or keeps the selection frame locked to the scrolled element border box.
- **Machine Check**: Scroll canvas by `dy = 180 px`, wait one frame, compare `selRect` and `elRect` in viewport coordinates. Assert all 4 edges within `<= 0.5 px`.
- **Fingerprint**: `selection.stale-after-scroll`

### INV-05 — Hot-Reload / Bridge Refresh Stability
- **Rule**: After a simulated bridge geometry/DOM refresh or React re-render keeping the same source identity, the selection remains attached to the matching element with border box error `<= 0.5 px`.
- **Machine Check**: Trigger preview/source refresh or route re-sync while element is selected; assert active selection identity matches `(sourceFile, sourceLine)` and edge deltas `<= 0.5 px`.
- **Fingerprint**: `selection.unstable-after-reload`

### INV-06 — Canvas Click vs. Layers Parity
- **Rule**: Selecting any mapped element by clicking on the canvas selects the exact same source element `(sourceFile, sourceLine)` and produces the identical selection rect (`<= 0.5 px`) and capability set as selecting that element via the Layers tree.
- **Machine Check**: Select element via Layers, record `(sourceId, selRect, handleDirs)`; clear selection, click center of `elRect` (or click hit target when unobstructed), assert identical `(sourceId, handleDirs)` and `<= 0.5 px` rect delta (when element is directly top-most under pointer).
- **Fingerprint**: `selection.layers-canvas-mismatch`

### INV-07 — Ancestor Transform & Scale Compensation
- **Rule**: Selection frames inside CSS `zoom` / `transform: scale(...)` stage containers account accurately for canvas zoom without double-scaling or unscaled drift.
- **Machine Check**: Repeat `INV-01` under zoom presets `0.5`, `1.0`, `2.0`. Assert `<= 0.5 px` error in host CSS pixels at each zoom level.
- **Fingerprint**: `selection.zoom-drift`

### INV-08 — Multi-Line Inline / Leaf Text Enclosure
- **Rule**: Selecting a wrapped multi-line inline/leaf text node (`h1`–`h6`, `p`, `span`, `label`) encloses the rendered text block border box accurately and never extends across adjacent sibling metrics or cards.
- **Machine Check**: For text elements containing wrapped lines (`getClientRects().length > 1`), assert `selRect` matches `elRect` within `<= 0.5 px` and does not enclose non-descendant sibling nodes.
- **Fingerprint**: `selection.wrapped-text-overhang`

---

## Family 2: Handles (`handles`)

### INV-09 — Text Archetype Handle Set
- **Rule**: Pure text elements (`h1`–`h6`, `p`, `span`, `label`, leaf inline links/buttons without layout containers or media children) expose ONLY horizontal width handles (`w`, `e`, subject to edge length >= 40 px) — NEVER corner handles (`nw`, `ne`, `se`, `sw`), NEVER top/bottom handles (`n`, `s`), and NEVER radius grips unless visible background/border is present. Press-and-drag up/down on the centered text size scrub zone scales font size cleanly without blocking edge handles or move grip.
- **Machine Check**: Assert visible `[data-resize-handle]` set is a subset of `['w', 'e']` (`['w', 'e']` when `screenH >= 40`, `[]` otherwise) and no radius grip exists unless `hasVisibleBgOrBorder`.
- **Fingerprint**: `handles.text-wrong-handles`

### INV-10 — Media Archetype Ratio-Locked Handles
- **Rule**: Media elements (`img`, `video`, `svg`, `canvas`, `picture`) expose all 8 handles (`nw`, `ne`, `se`, `sw`, plus `n`/`s` when `screenW >= 40`, `w`/`e` when `screenH >= 40`), with corners marked ratio-locked (`data-aspect-locked="true"` or `aria-label` reflecting aspect lock).
- **Machine Check**: For visible media elements >= `40x40` screen px, assert handle set equals all 8 directions and aspect lock is exposed on the chrome container / corner handles.
- **Fingerprint**: `handles.media-wrong-handles`

### INV-11 — Full-Width In-Flow Container Handle Set
- **Rule**: Full-width in-flow containers (`section`, `main`, `article`, `header`, `footer`, `nav`, or in-flow block spanning full parent content width without authored fixed width) expose ONLY the bottom handle (`s`, when `screenW >= 40`) — NEVER top/side/corner width handles.
- **Machine Check**: When capability archetype resolves to full-width in-flow container, assert visible resize handle dirs equal `screenW >= 40 ? ['s'] : []`.
- **Fingerprint**: `handles.section-wrong-handles`

### INV-12 — Container / Card Default Handle Set
- **Rule**: Sized / constrained non-text containers (cards, flex/grid boxes with explicit width, pills/buttons with background/border) expose corners (`nw`, `ne`, `se`, `sw`) plus edge handles whose own side is `>= 40 screen px`, unless constrained by layout admission.
- **Machine Check**: Verify rendered handle dirs match `capabilitiesFor(elementInfo, context).handles.visible` exact equality.
- **Fingerprint**: `handles.container-wrong-handles`

### INV-13 — Radius Grip Background/Border Gate
- **Rule**: The corner radius grip (`[aria-label="Adjust corner radius"]` / `[data-radius-grip]`) renders ONLY when the selected element has a visible background (`backgroundColor` alpha > 0 or non-`none` `backgroundImage`) OR a visible border (at least one border width > `0px` with `borderStyle !== 'none'`) AND capabilities permit radius editing. Elements with transparent background and zero border NEVER show a radius grip.
- **Machine Check**: Read computed `backgroundColor`, `backgroundImage`, `border*Width`, `border*Style`. Assert `Boolean(radiusGrip) === (hasVisibleBgOrBorder && capabilities.handles.radiusGrip.visible)`.
- **Fingerprint**: `handles.radius-grip-without-bg-border`

### INV-14 — Single Unified Handle Family
- **Rule**: All resize handles across canvas overlay chrome use ONE visual handle family (uniform `8x8 px` white square-dot `.handleDot` with `1.5px solid` accent border and `2px` border radius inside its hit target). No mixed pill bars (`.handleEdge`), no SVG arc strokes (`.handleArc`), no hollow circle, and no oversized corner circle with halo when idle.
- **Machine Check**: Query all rendered handles inside `[aria-label="Selected source element"]` and overlay roots. Assert zero `.handleEdge` / `.handleArc` / `.sn-corner-slider` / `.sn-corner-dismiss` visual nodes and every handle visual dot has matching uniform `8x8 px` geometry (`borderRadius: 2px`).
- **Fingerprint**: `handles.mixed-handle-styles`

### INV-15 — Single Active Enlargement & Halo Rule
- **Rule**: In rest state (no pointer hover and no active drag), every visible handle renders at the exact same base visual size (`width`, `height` within `0.5 px`), border width, fill color, and zero glow/halo shadow (`box-shadow: none`). ONLY the currently hovered or dragged handle may scale up or display a halo.
- **Machine Check**: Collect bounding rects and computed `boxShadow` of all `.handleDot` elements when idle; assert `maxWidth - minWidth <= 0.5`, `maxHeight - minHeight <= 0.5`, all `boxShadow === 'none'`. Hover 1 handle, verify only that handle enlarges / gains halo.
- **Fingerprint**: `handles.idle-enlarged-or-halo`

### INV-16 — Minimum Handle Hit Area (`>= 16 px`)
- **Rule**: Every visible handle (`.resizeHandle`, `[aria-label="Adjust corner radius"]`) and move grip has an interactive hit target at least `16 x 16 px` (`width >= 16` and `height >= 16`).
- **Machine Check**: Measure `getBoundingClientRect()` on every visible handle `<button>`. Assert `rect.width >= 16 && rect.height >= 16`.
- **Fingerprint**: `handles.hit-area-too-small`

### INV-17 — Zero Handle / Grip / Toolbar Overlap
- **Rule**: No two visible handles' visual dots overlap each other; no visible handle visual dot overlaps the move grip, and no visible handle overlaps the floating toolbar.
- **Machine Check**: Compute pairwise intersections among visual handle rects, radius grip visual rect, move grip button rect, and floating toolbar rect. Assert intersection area `=== 0`.
- **Fingerprint**: `handles.overlap`

### INV-18 — Edge-Length 40 px Suppression Rule
- **Rule**: Each edge handle hides when the edge it lies along measures under `40 screen px`: top/bottom edge handles (`n`, `s`) hide when `screenWidth < 40`, and left/right edge handles (`w`, `e`) hide when `screenHeight < 40`.
- **Machine Check**: Given measured `selRect.width` (`screenWidth`) and `selRect.height` (`screenHeight`): if `screenWidth < 40` assert `'n'` and `'s'` absent; if `screenHeight < 40` assert `'w'` and `'e'` absent.
- **Fingerprint**: `handles.short-edge-not-suppressed`

### INV-19 — Read-Only / Refusal Handle Suppression
- **Rule**: Elements whose layout/ownership refuses resize (`dynamic/expression`, `component-instance` outside definition, `aspect-conflict`, or read-only multi-select) expose zero interactive resize handles (or only admitted ones per `capabilitiesFor`).
- **Machine Check**: Match rendered handle directions against `capabilitiesFor(elementInfo, context).handles.visible`.
- **Fingerprint**: `handles.refused-element-shows-handles`

---

## Family 3: Overlays (`overlays`)

### INV-20 — Viewport & Canvas Containment
- **Rule**: Every visible editor overlay node (floating toolbar, move grip, tooltip/popover, left/right docks, active guide) renders strictly inside the host viewport `[0, window.innerWidth] x [0, window.innerHeight]` without interactive clipping off-screen.
- **Machine Check**: For each visible overlay control (`[aria-label="Selection formatting"]`, `[data-editor-rail]`, `[data-editor-panel]`, `.moveControl button`), assert `rect.left >= 0`, `rect.top >= 0`, `rect.right <= viewportW`, `rect.bottom <= viewportH`.
- **Fingerprint**: `overlays.out-of-viewport`

### INV-21 — Clean Overlay Teardown
- **Rule**: No orphan overlay DOM nodes (selection box, handles, drag ghost, drop indicator line, spacing guides, cursor tag) remain visible after drop, `Escape`, resize cancel, inline-edit blur, or deselection.
- **Machine Check**: Trigger pointer drag -> `Escape` / blur / deselect; assert drag preview, drop indicator, spacing guides, cursor tag, and `.sourceSelection` (after deselect) are absent or `display: none`.
- **Fingerprint**: `overlays.leftover-after-cancel`

### INV-22 — Accent-Only Thin Guide Lines (Never Dark)
- **Rule**: Alignment, snap, and drop guide lines are thin (`<= 2 px` thickness along the line minor axis) and styled strictly with the editor accent token (`--sn-accent` / `#0ccb8b` / `#059669`) or warning/refusal token — NEVER dark/gray strokes (`#71717a`, `#000000`, low-luminance neutral grays across the selection box).
- **Machine Check**: Inspect `.smartGuideV`, `.smartGuideH`, `.dropInsertionIndicator`, `.sn-drop-line` CSS rules and live computed colors/dimensions. Assert minor dimension `<= 2 px` and color matches accent token (high chroma green/emerald/teal, luminance contrast, never `#71717a` or dark neutral).
- **Fingerprint**: `overlays.dark-or-thick-guide`

### INV-23 — Toolbar Non-Obstruction of Selected Content & Handles
- **Rule**: The floating formatting toolbar never overlaps the selected element's border box (`selRect`), never covers any visible resize handle or radius grip, and never covers the move grip.
- **Machine Check**: Assert zero bounding-box intersection between `[aria-label="Selection formatting"]` and `selRect`, every handle button rect, radius grip rect, and move grip rect.
- **Fingerprint**: `overlays.toolbar-obstructs-target`

### INV-24 — Move Grip Outline Clearance
- **Rule**: The move grip (`[aria-label="Move element"]`) does not straddle or overlap the selection outline path (`selRect` border edge) or top/north resize handle; it floats cleanly separated outside above the outline (`moveRect.bottom <= selRect.top - 2`).
- **Machine Check**: Measure move grip button rect vs `selRect` and vs `n` handle visual dot. Assert `moveRect.bottom <= selRect.top - 2` and zero overlap with any handle.
- **Fingerprint**: `overlays.move-grip-on-outline`

### INV-25 — Hover vs. Selection Isolation
- **Rule**: Hovering another element highlights only that hovered target; moving pointer outside the canvas clears hover highlight; hovering the already-selected element does not render conflicting duplicate strokes.
- **Machine Check**: Move mouse off canvas stage -> assert hover box absent/hidden; hover selected element -> assert no duplicate handle chrome rendered.
- **Fingerprint**: `overlays.stale-hover`

### INV-26 — Blur / Focus Loss Drag Abort
- **Rule**: Window `blur` or `pointercancel` mid-drag aborts the active resize/move/reorder/scrub gesture immediately and restores clean non-dragging overlay state.
- **Machine Check**: Start 2 px drag, dispatch `window.blur` or `Escape`, assert dragging state clears and overlay returns cleanly.
- **Fingerprint**: `overlays.stuck-after-blur`

### INV-27 — Canvas Stage Clip Isolation
- **Rule**: Overlay containers mounted inside scroll/zoom wrappers respect canvas boundaries without overflowing host page chrome or blocking Left/Right docks or inspector buttons (`pointer-events: none` on passive wrappers).
- **Machine Check**: Inspect `.sourceSelection` / overlay wrapper `pointer-events` and verify floating Left/Right docks remain topmost under `document.elementFromPoint`.
- **Fingerprint**: `overlays.blocks-panels`

---

## Family 4: Controls (`controls`)

### INV-28 — Every Visible Control Has Effect or Plain Disabled Reason
- **Rule**: Every visible control in `RightToolDock`, `LeftToolDock`, fallback inspector, or floating toolbar either mutates live preview/state cleanly when operated OR is explicitly `disabled` with a plain-English reason exposed (`title` / `aria-description` / helper text).
- **Machine Check**: For each visible inspector/toolbar control, read capability status; if `enabled`, interact and assert style/DOM/preview change or explicit server refusal banner; if `!enabled`, assert DOM `disabled` / `aria-disabled="true"` and non-empty plain `reason`.
- **Fingerprint**: `controls.silent-noop-or-missing-reason`

### INV-29 — Inapplicable Controls Hidden Per Capability Model
- **Rule**: No inspector tool/section or control renders where the element's archetype, layout context, or ownership forbids it (e.g., `Typography` tool/section hidden on non-text containers; `Align Self` hidden outside flex/grid parents; `Grid columns` / `Flex Direction` / `Gap` hidden on `block` display; `Image` panels hidden on non-`img`).
- **Machine Check**: Compare visible tools, sections, and controls in `RightToolDock` / inspector against `capabilitiesFor(elementInfo, context)` expected flags. Assert zero unauthorized visible controls.
- **Fingerprint**: `controls.inapplicable-visible`

### INV-30 — Effective Value Matches Computed Style at Width, State & Theme
- **Rule**: Every inspector control's displayed value reflects the active element's effective value at the current viewport width breakpoint (`375`/`768`/`1280`/`1536`), pseudo-state (`default`/`hover`/`focus`/`active`), and color theme (`light`/`dark`), accurately reading computed styles rather than stale defaults.
- **Machine Check**: Read displayed value / active toggle in inspector for `display`, `fontSize`, `textColor`, `backgroundColor`, `borderRadius`, `padding`; compare against element computed styles at current width/state/theme when no conflicting utility overrides it.
- **Fingerprint**: `controls.stale-displayed-value`

### INV-31 — Valid Scope & Context Options
- **Rule**: Viewport responsive scope and interactive state selectors expose only scopes supported by the active preview and mutation pipeline; selecting any listed option never triggers an internal unsupported-scope error.
- **Machine Check**: Select each option in the scope/state selector, inspect status banners, assert zero `"Unsupported edit scope"` or unexpected runtime errors.
- **Fingerprint**: `controls.invalid-scope-option`

### INV-32 — Property-Pipeline Parity
- **Rule**: Every editable CSS property exposed as enabled by an inspector control is accepted by `/api/slightnudge/preview` and applied by `source-canvas-bridge`.
- **Machine Check**: Invoke preview API or control change for each enabled property and assert HTTP 200 (or documented refusal for dynamic source) rather than HTTP 400 `"Unsupported preview property"`.
- **Fingerprint**: `controls.preview-property-mismatch`

### INV-33 — Single Source of Truth for Visibility & Enablement
- **Rule**: Static code audit verifies zero ad-hoc tag-list/class-regex/parent-display UI visibility conditionals inside handle, chrome, toolbar, and inspector components (`components/slightnudge/*`); all visibility/enablement reads exclusively from `lib/editor/capabilities.ts` (`capabilitiesFor`).
- **Machine Check**: Static pattern test scans UI modules and fails on unauthorized inline visibility checks outside `capabilities.ts`.
- **Fingerprint**: `controls.adhoc-visibility-check`

### INV-34 — Multi-Selection & Shared Instance Consistency
- **Rule**: Under multi-selection or shared component instances (`selection.instance && !editingDefinitionStyles`), controls report scope accurately and disable per-instance forbidden actions with explicit reasons.
- **Machine Check**: Verify `capabilitiesFor` output in multi-select and component-instance contexts hides/disables incompatible controls with plain reasons.
- **Fingerprint**: `controls.instance-or-multi-mismatch`

### INV-35 — Non-Mutating Controls Stay Pure
- **Rule**: Changing inspector tabs, opening/closing LeftToolDock / RightToolDock drawers, or toggling scope filters without applying a value triggers zero source/draft mutations or network edits.
- **Machine Check**: Switch tabs/drawers/dropdowns; assert workspace file hashes and draft edit counts remain unchanged.
- **Fingerprint**: `controls.inspection-triggers-write`

---

## Family 5: Writes (`writes`)

### INV-36 — Live Preview Matches Saved Post-Reload Result (WYSIWYG Parity)
- **Rule**: The visual/computed style delta seen in the canvas live preview before Save matches the rendered computed style after Save + full page reload.
- **Machine Check**: Record target computed property right after committing slider/control/scrub change in UI, click Save, reload page, re-select element, assert post-reload computed value matches pre-reload value.
- **Fingerprint**: `writes.preview-saved-mismatch`

### INV-37 — Surgical Token-Only Source Diff
- **Rule**: Committed edits modify ONLY the intended Tailwind utility classes / JSX text / image src on the selected element's exact AST source line; no unrelated classes, attributes, comments, or sibling lines change.
- **Machine Check**: Compute line diff between original workspace file and saved file after a real edit; verify diff touches only the target element range and intended token class family (or returns a clean documented refusal).
- **Fingerprint**: `writes.unintended-source-diff`

### INV-38 — Exact Byte-for-Byte Undo Restoration
- **Rule**: Triggering Undo after a committed edit restores every modified file in the workspace to exact byte-for-byte identity with pre-edit state.
- **Machine Check**: Assert `sha256(fileAfterUndo) === sha256(fileBeforeEdit)` across all modified files, verified across a reload as well.
- **Fingerprint**: `writes.undo-not-exact`

### INV-39 — Cancel / Escape Zero-Write Guarantee
- **Rule**: Initiating a `1`–`4 px` handle drag followed by `Escape` (or blur / cancel button) issues zero write HTTP requests (`/api/slightnudge/edit`, `/api/slightnudge/apply`, `/api/slightnudge/restore`) and leaves all workspace files untouched.
- **Machine Check**: Monitor network requests + hash workspace files across 1–4 px drag -> `Escape`. Assert 0 mutation requests and identical workspace SHA256 hashes.
- **Fingerprint**: `writes.dirty-on-cancel`

### INV-40 — Safety Engine Refusal Integrity
- **Rule**: Refused edits (protected nodes, dynamic class expressions, conflicting CAS revision, unsafe Tailwind utility, traversal path, bad Host/Origin) fail closed with explicit reason and zero workspace mutations.
- **Machine Check**: Probe protected/dynamic targets and invalid safety inputs; verify refusal response/UI message and unchanged file snapshot (`test/helpers/real-state.ts`).
- **Fingerprint**: `writes.safety-bypass`

### INV-41 — Atomic Journal & Revision Continuity
- **Rule**: Sequential committed edits update CAS revision cleanly and allow sequential Undo back to clean initial bytes without corrupting journal/receipt files.
- **Machine Check**: Perform commit -> save/verify -> undo -> verify clean reload & exact bytes.
- **Fingerprint**: `writes.journal-corruption`

---

## Family 6: Visual Consistency (`consistency`)

### INV-42 — Design Token Color Compliance
- **Rule**: All overlay, floating dock, and inspector control background, border, text, fill, accent, and guide colors derive from declared `--sn-*` CSS custom properties rather than arbitrary off-palette colors.
- **Machine Check**: Resolve `--sn-*` palette values at runtime via `getComputedStyle(root)` and compare against computed colors of rendered handles, outlines, guides, dock rails, toolbar buttons, and inspector controls.
- **Fingerprint**: `consistency.off-token-color`

### INV-43 — Handle & Control Geometry Token Compliance
- **Rule**: Handle sizes, hit-target minimums, stroke widths, and corner radii match declared `--sn-*` geometry tokens (`--sn-handle-dot-size: 8px`, `--sn-handle-dot-radius: 2px`, `--sn-handle-hit-size >= 16px`, dock/input radii from `--sn-radius-*`).
- **Machine Check**: Compare computed `width`, `height`, `borderWidth`, and `borderRadius` of sampled handles and inspector inputs/buttons against resolved token values.
- **Fingerprint**: `consistency.off-token-geometry`

### INV-44 — Typography Token Compliance
- **Rule**: Overlay badges, topbar brand/breadcrumbs, toolbar labels, and inspector headers/labels/inputs use declared `--sn-font-sans` / `--sn-font-mono` font stacks and token type scale sizes.
- **Machine Check**: Assert computed `fontFamily` and `fontSize` across inspector and overlay controls match the resolved `--sn-font-*` and `--sn-text-*` tokens.
- **Fingerprint**: `consistency.off-token-typography`

### INV-45 — Spacing Grid Compliance
- **Rule**: Padding, gaps, and section margins in the docked inspector, floating docks, and toolbar adhere to declared `--sn-space-*` tokens (`2px`/`4px` base grid / explicit hairline separators).
- **Machine Check**: Measure computed `paddingTop/Right/Bottom/Left` and `gap` on inspector sections and toolbar groups against allowed token scale values.
- **Fingerprint**: `consistency.off-token-spacing`

### INV-46 — Iconography Family & Theme Contrast
- **Rule**: UI chrome uses crisp Lucide vector icons cleanly tinted by token colors (plus official SlightNudge `/icon.svg` brand mark in header) with legible contrast across both light and dark modes (zero dark unreadable strokes or competitor icon artifacts).
- **Machine Check**: Verify SVGs in chrome/inspector render inside Lucide dimensions without broken missing paths and maintain non-zero luminance separation against panel backgrounds in light & dark modes.
- **Fingerprint**: `consistency.icon-or-contrast-drift`

---

## Family 7: Accessibility (`accessibility`)

### INV-47 — Actionable Control Accessible Names
- **Rule**: Every interactive overlay, dock, and inspector control (`button`, `input`, `select`, `[role="button"]`, `[role="slider"]`, handles, move grip, toolbar buttons) exposes a non-empty accessible name (`aria-label`, `aria-labelledby`, visible label text, or associated label).
- **Machine Check**: Enumerate all visible interactive nodes in `[aria-label="Selected source element"]`, `[aria-label="Selection formatting"]`, `[data-editor-rail]`, and `[data-editor-panel="inspector"]`. Assert non-empty accessible name string length > 0.
- **Fingerprint**: `accessibility.missing-name`

### INV-48 — Keyboard Reachability & Focus Visibility
- **Rule**: Every enabled interactive inspector control, dock rail button, toolbar button, Layers tree item, and resize handle is keyboard-focusable without focus traps.
- **Machine Check**: Verify focusability (`el.focus(); document.activeElement === el`) and non-negative `tabIndex` for enabled buttons/inputs/selects/handles.
- **Fingerprint**: `accessibility.not-keyboard-reachable`

### INV-49 — Deterministic Escape Cancellation Path
- **Rule**: Pressing `Escape` cancels any active drag/resize/scrub, exits inline text editing, closes open dock drawers/popovers, and clears active selection cleanly via keyboard alone.
- **Machine Check**: Focus handle / open text edit / start drag / open dock drawer, press `Escape`, assert cancelled/clean state and no leaked active edit mode.
- **Fingerprint**: `accessibility.escape-broken`

### INV-50 — Disabled State & Reason Exposure
- **Rule**: Controls disallowed by `capabilitiesFor` set `disabled` or `aria-disabled="true"` and expose their plain disabled reason to assistive technologies via `title`, `aria-description`, or visible adjacent helper text.
- **Machine Check**: Inspect every disabled control in inspector and toolbar; assert `el.disabled === true || el.getAttribute('aria-disabled') === 'true'` and non-empty reason attribute/text.
- **Fingerprint**: `accessibility.disabled-without-reason`
