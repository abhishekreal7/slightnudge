# SlightNudge Sweep Log

- `2026-11-25` Branch decision: Re-based sweep worktree (`C:\dev\vibecheck\scratch\sweep-latest`, branch `feat/sweep-latest`) onto real latest `feat/visual-studio-framer` (`cde690b`) plus latest working tree snapshot (`5d994f6`) per owner instruction #6 option 1; `C:\dev\vibecheck` kept untouched.
- `2026-11-25` UI restoration (`a586fc1`): Restored `/icon.svg` + `SlightNudge` header brand in `windowMode` topbar and wired `textSizeCenterZone` vertical cursor scrub (`startFontSizeScrub`) with `Inset: 6px 12px` so handles and move grip never overlap.
- `2026-11-25` Ambiguity policy (Part 1 & 2): When a selected element has multiple conflicting utility tokens or missing source tokens, inspector controls display computed style fallback (`computed.*`) rather than guessing hardcoded defaults; unsupported operations in current mode disable with explicit plain reason.
- `2026-11-25` Structural draft parity: In `app/api/slightnudge/preview/route.ts`, `duplicate`, `delete`, `wrap` are gated off when `draft: true`; capability model exposes `duplicate`, `wrap`, `remove` status accurately per mode and refusal constraints.
- Part 3 baseline `sweep:quick` (`ce9a78f`) completed: elements=653, checks=2545, failures=540 across 16 clusters; entering Part 4 fix batches ordered by count/severity.
