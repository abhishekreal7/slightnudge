# Phase 6 — Performance

Windows, Node 22.19.0, Next 16.4.3. The pinned archive built with webpack and synthetic Google Font responses, and each server bound a fresh loopback port. The production measurements reflect this build, fallback font rendering, blocked external traffic and one lab machine. [Build](evidence/s3-p6-build.txt) · [Build exit](evidence/s3-p6-build-exit) · [Protected comparison](evidence/s3-p6-protected.txt)

| Production route | Lighthouse performance | LCP | CLS | TBT | Transferred total | Transferred JavaScript |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Home | 63 | 3.09 s | 0 | 1.70 s | 229,012 B | 149,513 B |
| Editor fit-view shell | 63 | 3.20 s | 0.012 | 1.59 s | 336,982 B | 254,512 B |

Lighthouse ran once per route under its default simulated mobile throttling. The first launcher attempt omitted creating the profile directory and failed before measurement. The corrected run produced both raw reports. In a separate unthrottled desktop Chromium sample using the `web-vitals` library, Home returned 1,372 ms LCP, 0 CLS and 56 ms INP after scripted input. The editor shell returned 612 ms LCP and 0.327 CLS, with no INP entry. The editor layout-shift samples are from different viewport and input conditions and warrant further tracing. [First launcher attempt](evidence/s3-p6-metrics) · [Home Lighthouse](evidence/s3-p6-lh-home.json) · [Editor Lighthouse](evidence/s3-p6-lh-editor.json) · [Web Vitals](evidence/s3-p6-vitals.json)

Phase 1 contains raw bundle sizes. Its manifest-derived JavaScript totals were 31,344 B for home and 335,951 B for editor, with 296,595 B of top-level CSS. Lighthouse above measures resource transfers observed on navigation, including shared assets, under its own page-loading conditions. [Static inventory](evidence/build-static-assets.csv) · [Route manifests](evidence/build-route-assets.json)

Production time to first successful home HTTP response was 846 ms. The editor shell could attach a canvas. Both sampled source API endpoints returned 501 on all 31 requests because production blocks the source API in `proxy.ts:4`. A first readiness probe incorrectly required a successful production token response and timed out. The retry used Home. In development, spawn to first successful token response was 7.05 s on the drag run and 18.70 s on the later API run. These samples include route compilation, polling and host load. [Production shell](evidence/s3-p6-prod-editor.png) · [Timing samples](evidence/s3-p6-metrics) · [Dev API](evidence/s3-p6-vitals.json)

| Endpoint and mode | Responses | Warm p50 / p95 |
| --- | --- | ---: |
| Token, production | 31 × 501 | 2.27 / 5.20 ms |
| Pages, production | 31 × 501 | 1.51 / 1.90 ms |
| Pages, dev | 31 × 200 | 20.27 / 34.83 ms |
| Repositories list, dev | 31 × 200 | 13.32 / 17.04 ms |

Warm percentiles use 30 sequential requests after excluding the first request to each endpoint. The development list requests ran against the disposable workspace without registered imported repositories. The production rows quantify the response from the guard. [Production samples](evidence/s3-p6-metrics) · [Development samples](evidence/s3-p6-vitals.json)

| Dev fixture | Source lines / descendants inside main | Navigation to ready | Drag animation frame interval p50 / p95 / max | Release to Preview response |
| --- | ---: | ---: | ---: | --- |
| Original | 15 / 57 | 14.12 s | 16.7 / 133.4 / 233.4 ms (117 intervals) | 2.50–14.04 s, three HTTP 200 responses |
| 2,000 appended spans | 2,017 / 2,058 | 16.76 s | 16.7 / 116.7 / 216.6 ms (82 intervals) | 6.25–8.35 s for two HTTP 200 responses, one HTTP 400 at 308 ms |

Playwright moved the same heading with three pointer gestures per fixture. The successful baseline class updates appeared 4.00–15.47 s after release. The two successful heavy-fixture updates appeared 7.68–9.34 s after release. The 400 did not update the class. The first heavy request ran after modifying the fixture on a running development server. Its response body was not captured, so the role of recompilation is a hypothesis. The first baseline navigation was cold and the later heavy navigation included recompilation. Reliability probes on the same machine overlapped these samples, and the gesture window includes automation and the held pointer. These timings establish behavior in this run. They leave the incremental cost of the larger fixture and the cause of long frames unverified. [Frame intervals and interaction samples](evidence/s3-p6-metrics) · [Development server output](evidence/s3-p6-dev.txt)

Coverage limits include field Web Vitals, production font metrics, statistically stable page or drag benchmarks, editable production interactions, external services and mutation API percentiles.
