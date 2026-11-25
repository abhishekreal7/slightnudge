# Editor criteria scorecard

The owner’s native-viewport requirement governs. Reference behaviors are layered selection, keyboard access, explicit sizing intent and responsive preview. [Figma Layers](https://help.figma.com/hc/en-us/articles/360040449873-Select-layers-and-objects) · [Figma keyboard](https://help.figma.com/hc/en-us/articles/360040328653-Use-Figma-products-with-a-keyboard) · [Figma sizing](https://help.figma.com/hc/en-us/articles/360040451373-Guide-to-auto-layout-in-Figma) · [Framer preview](https://www.framer.com/help/articles/how-to-preview-your-site/).

0 = reproduced failure. 1 = source or targeted suite only. 2 = sampled browser pass. 3 = representative matrix passed. U = unverified.

| Measure | Bar | Score | Evidence |
|---|---|---:|---|
| Native Full width | Host and iframe match at 390/768/1440 | 2 | full-viewport.json |
| No Full scale | No scaling ancestors | 2 | full-viewport.json |
| Responsive CSS | Heading follows native CSS breakpoints | 2 | full-viewport.json |
| Tablet Guide | Zero horizontal overflow | 0 | tablet-independent.json |
| Tablet Pricing | Zero horizontal overflow | 0 | tablet-independent.json |
| Public Home | Fits at three widths | 2 | routes.json |
| Workspace layout | Fits at three widths | 2 | routes.json |
| Workspace entry | Home navigates to Workspace | 2 | navigation.json |
| Editor entry | Workspace connects real preview | 2 | navigation.json |
| Editor return | Returns through product link | 2 | navigation.json |
| Mobile menu | Workspace link can be tapped | 2 | navigation.json |
| Sample links | All anchors resolve | 0 | navigation.json |
| Zoom honesty | Full shows only applicable commands | 0 | NEW-002 |
| Gesture classification | All targeted outcomes match intent rules | 1 | targeted-tests.txt |
| Gesture cancellation | No source write and understandable result | 1 | NEW-004 |
| Assets action | Each insert-looking control has a handler | 0 | NEW-003 |
| Token byte locality | Whitespace and inverse preserved | 1 | targeted-tests.txt |
| Href form | Original quoting and syntax preserved | 1 | targeted-tests.txt |
| Draft feedback | Distinguish pending, Save and error | 1 | targeted-tests.txt |
| Scoped max width | Exact utility under matching scope | 1 | targeted-tests.txt |
| Selection identity | 0 wrong targets in 300 | U | Pending |
| Layer tree agreement | 300 DOM/AST comparisons | U | Pending |
| Portal identity | Correct owner after moving into a portal | U | Pending |
| HMR identity | Correct target after refresh | U | Pending |
| Hover error | ≤0.5 CSS px | U | Pending |
| Selection error | ≤0.5 CSS px | U | Pending |
| Transformed ancestor geometry | ≤0.5 CSS px | U | Pending |
| Sticky and fixed geometry | ≤0.5 CSS px on scroll | U | Pending |
| Handle hit area | ≥16 CSS px | U | Pending |
| Handle precision | 100% center hits | U | Pending |
| Snapping | Authored result matches guide | U | Pending |
| Multi-select | No unintended bulk change | U | Pending |
| Nudge | Exact intended edge and token | U | Pending |
| Keyboard | All supported operations reachable | U | Pending |
| No-op | Repeated value writes nothing | U | Pending |
| Commutation | Independent operations commute | U | Pending |
| Undo after restart | Exact restored bytes | U | Pending |
| Concurrency | One winning write and clear conflict | U | Pending |
| Latency | Warm preview p95 ≤350 ms | U | Pending |
| Drag frames | p95 interval ≤20 ms | U | Pending |
| Selection latency | p95 ≤100 ms | U | Pending |
| Accessibility | Zero serious or critical axe findings | U | Pending |
| Real corpus | ≥300 exact Apply and Undo runs | U | Pending |
| Cascade | No silently overridden proposals | U | Pending |
