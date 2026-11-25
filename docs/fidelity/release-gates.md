# Release gates

| Gate | Bar | Current audit |
|---|---|---|
| Native page fit | iframe and host width equal at normal editing widths, no scale or transform; measured viewport changes activate normal CSS breakpoints | Pass for the four Full-view samples. Broader project coverage open. |
| Public fit | zero horizontal page overflow on Home, Workspace, Guide and Pricing at 390, 768 and 1440 px | Fail at 768 on Guide and Pricing. |
| Identity | 0 wrong targets in at least 300 independently checked cases including portals and HMR | Open. |
| Rendering | Every supported preview matches saved computed styles and pixel divergence above tolerance is at most 0.1% | Open. |
| Locality and reversibility | 0 unintended writes, source spans exact, exact Undo, intended reflow declared, independent operations commute | Open beyond sampled cases. |
| Matrix and corpus | 0 false accepts or wrong results across audited cells; ≥300 Apply/Undo cases over ≥5 pinned permissive repos | Open. |
| Interaction | 0 lost drafts, duplicates, stuck overlays or stale overwrite across seeded sessions and process exits | Open. |
| Accessibility | 0 serious or critical axe findings, full keyboard path and accurate accessible names/value | Open. |
| Performance | p95 selection ≤100 ms, drag frame interval ≤20 ms, warm preview ≤350 ms under documented identical workloads | Open. |
