# Phase 2 — Dependencies and licenses

The npm registry audit reported four affected package nodes corresponding to two distinct advisories. The locked and installed versions matched for every installed locked package. The package manifest matched the three dependency sections in the v3 lockfile. All 223 locked package entries had integrity metadata and license metadata, and all required entries were present in the checked workspace installation. Clean Windows npm ci with lifecycle scripts disabled installed 126 packages and exited 0. Script execution and installs on other platforms remain phase 9 work. [Registry output](evidence/npm-audit.json), [license and lockfile inventory](evidence/dependency-inventory.json), [clean install output](evidence/npm-ci.txt)

| Advisory or node | Reachability judgement |
| --- | --- |
| Zod 4.6.5, high registry severity | Affected dependency is confirmed. Scanner schemas use arrays and the model JSON parser runs schema validation. The model call requests at most 4,096 output tokens. The sampled direct HTTP Zod schemas validate scalar fields. External exploitability is unverified and direct reachability was not identified in the sampled API schemas. [Advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) |
| minimatch 10.2.6, moderate registry severity | Affected dependency is confirmed. The editor uses ts-morph, with sampled source edit paths loading individual paths or provided source text. No app call directly takes a glob pattern. Indirect reachability via configuration, transitive callers or imported projects remains unverified. [Advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249) |
| @ts-morph/common 0.29.0 | Upstream dependency node for the same minimatch advisory. |
| ts-morph 28.0.0 | Direct dependency node for the same minimatch advisory. |

The registry reported 18 outdated entries, including Next, React, Playwright, Tailwind, and Zod. No deprecation markers occurred in the committed lockfile. Current registry deprecation metadata was not independently queried for all 223 entries. The lockfile flags two lifecycle-script packages, esbuild and macOS-optional fsevents. Installed package scripts and metadata are recorded separately in the dependency JSON. [Outdated output](evidence/npm-outdated.json), [package inventory](evidence/dependency-inventory.json)

License metadata includes 14 LGPL-bearing optional Sharp/libvips packages, 12 MPL-2.0 Lightning CSS packages and variants, and one CC-BY-4.0 entry. The checked-in third-party notice lists fast-check only. A release-specific check should determine what is distributed and which notices, source information and license terms accompany those artifacts. [Notice evidence](evidence/source-checks.txt), [license inventory](evidence/dependency-inventory.json)

Reproduce from the isolated archive using npm audit --json and npm outdated --json with npm_config_registry=https://registry.npmjs.org. For the clean install, copy only package.json and package-lock.json into a fresh folder without an existing dependency junction and run npm ci --ignore-scripts --no-audit --no-fund. The install verifies registry integrity for the selected Windows graph.
