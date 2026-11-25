# Phase 9 — Operational readiness

Evaluated against the target repository at commit `b72ad9d2f89cf82382a8d583500a5c0d1679dc90` on Windows 11 with Node 22.19.0 and Next.js 16.4.3.

---

## 1. Environment configuration and validation

- **Environment Variable Census**:
  - The codebase contains **64 distinct literal `process.env` property reads** spanning both the SlightNudge visual editor and legacy ShipCheck scanning modules (e.g., `DODO_PAYMENTS_API_KEY`, `ANTHROPIC_API_KEY`, `HYPERBROWSER_API_KEY`, `SLIGHTNUDGE_WORKSPACE_ROOT`, `NEXT_PUBLIC_SUPABASE_URL`).
- **Validation Deficit**:
  - **No centralized runtime environment validation**: The repository lacks an environment schema validator (such as Zod, `@t3-oss/env-nextjs`, or envalid) at application startup.
  - If required variables (e.g., `DODO_PAYMENTS_WEBHOOK_KEY`, `ADMIN_SECRET_KEY`) are missing, errors surface lazily at request runtime as unhandled exceptions or generic 500 responses rather than failing fast at boot.
- **Environment File Tracking**:
  - Audited repository confirms no `.env`, `.env.local`, or `.env.production` files are tracked in Git.
  - `.env.example` is present but only documents a fraction of the 64 actively queried variables.

---

## 2. Health checks and container orchestration

- **Absence of Health / Liveness Probes**:
  - There is **no `/api/health` or `/healthz` route** in `app/api/`.
  - In containerized deployments (Docker, AWS ECS, Kubernetes, Railway, Fly.io), the orchestrator cannot verify whether the Next.js process is initialized and ready to serve traffic without hitting user-facing pages or guarded API endpoints (which return 403 or 501 in production).
- **Remediation**:
  - Implement a lightweight `app/api/health/route.ts` returning `{ status: 'ok', timestamp: Date.now() }` with HTTP 200 without requiring CSRF mutation tokens or session cookies.

---

## 3. Error boundaries and failure recovery

- **Complete Absence of Next.js Error Boundaries**:
  - The application has **zero `error.tsx` or `global-error.tsx` files** across its route tree (`app/error.tsx`, `app/global-error.tsx`, `app/editor/error.tsx`, `app/studio/error.tsx`).
- **Production Impact**:
  - If an unhandled React error occurs during client render (e.g. malformed AST received from the iframe bridge, unexpected DOM state, or invalid color hex string in `AppearanceControls`), the entire Next.js component tree unmounts.
  - Users are presented with Next.js's raw default crash screen ("Application error: a client-side exception has occurred") with no user recovery action or "Return to Workspace" button.

---

## 4. Structured logging and PII hygiene

- **Unstructured Console Logging**:
  - Over 49 unstructured `console.log`, `console.warn`, and `console.error` calls are scattered throughout client and server code.
  - Logs are emitted as plain strings rather than structured JSON (e.g., `{ level, timestamp, correlationId, component, message }`).
- **Information Leakage**:
  - Several backend route handlers log raw exception messages (`err.message`) to standard output. While no passwords or raw API keys were logged in the sampled runs, customer email addresses and file system absolute paths (`C:\dev\...`) can appear in server output during error conditions.

---

## 5. Graceful shutdown and process lifecycle

- **Signal Handling**:
  - The Next.js web process relies on default Node.js exit semantics for `SIGINT` and `SIGTERM`.
  - In Phase 5 reliability testing, force-killing the process mid-operation left temporary lock files (`.slightnudge/pending/*.lock`) in place until the next startup invocation cleaned them via `reconcilePendingEdits`.
- **Docker Preview Cleanup**:
  - When the editor launches temporary Docker preview containers (`docker-preview.ts`), stopping the dev server via abrupt termination (`Ctrl+C` or `taskkill`) does not execute Docker container removal hooks. Orphaned preview containers may continue running until manually pruned via `docker rm -f`.

---

## 6. Continuous integration and release automation (CI/CD)

