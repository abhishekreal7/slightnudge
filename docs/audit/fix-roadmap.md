# Fix Roadmap

Prioritized batches ordered by risk-adjusted value, implementation effort, and production impact.

---

## Batch 1 — Immediate Production Safety & Reliability Gates (P1)
**Goal**: Prevent catastrophic unhandled client crashes and close billing authentication vulnerabilities.
**Estimated Effort**: 1 day | **Impact**: Critical

1. **S3-07: Implement Next.js Error Boundaries**
   - *Target*: `app/error.tsx`, `app/global-error.tsx`, `app/editor/error.tsx`
   - *Action*: Add robust React error boundaries that capture render errors, present a user-friendly recovery UI, and prevent unmounting the entire application.
   - *Verification*: Simulate a React client error; verify the recovery UI appears with an "Undo Last Change" or "Return to Workspace" button without unmounting.

2. **S3-08: Eliminate Non-Production Webhook Signature Bypass**
   - *Target*: `lib/payments/dodo.ts:85`
   - *Action*: Remove `if (process.env.NODE_ENV !== 'production') return JSON.parse(payload)`. Require HMAC signature validation via `standardwebhooks` in all environments, providing a known mock secret in local testing.
   - *Verification*: Submit an unauthenticated webhook payload; verify it returns HTTP 400 in both development and production.

---

## Batch 2 — Core Editing Soundness & Dependency Security (P2)
**Goal**: Ensure zero data corruption on diverse files and resolve flagged high-severity package vulnerabilities.
**Estimated Effort**: 1.5 days | **Impact**: High

3. **S2-01: Preserve UTF-8 Byte Order Mark (BOM) in Style Preview**
   - *Target*: `lib/slightnudge/edit-history.ts:557`, `lib/slightnudge/ast-nudger.ts:1221`
   - *Action*: Preserve original byte prefix (including BOM) in non-draft AST full-text snapshots.
   - *Verification*: Run `C:/dev/vibecheck-audit-tools/s2-sol-bom-route.mts`; assert BOM file style preview returns 200 without `SOURCE_CHANGED` error.

4. **S1-03: Upgrade Vulnerable Zod Version**
   - *Target*: `package.json`, `package-lock.json`
   - *Action*: Upgrade `zod` to a patched release (>= 3.23.8 or 4.x patched).
   - *Verification*: Run `npm audit`; assert zero High severity findings for Zod.

5. **S1-01: Offline Google Fonts Fallback**
   - *Target*: `app/layout.tsx:2`
   - *Action*: Configure `@next/font` with local font fallback or vendor font assets locally in `public/fonts/`.
   - *Verification*: Run `npm run build` behind loopback proxy; assert clean build without network timeout.

6. **S1-02: Webpack Bundler Boundary for Tailwind Verifier**
   - *Target*: `lib/slightnudge/tailwind-verifier.ts:139`
   - *Action*: Isolate dynamic `createRequire` calls behind runtime plugin boundary or externalize from client bundle.
   - *Verification*: Build with webpack; assert zero `createRequire` warnings.

---

## Batch 3 — Accessibility & WCAG Compliance (P2 / P3)
**Goal**: Achieve WCAG 2.1 AA compliance across public marketing and core editor surfaces.
**Estimated Effort**: 2 days | **Impact**: High

7. **S3-01: Remediate Color Contrast Deficits**
   - *Target*: `app/globals.css:2266`, marketing metadata tags
   - *Action*: Darken muted text tokens from `#758078` to `#57635b` or `#4a554e` on light surfaces to achieve >= 4.5:1 contrast.
   - *Verification*: Run automated axe-core sweep; verify zero contrast violations on `/` and `/editor`.

8. **S3-02: Expand Layers Tree Disclosure Targets**
   - *Target*: `components/slightnudge/source-layers.module.css:19`
   - *Action*: Increase disclosure toggle width from 17px to 24px and introduce a 4px margin between the toggle and node selection button.
   - *Verification*: Re-measure with Playwright; verify target >= 24×24px satisfying WCAG 2.2 SC 2.5.8.

