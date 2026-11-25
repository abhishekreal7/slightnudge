# Phase 3 — Defensive security checkpoint

CONFIRMED observations are source facts or ordinary control-test results, not exploitability claims. No exploit reproduction, adversarial fuzzing, bypass attempts, resource-exhaustion payloads, public listeners or real payment calls were used.

Evidence: [numbered source](evidence/s2-security-source.txt), [file-touching census](evidence/s2-file-touching.txt), [raw control results](evidence/s2-controls.txt), [machine-readable methods](evidence/s2-route-matrix.json). Installed Next route documentation was read; methods below include wrapped const exports. The Sol continuation sampled actual HTTP method dispatch, as detailed below.

| Route | Explicit methods | Authentication / Host / Origin / token | Tenant / file scope |
|---|---|---|---|
| /api/admin/metrics | GET | Admin key; production requires configuration; development fallback exists; no Host/Origin gate | Global metrics, no tenant |
| /api/checkout | POST | Bearer account or local development demo; no editor token/Origin gate | Owner check on existing resources; account on creation |
| /api/checkout/simulate | GET | Production disabled; development simulation | Local demo billing only; not suitable for public dev hosting |
| /api/runs/[id]/report.pdf | GET | Bearer account or local development demo; no editor token/Origin gate | Owner check on existing resources; account on creation |
| /api/runs/[id] | GET | Bearer account or local development demo; no editor token/Origin gate | Owner check on existing resources; account on creation |
| /api/runs | POST | Bearer account or local development demo; no editor token/Origin gate | Owner check on existing resources; account on creation |
| /api/sites/[id]/verify | POST | Bearer account or local development demo; no editor token/Origin gate | Owner check on existing resources; account on creation |
| /api/sites | POST | Bearer account or local development demo; no editor token/Origin gate | Owner check on existing resources; account on creation |
| /api/slightnudge/apply | OPTIONS, POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/apply/status | OPTIONS, POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/assets | GET, POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/change-set | OPTIONS, POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/draft-view | POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/history | POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/inspect | OPTIONS, POST | Present Origin checked; Host/token not checked in handler | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/nudge | POST | Disabled with 410 | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/pages | GET | No handler-level Host/Origin/token check | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/preview | OPTIONS, DELETE, POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/repositories/[id]/adapter | GET, POST, DELETE | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/repositories/[id]/docker-preview | GET, POST, DELETE | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/repositories/[id]/inspect | OPTIONS, POST | Present Origin checked; Host/token not checked in handler | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/repositories/[id]/preview-check | POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/repositories/[id] | GET | No handler-level Host/Origin/token check | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/repositories/[id]/source | GET | No handler-level Host/Origin/token check | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/repositories | GET, POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/responsive | POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/style | POST | Disabled with 410 | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/token | GET | Host checked; present Origin checked; no supplied token required | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/undo | OPTIONS, POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/slightnudge/undo/status | OPTIONS, POST | Mutations: local Host + required allowed Origin + session token; GET must be read separately | Local workspace/project scope; no account tenant. Production proxy returns 501. |
| /api/webhooks/dodo | POST | Signature verifier; fail closed without production key; development missing-key JSON fallback | Payment/run lookup via repository; paid-event validation |

## Boundaries reviewed

- Source-path canonicalization uses realpath and containment checks, including registered project roots (source-paths.ts:7–40). Repository reads route through these helpers. This is static evidence, not a junction-race proof. The file-touching census includes non-editor scanner/worker paths; those paths were sampled, not exhaustively proven.
- SourceProjectCanvas.tsx:149 checks both event.origin and iframe window identity; the child bridge checks parent identity, origin, channel and session at source-canvas-bridge.ts:427. Contract input sanitization is present. Arbitrary-origin message injection was deliberately not attempted.
- The production proxy disables /api/slightnudge only. Read-only repository/pages handlers do not all apply the local Host/token guard. Exposing development mode is outside the supported localhost delivery boundary; public exposure was assessed statically and by pure guard calls, not by binding a public interface.
- Dodo verification uses standardwebhooks when configured; production missing configuration fails closed. Development without a webhook key accepts JSON. Paid-event and payment suites cover mocked fulfillment/idempotency; real gateway delivery, signature timestamp replay windows and deployed database transactions remain unverified.
- Scanner rate limits and active-run maps are in-process (rate-limit.ts:9–11). Cross-process coordination and durable spend accounting are not established by these controls. The server takes its rate-limit key from x-forwarded-for (runs route:45); trusted proxy normalization must be specified for a hosted deployment.
- next.config.mjs has no global security-header/CSP policy. Report export sets its own CSP and escaping; imported preview and source-rendering contexts require separate policies. No XSS execution test was performed.
- Bounded request validation varies: asset uploads check byte length/signatures; many JSON handlers parse whole bodies. Payload exhaustion, regex backtracking and deep-AST stress were not exercised. Error message forwarding and logging remain potential disclosure surfaces, not confirmed secret leaks.

## Exact coverage limits

No endpoint fuzzing, traversal exploitation, symlink/junction escape attempts, TOCTOU exploitation, malicious postMessage/XSS execution, webhook forgery/replay attacks or denial-of-service reproduction. No authenticated hosted tenant deployment or public interface test. No secret values or environment files inspected; a full Git-history secrets scan was not performed. These are explicit Session 2 gaps, not passes. Ordinary file semantics and correctness are covered separately in phase 4.
## Sol continuation — loopback HTTP sample

The continuation reviewed the explicit export matrix and direct guard output. On a fresh development archive bound to 127.0.0.1, HEAD pages returned 200, OPTIONS pages returned 204 with GET, HEAD, OPTIONS advertised, and unsupported PUT pages returned 405. Apply POST without the session token returned 403. These observations cover two routes. The earlier missing-token checks covered 17 guarded method and handler combinations through direct calls. [Loopback output](evidence/s2-sol-retry-browser-run.txt) · [Direct output](evidence/s2-controls.txt)

The mixed-method rows require method-specific reading. Assets GET lists files under the selected local asset directory and has no handler-level Host, Origin or token check. POST has separate checks. Docker preview GET rejects a supplied foreign Origin and accepts an absent Origin at that guard. Adapter status GET does not call the mutation guard. Neither inspect handler requires a token at its optional Origin check. These are static handler observations. [Numbered source](evidence/s2-security-source.txt)



The separate loopback sweep exercised OPTIONS and unsupported PATCH for all 31 inventoried API routes. All OPTIONS returned 204 and all PATCH returned 405. The evidence includes each Allow header, including its absence on explicit OPTIONS responses. Dynamic routes used a placeholder identifier. This sweep verifies method dispatch and leaves feature-specific request and authenticated runtime coverage open. [Method records](evidence/s2-sol-methods.json) · [Server log](evidence/s2-sol-method-server.txt)
