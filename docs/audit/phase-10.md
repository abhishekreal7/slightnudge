# Phase 10 — Code health and maintainability

Evaluated against the target repository at commit `b72ad9d2f89cf82382a8d583500a5c0d1679dc90`.

---

## 1. Mutation testing analysis

A targeted mutation sample of **32 safety-critical mutants** was executed across the core safety path (`source-paths.ts`, `auth.ts`, `translation.ts`, `ast-nudger.ts`, `appearance-values.ts`, `edit-history.ts`, `tailwind-verifier.ts`).

- **Total Mutants Tested**: 32
- **Mutants Killed**: 28 (**87.5% kill rate**)
- **Mutants Survived**: 4 (12.5% survival rate)
- Evidence: [Mutation test suite results](evidence/s3-p10-mutation.json)

### Analysis of surviving mutants
All 4 surviving mutants represent genuine test coverage gaps rather than dead code:
1. `MUT-14` (`lib/slightnudge/translation.ts:38`): Inverted bounds check (`bounds.minX > bounds.maxX || bounds.minY > bounds.maxY`) survived. No existing unit test constructs an inverted bounding box object to verify this refusal branch.
2. `MUT-23` (`lib/slightnudge/appearance-values.ts:10`): String length guard (`utility.length > 512`) in `parseGradient` survived. No test feeds an oversized arbitrary gradient string to verify ReDoS protection.
3. `MUT-25` (`lib/slightnudge/appearance-values.ts:23`): String length guard (`utility.length > 128`) in `parseShadow` survived. Missing test for oversized box-shadow utility inputs.
4. `MUT-31` (`lib/slightnudge/tailwind-verifier.ts:86`): Upper screen bound (`minWidth <= 3840`) in responsive scope discovery survived. No test provides an extreme ultra-wide breakpoint (e.g. 4K/8K custom screen) to assert that abnormal media queries are ignored.

---

## 2. Monolithic complexity hotspots

The repository exhibits severe concentration of state and logic in three monolithic UI files:

| File | Line Count | Cyclomatic Branches | Key Responsibilities & Risks |
| --- | ---: | ---: | --- |
| `components/slightnudge/EditorWorkspace.tsx` | **4,492 lines** | **375** | Manages all canvas state, active tools, selection, drag coordination, HMR synchronization, toast notifications, keyboard shortcuts, history stacks, and REST API calls. State changes trigger widespread re-renders. |
| `components/slightnudge/SlightNudgeOverlay.tsx` | **2,705 lines** | **184** | Renders selection rects, 8-point resize handles, padding/margin badges, nudge movement guides, and in-situ toolbar popovers. High DOM complexity overlaid on the preview iframe. |
| `lib/slightnudge/ast-nudger.ts` | **1,253 lines** | **142** | Core AST modification engine for JSX text, Tailwind class substitution, sibling reordering, and loop/component ownership detection. |
| `lib/slightnudge/source-canvas-bridge.ts` | **1,114 lines** | **96** | Bidirectional postMessage protocol serialization and coordinate translation between workspace and embedded preview iframe. |

### Refactoring Recommendations:
- Split `EditorWorkspace.tsx` into focused context providers: `EditorSelectionContext`, `EditorHistoryContext`, `EditorToolbarContext`, and `EditorBridgeContext`.
- Extract drag interaction math from `SlightNudgeOverlay.tsx` into pure headless gesture hooks.

---

## 3. Module boundary and import cycle analysis

Madge circular dependency analysis identified two cyclic dependency chains:
1. **Ownership Cycle**:
   - `lib/slightnudge/component-ownership.ts` ⇄ `lib/slightnudge/instance-ownership.ts`
   - Both modules import runtime functions from each other to resolve nested component hierarchies.
   - *Risk*: Risk of `undefined` reference during module initialization if import order changes.
2. **History / Journal Edge**:
   - `lib/slightnudge/edit-history.ts` ⇄ `lib/slightnudge/source-group-journal.ts`
   - Mitigated: Uses TypeScript `import type` across the boundary, preventing runtime evaluation cycles.

---

## 4. Static strictness and code smells

From the TypeScript AST audit in Phase 1:
- **`any` Types**: 167 explicit `any` annotations across application and library code.
- **Non-null Assertions (`!`)**: 100 non-null assertions, primarily in AST traversals (`child.getParent()!`) where parent/sibling presence is assumed rather than guarded.
- **Client-Side `process.env` Reads**: 4 direct `process.env` property reads in client components (`EditorWorkspace.tsx`, `client.ts`), which risk undefined evaluation if not prefixed with `NEXT_PUBLIC_`.
- **Duplicate Code (jscpd)**: 21 clone groups across 340 lines (1.01% duplication), primarily in AST attribute parsing helpers between image and icon handlers.

---

## 5. Technical debt ledger

| Debt Item | Location | Priority | Remediation Effort | Risk of Inaction |
| --- | --- | :---: | :---: | --- |
| Monolithic `EditorWorkspace` | `components/slightnudge/EditorWorkspace.tsx` | **P1** | 5 days | Regression-prone edits, high cognitive load, difficult automated testing |
| Missing React Error Boundaries | `app/error.tsx`, `app/global-error.tsx` | **P1** | 0.5 days | Full app crashes on minor client rendering exceptions |
| Circular Import Cycle | `component-ownership.ts` / `instance-ownership.ts` | **P2** | 1 day | Bundler initialization order failures, runtime undefined errors |
| Missing Liveness/Health Probe | `app/api/health/route.ts` | **P2** | 0.25 days | Deployment orchestrators unable to verify container health |
| Non-Production Webhook Bypass | `lib/payments/dodo.ts:85` | **P1** | 0.25 days | Security vulnerability in staging/QA environments |
| Legacy ShipCheck Modules | `lib/scanner`, `lib/anthropic`, `worker/` | **P3** | 3 days | Unused dependencies, dead code confusion, security surface area |
| Missing CI/CD Pipeline | `.github/workflows/ci.yml` | **P1** | 1 day | Broken builds and test regressions merged silently |
| Inconsistent Button Styling | `components/slightnudge/*.module.css` | **P2** | 1 day | Inconsistent border-radii (0px vs 8px vs 999px) and font mixing |