9. **S3-03: Align Visible and Accessible Names on Studio Controls**
   - *Target*: `components/slightnudge/StudioLayout.tsx:106, 121`
   - *Action*: Ensure `aria-label` includes the visible label text (e.g., `aria-label="SlightNudge Home"` instead of generic string).
   - *Verification*: Axe `label-content-name-mismatch` rule passes.

10. **S3-04: Fix Nested `<main>` Landmarks on Fixtures**
    - *Target*: `components/slightnudge/StudioLayout.tsx:143`, `fixtures/1-plain-static.tsx:5`
    - *Action*: Replace inner `<main>` with `<section aria-label="Demo Content">`.
    - *Verification*: Axe `landmark-no-duplicate-main` rule passes.

11. **S3-06: Expose `aria-valuenow` on Width Resize Sliders**
    - *Target*: `components/slightnudge/EditorWorkspace.tsx:3440`
    - *Action*: Add `aria-valuenow`, `aria-valuemin`, and `aria-valuemax` attributes reflecting current element width.
    - *Verification*: Axe slider evaluation passes.

---

## Batch 4 — Responsive Layout Polish (P2)
**Goal**: Eliminate horizontal layout breakage on mobile and tablet screens.
**Estimated Effort**: 1 day | **Impact**: Medium

12. **S3-05 & S3-10: Tablet (768px) Overflow & Header Collision Fix**
    - *Target*: `app/page.tsx`, `app/globals.css:2282`
    - *Action*: Update tablet CSS grid to collapse comparison columns gracefully and activate compact mobile navigation at `<= 820px`.
    - *Verification*: Load Home at 768px; verify `scrollWidth === 768px` (zero horizontal spill) and hit-test on brand wordmark succeeds.

---

## Batch 5 — Operations, CI/CD & Legal Hygiene (P2 / P3)
**Goal**: Establish continuous automated quality gates and complete open-source attribution.
**Estimated Effort**: 1.5 days | **Impact**: High

13. **S3-11: Establish Automated GitHub Actions CI**
    - *Target*: `.github/workflows/ci.yml`
    - *Action*: Add automated pipeline running `npm run typecheck`, `npm run test:recovery`, and `npm run build` on every push and pull request.
    - *Verification*: Run workflow in clean runner; verify exit 0.

14. **S3-09: Add Container Health Check Endpoint**
    - *Target*: `app/api/health/route.ts`
    - *Action*: Implement lightweight health check returning HTTP 200 with uptime and status.
    - *Verification*: `curl http://127.0.0.1:3000/api/health` returns 200 in both development and production.

15. **S1-05: Complete Third-Party License Inventory**
    - *Target*: `docs/THIRD_PARTY.md`
    - *Action*: Add required attribution notices for Sharp/libvips (LGPL) and Lightning CSS (MPL-2.0).
    - *Verification*: Audit against `dependency-inventory.json`.

16. **S1-06: Decouple Component Ownership Circular Dependency**
    - *Target*: `lib/slightnudge/component-ownership.ts`, `lib/slightnudge/instance-ownership.ts`
    - *Action*: Extract shared ownership types and helper functions into `lib/slightnudge/ownership-types.ts`.
    - *Verification*: Run `madge --circular`; verify 0 runtime cycles.

---

## Batch 6 — Architectural Refactoring (P2)
**Goal**: Reduce cyclomatic complexity and prevent multi-agent editing friction.
**Estimated Effort**: 5 days | **Impact**: Medium-Long term

17. **De-monolithize `EditorWorkspace.tsx` (4,492 lines)**
    - Split into focused sub-modules:
      - `EditorSelectionContext.tsx`
      - `EditorHistoryContext.tsx`
      - `EditorToolbarContext.tsx`
      - `EditorBridgeContext.tsx`
    - Extract pure direct manipulation drag math from `SlightNudgeOverlay.tsx` (2,705 lines) into headless hooks.