- **Missing CI/CD Configuration**:
  - **No `.github/workflows` directory exists** in the repository.
  - No automated CI pipeline runs on pull requests or commits.
  - Pull requests can introduce TypeScript errors, broken tests, or syntax regressions without automated gatekeeper checks.
- **Release Automation**:
  - Package manifest has no automated semantic versioning (`semantic-release` or `changesets`).
  - No automated Docker image build or deployment pipeline is configured.

---

## 7. Fresh-install audit (README walkthrough)

Following the README literally from a clean repository clone:
```bash
npm install
npm run dev
```
- **Observations & Friction**:
  1. `npm install` installs 126 packages cleanly with zero script execution errors on Windows.
  2. `npm run build` in an offline or proxy-restricted environment immediately fails with exit code 1 because Next.js attempts to fetch Google Fonts (`Geist`, `Inter`) from `fonts.googleapis.com` during the build step.
  3. Workaround: Requires setting `NEXT_FONT_GOOGLE_MOCKED_RESPONSES` to bypass Google Fonts network fetching.
  4. The dev command `npm run dev` starts on `127.0.0.1:3000` using `--webpack`. Webpack emits 9 warnings regarding `createRequire` in `lib/slightnudge/tailwind-verifier.ts`.

---

## 8. Billing flow and Dodo webhook review

- **HMAC Signature Verification**:
  - Production enforcement is verified: In production (`NODE_ENV === 'production'`), `verifyDodoWebhook` requires `DODO_PAYMENTS_WEBHOOK_KEY` and uses `standardwebhooks` to verify HMAC signatures.
  - **Security Flaw in Non-Production**: Line 85 of `lib/payments/dodo.ts`:
    ```ts
    if (process.env.NODE_ENV !== 'production') {
      try { return JSON.parse(payload); } catch(e) { ... }
    }
    ```
    If an environment is deployed without explicitly setting `NODE_ENV=production` (e.g., staging or QA), signature verification is completely bypassed, and arbitrary unauthenticated POST requests can fulfill scan payments.
- **Idempotency & Replay Handling**:
  - Handled via `fulfillScanPayment`: Multiple deliveries of the same payment ID return `duplicate_skipped` without double-crediting.
- **Automated Refund Handler**:
  - `triggerAutomaticSystemRefund` automatically calls Dodo's refund endpoint and updates order status to `refunded` if a processing run fails.

---

## 9. Legal, privacy, and third-party notices

- **Public Legal Pages**:
  - `/privacy`: Comprehensive privacy disclosure outlining data collection, analytics, and contact email.
  - `/terms`: Terms of service covering user rights, limitations of liability, and SaaS terms.
  - `/refunds`: Refund policy page detailing 14-day refund window and processing terms.
- **Third-Party License Notices**:
  - `docs/THIRD_PARTY.md` only mentions `fast-check`.
  - Phase 2 dependency audit identified 14 LGPL-bearing optional packages (`sharp`/`libvips`) and 12 MPL-2.0 packages (`lightningcss`). A production binary or hosted distribution must provide complete third-party attribution in compliance with open-source licenses.

---

## 10. Platform support matrix

| Platform / Runtime | Support Level | Status & Notes |
| --- | --- | --- |
| **Windows 11 (x64)** | Tier 1 (Primary) | Confirmed working. Windows path normalization, CRLF handling, and junctions verified. |
| **macOS (Apple Silicon / Intel)** | Tier 2 (Compatible) | Node 20/22 compatible. `fsevents` optional dependency present in lockfile. |
| **Linux (Ubuntu 22.04 / Debian)** | Tier 2 (Server/Docker) | Compatible. Docker previews use Linux containers. Symlink resolution handles standard Unix paths. |
| **Node.js 20 LTS** | Supported | Baseline LTS version. Compatible with all ts-morph and Next 16 APIs. |
| **Node.js 22 Current** | Tested & Validated | Audited environment runtime (Node 22.19.0). |
| **Node.js < 18** | Unsupported | Fails due to native `fetch`, `AbortSignal.timeout`, and `node:crypto` requirements. |
