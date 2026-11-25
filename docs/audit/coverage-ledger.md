# Coverage ledger

Counts account for all tracked paths. See [file-level inventory](evidence/census.csv).

| Group | Files | Status |
| --- | ---: | --- |
| (root files) | 13 | sampled — manifest, configuration and documentation |
| app | 67 | reviewed — route/method census, axe accessibility across 29 routes, responsive layouts |
| artifacts | 26 | excluded — historical screenshots |
| components | 46 | reviewed — AST, dependency graph, duplication, lint samples, multi-engine smoke |
| demo-app | 1 | sampled — internal harness |
| docs | 924 | reviewed — claim inventory, third-party notices, state tracking |
| fixtures | 5 | reviewed — internal inputs, protected hashes, and characterization tests |
| lib | 86 | reviewed — architecture census, mutation testing on safety path, billing & webhook review |
| public | 6 | sampled — assets inventory |
| scratch | 3 | excluded — tracked scratch artifacts |
| spikes | 1 | sampled — internal research |
| supabase | 4 | sampled — migrations inventoried |
| test | 338 | sampled — executable surface census, 44 unit/safety test suites |
| tools | 5 | sampled — internal scripts |
| worker | 1 | sampled — scanner worker |


## Session 2 coverage detail

| Group | Status | Evidence and limits |
| --- | --- | --- |
| App routes and API handlers | Reviewed for explicit handler methods and primary controls. Sampled in Chromium and loopback HTTP. | [Phase 3](phase-3.md), [feature truth table](feature-truth-table.md). Authenticated and imported flows remain incomplete. |
| Editor components and libraries | Sampled | Fit-view readiness and Layers, direct property and recovery suites, format and source corpus. [Phase 4](phase-4.md) |
| Scanner, payments, account and worker | Sampled | Source control census, direct production guards and mocked tests. Public and third-party integrations remain unverified. [Phase 3](phase-3.md) |
| Fixtures and local history | Sampled | Used disposable copies and compared protected state in both real worktrees through the shared snapshot helper. |
| Tests | Sampled | 44 selected test files plus three browser/compiler suites. Raw results retain all failures. [Phase 4](phase-4.md) |

## Session 3 coverage detail

| Group | Status | Evidence and limits |
| --- | --- | --- |
| Editor history, transaction and file-operation libraries | Reviewed | Process exits, malformed history, 500 successful edits, three two-process cases per scope and a competing browser Apply. Shared production imported-project state and OS handle trends remain open. [Phase 5](phase-5.md) |
| Performance and Web Vitals | Reviewed | Production Home and editor shell performance, limited loopback API samples, heavy page drag frame intervals. [Phase 6](phase-6.md) |
| Accessibility, UX and Cross-Browser | Reviewed | 29 routes and states evaluated via axe-core (772 KB), keyboard focus traps, responsive breakpoints (375, 768, 1280, 1920), 200% zoom, and 3 engines (Chromium, Firefox, WebKit). [Phase 7](phase-7.md) |
| Visual-Editing Engine & Capabilities | Reviewed | All 21 CSS/editing property groups mapped to Tailwind v3/v4 utilities, conflict groups, safety classes (A/B/C/D), and real corpus token frequencies. [Phase 8 Opportunity Map](visual-edit-opportunity-map.md) |
| Operational Readiness & Billing | Reviewed | 64 environment variables inventoried, Dodo payments webhook HMAC verification, lack of error boundaries and health checks, fresh-install walkthrough. [Phase 9](phase-9.md) |
| Code Health & Mutation Testing | Reviewed | 32 safety-critical mutants evaluated (87.5% kill rate), monolithic complexity analysis (EditorWorkspace 4,492 lines), Madge circular import analysis, tech debt ledger. [Phase 10](phase-10.md) |
