# Audit findings

## S1-01 — Production build depends on Google Fonts

P2 · Build · CONFIRMED · Effort M · Confidence High

- Source [app/layout.tsx:2](../../app/layout.tsx#L2)
- Evidence [build-offline.txt](evidence/build-offline.txt), [build-font-mock.txt](evidence/build-font-mock.txt), [source-checks.txt](evidence/source-checks.txt)
- Reproduction — In a fresh archive of b72ad9d, set the HTTP and HTTPS proxy to the offline loopback proxy described in phase-1.md and run npm run build.
- Impact — A clean build on a restricted network stops before deployment. The connected build was outside the allowed network scope.
- Cause — CONFIRMED: the root layout imports four remote Next font families. The same build completed with Next's synthetic font responses.
- Suggested fix — Use locally distributed font assets with the appropriate notices, or provision a controlled build-time font source.

## S1-02 — Webpack cannot statically resolve Tailwind verifier require calls

P2 · Build · CONFIRMED · Effort M · Confidence High for the warning

- Source [lib/slightnudge/tailwind-verifier.ts:139](../../lib/slightnudge/tailwind-verifier.ts#L139)
- Evidence [build-font-mock.txt](evidence/build-font-mock.txt), [source-checks.txt](evidence/source-checks.txt)
- Reproduction — Run the isolated production webpack build with the font mock from phase-1.md. Inspect the verifier import trace.
- Impact — Build logs contain nine parsing warnings. Runtime impact in packaged builds remains unverified.
- Cause — CONFIRMED: webpack reports dynamic createRequire analysis warnings in the verifier module. The log does not identify which call produced each warning.
- Suggested fix — Give the runtime package loader an explicit bundling boundary and exercise Tailwind resolution in a packaged smoke test.

## S1-03 — Scanner locks an affected Zod version

P2 · Dependencies · CONFIRMED · Effort S · Confidence High for dependency exposure; medium for application risk

- Source [package-lock.json:3524](../../package-lock.json#L3524)
- Evidence [npm-audit.json](evidence/npm-audit.json), [source-checks.txt](evidence/source-checks.txt), [dependency-inventory.json](evidence/dependency-inventory.json)
- Reproduction — Run npm audit --json from the unmodified archive with the npm registry. Review the affected version and scanner parsing call sites.
- Impact — Availability risk in scanner validation. The advisory is High. Application severity is provisional because remote reachability and end-to-end limits remain unverified.
- Cause — CONFIRMED: zod 4.6.5 is locked and used by array schemas in lib/llm/schemas.ts and the parse gateway in lib/llm/generator.ts:65.
- Suggested fix — Upgrade to a supported patched release and test bounded scanner input and model-output validation.

## S1-04 — Editor AST dependency locks affected minimatch

P3 · Dependencies · CONFIRMED · Effort M · Confidence High for dependency exposure; low for direct reachability

- Source [package-lock.json:2946](../../package-lock.json#L2946)
- Evidence [npm-audit.json](evidence/npm-audit.json), [source-checks.txt](evidence/source-checks.txt), [dependency-inventory.json](evidence/dependency-inventory.json)
- Reproduction — Run npm audit --json and trace the ts-morph to @ts-morph/common to minimatch chain in package-lock.json.
- Impact — An affected glob library is installed. Review of sampled editor paths found single-file AST loading. Reachability through project configuration or indirect callers remains unverified.
- Cause — CONFIRMED: the registry reports one Moderate advisory behind the three flagged dependency nodes.
- Suggested fix — Choose a supported patched dependency chain, then run editor AST and project import regressions.

## S1-05 — Third-party inventory documents one dependency

P2 · Distribution · CONFIRMED · Effort M · Confidence High

- Source [docs/THIRD_PARTY.md:3](../../docs/THIRD_PARTY.md#L3)
- Evidence [dependency-inventory.json](evidence/dependency-inventory.json), [source-checks.txt](evidence/source-checks.txt)
- Reproduction — Compare the checked-in notice with the generated license inventory from package-lock.json and installed package metadata.
- Impact — The notice is incomplete as an inventory. Distribution obligations require an artifact-specific review, especially for optional Sharp/libvips binaries and Lightning CSS.
- Cause — CONFIRMED: the notice promises coverage of production and development additions but lists only fast-check.
- Suggested fix — Generate a notices inventory and verify the actual deployment and desktop package contents against it.

## S1-06 — Component ownership modules form a runtime import cycle

P3 · Static analysis · CONFIRMED · Effort M · Confidence High

- Source [lib/slightnudge/component-ownership.ts:11](../../lib/slightnudge/component-ownership.ts#L11)
- Evidence [madge.txt](evidence/madge.txt), [source-checks.txt](evidence/source-checks.txt)
- Reproduction — Run Madge with the phase-1.md arguments, then check the value imports in component-ownership.ts:11 and instance-ownership.ts:3.
- Impact — The cycle couples initialization and makes ownership code harder to isolate. No initialization crash was observed.
- Cause — CONFIRMED: both modules import values from each other.
- Suggested fix — Extract shared pure ownership utilities after characterizing supported and refused instance edits.

## S2-01 — Non-draft style preview rejects an unchanged UTF-8 BOM file

P2 · Editing engine · CONFIRMED · Effort S · Confidence High

- Non-draft style preview returns a misleading source-changed error and blocks that edit. Draft preview, Apply and Undo succeeded and preserved the BOM in the tested fixture.
- CONFIRMED: the disk read includes the BOM, while the AST full-text snapshot used by the non-draft caller omits it, causing the exact-text comparison to fail. [Snapshot check](../../lib/slightnudge/edit-history.ts#L557) · [AST snapshot](../../lib/slightnudge/ast-nudger.ts#L1221)
- In the pinned disposable archive run node --import tsx C:/dev/vibecheck-audit-tools/s2-sol-bom-route.mts. Compare BOM versus no BOM and draft false versus true for the same font-size change. [Route and save results](evidence/s2-sol-bom-route.txt) · [Byte comparison](evidence/s2-sol-format.txt)
- Preserve the original byte prefix in the non-draft source snapshot and add a BOM round-trip test beside the no-BOM control.

## S3-01 — Public and editor text falls below 4.5:1 contrast

P2 · Accessibility · CONFIRMED · Effort M · Confidence High

- Small explanatory copy is harder to read for people with low vision. The same rule also flags text in other sampled public and editor states.
- CONFIRMED. The rail uses #758078 on white, measured at 4.11:1. Other affected elements have their own foreground/background pairs in the axe evidence. [Source](../../app/globals.css#L2266)
- Open Home in the isolated dev archive at 1280 CSS pixels and run the Session 3 axe sweep. Inspect the rail text “Built for a careful edit loop” and independently measure the rendered foreground and background. [s3-p7-axe](evidence/s3-p7-axe) · [s3-p7-focused.json](evidence/s3-p7-focused.json)
- Adjust the affected text tokens against their actual backgrounds and exercise the public and editor states with contrast checks.

## S3-02 — Layers disclosure buttons are 17 pixels wide

P2 · Accessibility · CONFIRMED · Effort S · Confidence High

- The disclosure hit area is narrow and immediately adjacent to a separate action. Users can select a layer while trying to expand its children.
- CONFIRMED. The CSS fixes width and flex basis at 17 px. The independent run measured 17 × 28 px with zero gap to the selection button. [Source](../../components/slightnudge/source-layers.module.css#L19)
- Open the fit-view editor, expand Layers, run axe and measure the Collapse Page button and its adjacent layer-selection button. [s3-p7-axe](evidence/s3-p7-axe) · [s3-p7-focused.json](evidence/s3-p7-focused.json)
- Increase the interactive width or surrounding separation. Verify that the disclosure and row selection still activate independently.

## S3-03 — Fixture toolbar names omit the visible brand and zoom labels

P2 · Accessibility · CONFIRMED · Effort S · Confidence High

- Voice input users may be unable to activate the controls using the text they see.
- CONFIRMED. Explicit aria-label values override visible names at lines 106 and 121. [Source](../../components/slightnudge/StudioLayout.tsx#L106)
- Open /fixtures/1 in the isolated dev archive. Run axe label-content-name-mismatch and inspect the browser accessibility tree. Compare the visible SlightNudge and 100% text with the control names. [s3-p7-axe](evidence/s3-p7-axe) · [s3-p7-focused.json](evidence/s3-p7-focused.json)
- Include the visible wording in each accessible name while preserving the destination and reset semantics.

## S3-04 — Fixture 1 nests two main landmarks

P3 · Accessibility · CONFIRMED · Effort S · Confidence High

- Landmark navigation on the fixture page has two main regions, one nested inside the other.
- CONFIRMED. The fixture supplies a main at fixtures/1-plain-static.tsx:5 inside the StudioLayout main. [Source](../../components/slightnudge/StudioLayout.tsx#L143)
- Open /fixtures/1 and run the landmark rules. Query the number of elements exposed with the main role. [s3-p7-axe](evidence/s3-p7-axe) · [s3-p7-focused.json](evidence/s3-p7-focused.json)
- Give the editor shell and rendered fixture distinct, valid landmark boundaries and verify the exposed accessibility tree.

## S3-05 — Home navigation covers the brand at 768 pixels

P2 · Responsive UX · CONFIRMED · Effort S · Confidence High for the observed overlap

- The navigation visually obscures most of the wordmark and receives pointer events on the covered portion of the brand link.
- CONFIRMED overlap. At 768 px the brand and centered navigation have overlapping rectangles and the hit test returns the Home nav link. Grid sizing before the 760 px breakpoint is a likely cause. No CSS change was tried. [Source](../../app/globals.css#L2282)
- Open Home at 768×900 under the offline build conditions. Inspect the brand, then hit-test a point three-quarters across its label. Compare with 1280 pixels. [s3-p7-home-768.png](evidence/s3-p7-home-768.png) · [s3-p7-home-768-repeat.png](evidence/s3-p7-home-768-repeat.png) · [s3-p7-header.json](evidence/s3-p7-header.json)
- Switch to the compact header before its columns overlap and test brand hit-testing around the breakpoint.

## S3-06 — Width resize sliders expose no current value

P2 · Accessibility · CONFIRMED · Effort S · Confidence High

- The two sliders have accessible names. Assistive technology has no current slider value to announce, even after a successful keyboard resize.
- CONFIRMED. The rendered slider role lacks aria-valuenow and carries aria-pressed, which axe rejects for that role. A Firefox control accepted ArrowRight, returned HTTP 200 and changed the rendered class while the ARIA attributes stayed the same. [Source](../../components/slightnudge/EditorWorkspace.tsx#L3440)
- Open the fit-view fixture editor, select its heading and inspect the left and right width sliders with axe. Focus the right slider and press ArrowRight. Inspect the attributes again. [s3-p7-focused.json](evidence/s3-p7-focused.json) · [s3-p7-selected-aria.txt](evidence/s3-p7-selected-aria.txt) · [s3-p7-resize-a11y.json](evidence/s3-p7-resize-a11y.json)
- Expose the effective value with valid slider semantics and preserve the observed keyboard resize behavior.

## S3-07 — Complete absence of Next.js error boundaries across route tree

P1 · Operations / Reliability · CONFIRMED · Effort S · Confidence High

- Source [app/error.tsx:1](../../app/error.tsx#L1)
- Evidence [surface-inventory.txt](evidence/surface-inventory.txt), [phase-9.md](phase-9.md), [phase-10.md](phase-10.md)
- Reproduction — Search repository for error.tsx or global-error.tsx. None exist in app/ or app/editor/. Trigger any unhandled client React render exception (e.g. malformed color hex in AppearanceControls or invalid iframe message).
- Impact — Any client render error unmounts the entire React tree and displays Next.js's raw unrecoverable crash screen, losing all in-memory editor drafts with no fallback UI or recovery action.
- Cause — CONFIRMED: The project implements zero Next.js error boundaries (error.tsx or global-error.tsx).
- Suggested fix — Implement app/global-error.tsx and app/editor/error.tsx with a user-friendly recovery UI, draft persistence safeguards, and an error reporting hook.

## S3-08 — Dodo webhook signature verification bypassed in non-production environments

P1 · Security / Billing · CONFIRMED · Effort S · Confidence High

- Source [lib/payments/dodo.ts:85](../../lib/payments/dodo.ts#L85)
- Evidence [dodo.ts](lib/payments/dodo.ts), [s2-security-source.txt](evidence/s2-security-source.txt), [phase-9.md](phase-9.md)
- Reproduction — Inspect lib/payments/dodo.ts line 85. When NODE_ENV !== 'production' (e.g. staging or QA previews), verifyDodoWebhook parses raw JSON without HMAC signature verification. POST an unauthenticated fake payment.succeeded webhook to /api/webhooks/dodo.
- Impact — In non-production or staging environments that do not explicitly set NODE_ENV=production, unauthenticated attackers can trigger full scan fulfillment and state modifications.
- Cause — CONFIRMED: Lines 85–91 explicitly fall back to raw JSON.parse(payload) when NODE_ENV is not 'production'.
- Suggested fix — Enforce standardwebhooks HMAC verification in all environments, using a dedicated staging webhook secret in development/staging.

## S3-09 — Missing container liveness and readiness probe endpoint

P2 · Operations / Deployment · CONFIRMED · Effort S · Confidence High

- Source [app/api:1](../../app/api#L1)
- Evidence [surface-inventory.txt](evidence/surface-inventory.txt), [phase-9.md](phase-9.md)
- Reproduction — Query app/api for health or ping routes. None exist. Attempting to probe / or /api/slightnudge/token returns 501 in production mode.
- Impact — Container orchestrators (Docker, Kubernetes, AWS ECS, Railway) cannot establish health or liveness without hitting heavy pages or guarded endpoints.
- Cause — CONFIRMED: No /api/health or /healthz route is defined in the Next.js App Router.
- Suggested fix — Add a lightweight app/api/health/route.ts returning { status: 'ok', uptime: process.uptime() } with HTTP 200 without token guards.

## S3-10 — Home page horizontal layout overflow (+142px) at 768px tablet viewport

P2 · Responsive UX · CONFIRMED · Effort S · Confidence High

- Source [app/page.tsx:1](../../app/page.tsx#L1)
- Evidence [s3-p7-views](evidence/s3-p7-views), [s3-p7-home-768.png](evidence/s3-p7-home-768.png), [phase-7.md](phase-7.md)
- Reproduction — Load Home at viewport width 768px in Playwright. Query document.documentElement.scrollWidth. It returns 910px (overflow of +142px).
- Impact — Causes horizontal page scrolling and broken margins on tablet screens (e.g. iPad portrait 768px).
- Cause — CONFIRMED: Comparison table and feature card containers enforce min-w / fixed widths before collapsing to single column at mobile breakpoint.
- Suggested fix — Adjust tablet grid breakpoints to collapse comparison columns or apply overflow-x-hidden / responsive flex-col at md (768px).

## S3-11 — Complete absence of automated CI/CD pipeline

P2 · Operations / Quality Gate · CONFIRMED · Effort M · Confidence High

- Source [.github:1](../../.github#L1)
- Evidence [surface-inventory.txt](evidence/surface-inventory.txt), [phase-9.md](phase-9.md)
- Reproduction — Check for .github/workflows directory. Directory is absent from repository root.
- Impact — No automated tests, typechecks, or linters run on commits or pull requests, allowing regressions to enter the repository silently.
- Cause — CONFIRMED: No GitHub Actions or CI configuration is tracked in Git.
- Suggested fix — Create .github/workflows/ci.yml running tsc --noEmit, npm run test:recovery, and Next.js build verification on push and PR.
