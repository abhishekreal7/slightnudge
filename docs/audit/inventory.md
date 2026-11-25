# Phase 0 — Repository inventory

Target: design/editor-geometry-integration at b72ad9d2f89cf82382a8d583500a5c0d1679dc90. The main checkout is an inventory surface at 23e562c27910ccb2a0d4f953a3fb583cd1822fac with existing working changes.

- [Branches](evidence/branches.txt), [tags](evidence/tags.txt), [worktree registration](evidence/worktrees.txt), [worktree status and divergence](evidence/worktree-status.txt), [branch divergence](evidence/branch-divergence.txt). Divergence counts are audited HEAD vs. branch tip. Stale registrations remain in the worktree inventory.
- [File census](evidence/census.csv), [area and extension totals](evidence/census-summary.csv), [routes, scripts, configuration and environment names](evidence/surface-inventory.txt). Byte counts include Windows line endings. The environment census covers literal property reads and file existence.
- [Main Git baseline](evidence/main-before.txt) and [target Git baseline](evidence/target-before.txt).

## Product surfaces

| Area | Classification | Evidence |
| --- | --- | --- |
| Marketing, workspace, source editor, project import | Product | README lines 3–27 describe the local editor and public GitHub import. |
| Scanner, reports, checkout, payment webhooks, accounts and worker | Production risk scope | README lines 17 and 35 identify their ShipCheck heritage. The route inventory lists executable checkout, runs, sites, webhooks and admin routes. Actual deployment is unknown. |
| Analytics | Production risk scope | Analytics client/server modules and default funnel tests are present. Collection and consent require phase 9 review. |
| Fixtures, demo, spikes, labs and test tools | Internal | Tracked inventory and package scripts. App routes expose several fixture pages. |
| Deployment | Unknown | No tracked Actions workflow, root Dockerfile or Vercel configuration identified. The app can manage Docker preview containers. |

## Delivery models

| Model | Controls at audited HEAD | Boundaries to verify |
| --- | --- | --- |
| Local developer tool | Development and start scripts bind to 127.0.0.1. lib/slightnudge/auth.ts checks local Host, Origin and mutation token. The repository store derives local state from process.cwd(). | Imported apps and links cross trust boundaries. Verify filesystem and project scope, iframe message identity, local auth, build process isolation and recovery. README discloses that Docker previews run dependency scripts with network access. |
| Hosted multi-tenant editor | proxy.ts line 4 disables matched editing routes in production. Legacy account and payment paths have separate controls. | A hosted editor requires tenant-bound repository authorization and storage, worker isolation, independent preview origins, request limits, and concurrency controls. Local Host assumptions and cwd-based storage do not establish tenant isolation. |
| Desktop app | The local editor and project preview provide browser-side companion primitives. | No tracked desktop packaging or IPC implementation identified. A desktop model needs privileged IPC boundaries, preview and navigation isolation, workspace identity, signed distribution and updates. |

## Claims to verify

README lines 5 and 25–27 claim preview-before-write, history and Undo, public import, opt-in development-only Next instrumentation, Docker previews, and safe refusal of dynamic classes. Lines 18–33 give local install and build commands. docs/editor/STATE.md lines 9–51 records historical geometry, Move, resize, browser and performance results plus known harness failures and 2D transform limits. Each remains a claim until backed by this audit’s evidence. Compare docs/THIRD_PARTY.md with the dependency license inventory in phase 2.
