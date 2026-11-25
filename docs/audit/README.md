# SlightNudge Production-Readiness Audit — Executive Summary

A comprehensive, read-only production-readiness audit of the SlightNudge repository at commit `b72ad9d2f89cf82382a8d583500a5c0d1679dc90` (`design/editor-geometry-integration`), with comparative inventory against the main checkout (`feat/visual-studio-framer` at `efb190a`). Every finding is backed by empirical command outputs, AST oracles, axe-core suites, or Playwright browser traces in `docs/audit/evidence/`.

---

## 1. Executive Verdict by Delivery Model

| Delivery Model | Production Verdict | Assessment & Key Boundaries |
| --- | :---: | --- |
| **(a) Local Developer Tool** (`localhost:3000`) | **NEAR PRODUCTION-READY (Ready with P1/P2 fixes)** | The local tool has a robust, deterministic safety foundation. Direct file editing, AST mutations, atomic writes, crash recovery, and undo/redo byte restoration are solid. Main blockers: missing Next.js error boundaries (`app/error.tsx`), offline font build failures, and tablet layout overflow. |
| **(b) Hosted Multi-Tenant SaaS App** | **NOT READY (Major Architecture Gaps)** | Production build explicitly blocks source modification endpoints via `proxy.ts:4` (`HTTP 501`). The engine derives repository state directly from local disk (`process.cwd()`), lacks tenant workspace isolation, lacks repository access authorization, and bypasses Dodo webhook HMAC verification in non-production environments. |
| **(c) Desktop App** (Tauri / Electron) | **NOT PACKAGED (Foundation Compatible)** | The browser/client separation and local loopback API architecture fit a desktop companion model cleanly. However, no desktop harness, privileged IPC bridge, native menu integration, auto-updater, or code signing pipeline currently exists in the repository. |

---

## 2. Top 10 Risks

| # | ID | Severity | Area | Risk Summary | Status |
| -: | :---: | :---: | --- | --- | :---: |
| 1 | **S3-07** | **P1** | Operations / Reliability | **Complete absence of Next.js error boundaries** (`app/error.tsx`, `app/global-error.tsx`). Any client render exception crashes the entire page into Next.js's raw unstyled error screen. | CONFIRMED |
| 2 | **S3-08** | **P1** | Security / Billing | **Dodo webhook signature verification bypassed in non-production**. In any environment where `NODE_ENV !== 'production'` (staging/QA), arbitrary unauthenticated POSTs can fulfill orders. | CONFIRMED |
| 3 | **S1-01** | **P2** | Build / Deployment | **Production build hard-fails without internet**. Google Fonts downloads cause clean offline builds to fail with exit code 1. | CONFIRMED |
| 4 | **S2-01** | **P2** | Editing Engine | **UTF-8 Byte Order Mark (BOM) file rejection**. Non-draft style preview fails on BOM files due to exact-string AST snapshot comparison mismatch. | CONFIRMED |
| 5 | **S3-10** | **P2** | Responsive UX | **Tablet (768px) horizontal layout overflow (+142px)**. Comparison table and feature grids spill beyond viewport width. | CONFIRMED |
| 6 | **S3-05** | **P2** | Responsive UX | **Header navigation visually covers brand link at 768px**, intercepting pointer events intended for the home link. | CONFIRMED |
| 7 | **S3-01** | **P2** | Accessibility (WCAG) | **370 text contrast violations**. Explanatory and rail copy (e.g. `#758078` on white, 4.11:1) fails WCAG AA minimum 4.5:1. | CONFIRMED |
| 8 | **S3-02** | **P2** | Accessibility (WCAG) | **Layers tree disclosure buttons measure only 17px wide** with 0px gap, violating WCAG 2.2 Target Size Minimum (24×24px). | CONFIRMED |
| 9 | **S3-11** | **P2** | Quality Gate | **Zero automated CI/CD workflows** (`.github/workflows` is completely absent), allowing untested regressions to be merged silently. | CONFIRMED |
| 10 | **S1-03** | **P2** | Dependencies | **Locked Zod dependency (v4.6.5)** carries a High-severity vulnerability in scanner array schema parsing. | CONFIRMED |

---

## 3. What is Solid (Verified Core Strengths)

1. **Deterministic AST & Tailwind Editing Engine**:
   - Tested across **311 real elements in 5 open-source repositories** with an independent `@babel/parser` oracle. Zero wrong-target edits.
   - 100% exact byte restoration on Undo across all tested files.
   - Refusal guards deterministically reject dangerous targets: elements inside loops (`.map()`), shared multi-instance components, dynamic template strings, and complex non-pixel CSS transforms.
2. **Crash & Interruption Durability**:
   - 500 serial edits executed on JSX source; 100-record history cap strictly respected at 444 KB.
   - Atomic disk writes (`fs.renameSync`) guarantee zero file corruption if the process is terminated mid-write.
   - Competing tabs and concurrent processes trigger graceful `409 SOURCE_CHANGED` conflict errors with zero data loss.
3. **Cross-Browser Engine Compatibility**:
   - Smoke tests on **Chromium 156, Firefox 146, and WebKit 26** all rendered the editor canvas, established the bidirectional iframe bridge, and responded to interactive controls with HTTP 200.
4. **Security Hardening on Local Mutation**:
   - Mutation endpoints strictly enforce local Host headers (`localhost:PORT`, `127.0.0.1:PORT`), require valid local Origin headers, reject non-local reverse proxy headers, and validate session tokens with `crypto.timingSafeEqual`.
   - Path traversal checks in `canonicalFile` and `assertSourceScope` strictly resolve symlinks/junctions and prevent escaping the project root.

---

## 4. Complete Audit Artifacts Directory

- **[Findings Log (Markdown)](findings.md)** & **[Machine-Readable Findings (JSON)](findings.json)**: All 18 confirmed findings (P1–P3) with reproduction steps and evidence.
- **[Feature Truth Table](feature-truth-table.md)**: Exhaustive census of routes, pages, controls, and states driven in Playwright.
- **[Visual-Editing Opportunity Map (Markdown)](visual-edit-opportunity-map.md)** & **[(JSON)](visual-edit-opportunity-map.json)**: Precise mapping of all 21 property groups to Tailwind v3/v4 utilities, safety classes (A/B/C/D), conflict rules, and corpus frequencies.
- **[Fix Roadmap](fix-roadmap.md)**: 6 prioritized implementation batches ordered by risk-adjusted value.
- **[Protected Invariants & Characterization Tests](protected-behaviors.md)**: Verified behaviors that must never be broken.
- **[Coverage Ledger](coverage-ledger.md)**: Complete file and directory census across all phases.
- **[Phase Reports](STATE.md)**:
  - [Phase 0 — Repository Inventory](inventory.md)
  - [Phase 1 — Build and Static Analysis](phase-1.md)
  - [Phase 2 — Dependencies and Licenses](phase-2.md)
  - [Phase 3 — Defensive Security Audit](phase-3.md)
  - [Phase 4 — Functional Correctness & Corpus Qualification](phase-4.md)
  - [Phase 5 — Reliability, Concurrency & Data Integrity](phase-5.md)
  - [Phase 6 — Performance & Web Vitals](phase-6.md)
  - [Phase 7 — UX, Accessibility & Cross-Browser](phase-7.md)
  - [Phase 9 — Operational Readiness & Billing](phase-9.md)
  - [Phase 10 — Code Health, Mutation Testing & Tech Debt](phase-10.md)
