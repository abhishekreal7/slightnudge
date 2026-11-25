# Phase 1 — Build and static analysis

Windows, Node 22.19.0, npm 10.9.3, Next 16.4.3 and TypeScript 7.0.2. A Git archive of the pinned commit excluded root environment files and used a junction to the audited checkout's existing dependencies. Exact package versions were compared with the lockfile in phase 2.

| Check | Outcome |
| --- | --- |
| PowerShell .\node_modules\.bin\tsc.cmd --noEmit --incremental false | Exit 0. [Output](evidence/typecheck.txt) |
| npm run build with CI=1, NEXT_TELEMETRY_DISABLED=1, and HTTP and HTTPS proxies both set to http://127.0.0.1:1 | Exit 1. All four Google Fonts failed to download, as expected in the restricted-network run. [Output](evidence/build-offline.txt) |
| Same build with NEXT_FONT_GOOGLE_MOCKED_RESPONSES pointing to a synthetic font response module | Exit 0 and 46/46 pages generated. Nine webpack createRequire warnings. The synthetic response bypassed external downloads and did not verify font render or deployment. [Output](evidence/build-font-mock.txt) |
| ESLint audit profile targeting app, components, lib, worker and proxy.ts | Exit 0 with --no-inline-config, 106 complexity warnings and zero errors. Initial run found one directive for a React Hooks rule outside the audit profile. This profile checks selected correctness rules and complexity. [Audit output](evidence/eslint-audit.txt), [initial output](evidence/eslint.txt) |
| Madge --circular --warning --extensions ts,tsx --ts-config tsconfig.json app components lib worker proxy.ts | Two cycles and one skipped Tailwind import. The ownership cycle has runtime value imports. The reverse history/journal edge uses import type. [Output](evidence/madge.txt) |
| Knip --no-progress | 217 unused-file candidates in the default entrypoint scan. Standalone tests and the synthetic font file appeared in the result. Treat candidates as leads until entrypoints and script invocations are verified. [Output](evidence/knip.txt) |
| jscpd --min-lines 8 --min-tokens 70, targeting app, components, lib and worker | 21 clone groups and 340 duplicated lines, 1.01% of scanned lines. [Output](evidence/jscpd.txt), [pairs](evidence/jscpd/jscpd-report.json) |

## Source and bundle

The TypeScript AST scan found 167 explicit any nodes, 100 non-null assertions, 49 console calls, and no debugger statements or TS suppression directives across app, components, lib, worker and proxy.ts. It found four literal process.env property reads in client-marked files. These counts exclude implicit any, computed property reads, and non-code mentions. The editor workspace is 4,492 lines and the legacy overlay is 2,705. ESLint scored EditorWorkspace at 375 cyclomatic branches under its rule definition. Phase 10 will determine which architectural issues affect change safety. [Counts](evidence/static-counts.json), [line index](evidence/static-line-index.json), [sensitive primitive index](evidence/static-primitives.txt)

The production artifact had one 296,595-byte top-level CSS file. Client-reference manifests listed 335,951 JavaScript bytes across ten editor chunks and 31,344 bytes across four home chunks. These are raw sums of listed assets and omit shared initial assets outside those manifests, compression and actual transfer metrics. [Static assets](evidence/build-static-assets.csv), [client manifests](evidence/build-route-assets.json), [extraction output](evidence/build-route-assets.txt)

To reproduce the synthetic font response, create a CommonJS module whose exports are a Proxy with a get handler. The handler reads the family query parameter from the requested URL and returns a CSS font-face rule for that family with a synthetic WOFF2 URL. Next's font test hook returns dummy bytes for that non-file URL. Set NEXT_FONT_GOOGLE_MOCKED_RESPONSES to the module's absolute path before running the package build script.
