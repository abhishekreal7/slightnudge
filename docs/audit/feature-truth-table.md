# Feature truth table

WORKING means the stated operation was observed. PARTIAL means only the stated part ran. UNVERIFIED records an uncovered action. Browser console, page errors, failed requests and control details are linked from each row.

| Page and probe | Status | Evidence |
|---|---|---|
| `/admin` | PARTIAL | HTTP 200, 8 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/dashboard` | PARTIAL | HTTP 200, 17 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/design` | PARTIAL | HTTP 200, 15 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/fixtures/1` | PARTIAL | HTTP 200, 28 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/fixtures/2` | PARTIAL | HTTP 200, 22 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/fixtures/3` | PARTIAL | HTTP 200, 20 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/fixtures/4` | PARTIAL | HTTP 200, 22 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/fixtures/5` | PARTIAL | HTTP 200, 20 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/fixtures` | PARTIAL | HTTP 200, 25 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/how-it-works` | PARTIAL | HTTP 200, 20 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/login` | PARTIAL | HTTP 200, 11 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/new` | PARTIAL | HTTP 200, 24 detected controls, 3 console warnings/errors, 0 page errors, 3 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/` | PARTIAL | HTTP 200, 24 detected controls, 3 console warnings/errors, 0 page errors, 3 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/pricing` | PARTIAL | HTTP 200, 21 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/privacy` | PARTIAL | HTTP 200, 4 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/refunds` | PARTIAL | HTTP 200, 4 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/runs/audit-missing` | PARTIAL | HTTP 200, 4 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/studio` | PARTIAL | HTTP 200, 0 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/studio/window` | PARTIAL | HTTP 200, 0 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/terms` | PARTIAL | HTTP 200, 4 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/workspace` | PARTIAL | HTTP 200, 15 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser-pages.json) |
| `/editor` | PARTIAL | HTTP 200, 2 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser2-pages.json) |
| `/r/audit-missing` | PARTIAL | HTTP 200, 7 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser2-pages.json) |
| `/runs/audit-missing` | PARTIAL | HTTP 200, 6 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser2-pages.json) |
| `/studio/audit-missing/edit` | PARTIAL | HTTP 200, 26 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser2-pages.json) |
| `/studio/audit-missing` | PARTIAL | HTTP 200, 6 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser2-pages.json) |
| `/studio/audit-missing/window` | PARTIAL | HTTP 200, 26 detected controls, 2 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser2-pages.json) |
| `/studio/preview/fixture-1` | PARTIAL | HTTP 200, 8 detected controls, 0 console warnings/errors, 0 page errors, 0 failed requests. [Capture](evidence/s2-browser2-pages.json) |

| Feature | Status | Evidence |
|---|---|---|
| Local fixture editor readiness | WORKING | Actual source preview attached. [Run](evidence/s2-sol-retry-browser-run.txt) |
| Layers toggle | WORKING | Button clicked and aria-expanded became true. [Run](evidence/s2-sol-retry-browser-run.txt) |
| Zoom menu, 100% selection | WORKING | Selected 100% in fit view. [Gesture run](evidence/s2-sol-gestures2-run.txt) |
| Change history | PARTIAL | Button clicked. Expected empty-state text was not demonstrated. [Run](evidence/s2-sol-retry-browser-run.txt) |
| Second tab and reload | WORKING | Both tabs reached the ready state. Draft persistence and concurrent edits remain unverified. [Run](evidence/s2-sol-retry-browser-run.txt) |
| BOM file, normal style preview outside draft mode | BROKEN | 400 with source-changed error. Same fixture passed without BOM. [Run](evidence/s2-sol-bom-route.txt) |
| BOM file, draft style Preview / Apply / Undo | WORKING | Successful handler preview and engine Apply/Undo, with BOM preserved. [Run](evidence/s2-sol-bom-route.txt) |
| Live imported repository, shortcuts and remaining settings, saved-edit UI Undo, loading and error transitions, scanner/payment happy paths | UNVERIFIED | Section below lists rendered controls. Unit coverage is in [Phase 4](phase-4.md). |
| Fixture Move preview, draft Undo and Redo, then Save | WORKING | The preview changed iframe classes without a source write. Undo and Redo restored the expected class states. Save wrote the fixture, and a second tab loaded the saved classes. [Run](evidence/s2-sol-gestures2-run.txt) |

## API inventory

Every row also has an OPTIONS 204 and unsupported PATCH 405 observation. Behavior of individual operations is listed separately. [Loopback method records](evidence/s2-sol-methods.json)

| Handler | Methods | Status |
|---|---|---|
| `/api/admin/metrics` | GET | UNVERIFIED as a complete endpoint flow |
| `/api/checkout` | POST | UNVERIFIED as a complete endpoint flow |
| `/api/checkout/simulate` | GET | UNVERIFIED as a complete endpoint flow |
| `/api/runs/[id]/report.pdf` | GET | UNVERIFIED as a complete endpoint flow |
| `/api/runs/[id]` | GET | UNVERIFIED as a complete endpoint flow |
| `/api/runs` | POST | UNVERIFIED as a complete endpoint flow |
| `/api/sites/[id]/verify` | POST | UNVERIFIED as a complete endpoint flow |
| `/api/sites` | POST | UNVERIFIED as a complete endpoint flow |
| `/api/slightnudge/apply` | OPTIONS, POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/apply/status` | OPTIONS, POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/assets` | GET, POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/change-set` | OPTIONS, POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/draft-view` | POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/history` | POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/inspect` | OPTIONS, POST | UNVERIFIED as a complete endpoint flow |
| `/api/slightnudge/nudge` | POST | UNVERIFIED as a complete endpoint flow |
| `/api/slightnudge/pages` | GET | PARTIAL. Expected HTTP methods sampled. [Run](evidence/s2-sol-retry-browser-run.txt) |
| `/api/slightnudge/preview` | OPTIONS, DELETE, POST | PARTIAL. DELETE, POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/repositories/[id]/adapter` | GET, POST, DELETE | PARTIAL. POST, DELETE missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/repositories/[id]/docker-preview` | GET, POST, DELETE | PARTIAL. POST, DELETE missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/repositories/[id]/inspect` | OPTIONS, POST | UNVERIFIED as a complete endpoint flow |
| `/api/slightnudge/repositories/[id]/preview-check` | POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/repositories/[id]` | GET | UNVERIFIED as a complete endpoint flow |
| `/api/slightnudge/repositories/[id]/source` | GET | UNVERIFIED as a complete endpoint flow |
| `/api/slightnudge/repositories` | GET, POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/responsive` | POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/style` | POST | UNVERIFIED as a complete endpoint flow |
| `/api/slightnudge/token` | GET | UNVERIFIED as a complete endpoint flow |
| `/api/slightnudge/undo` | OPTIONS, POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/slightnudge/undo/status` | OPTIONS, POST | PARTIAL. POST missing-token denial. [Direct handler evidence](evidence/s2-controls.txt) |
| `/api/webhooks/dodo` | POST | UNVERIFIED as a complete endpoint flow |

## Rendered control census

Each row represents a rendered control from a pre-handoff browser sweep. Its behavior remains UNVERIFIED in this census. Separately driven controls are listed above.

| Page | Control | Type | Initial state |
|---|---|---|---|
| /admin | SlightNudge home | A | Enabled |
| /admin | Open navigation | BUTTON | Enabled |
| /admin | About SlightNudge | A | Enabled |
| /admin | Projects | A | Enabled |
| /admin | (unnamed) | INPUT | Enabled |
| /admin | Sign in | BUTTON | Enabled |
| /admin | Open issues overlay | BUTTON | Enabled |
| /admin | Collapse issues badge | BUTTON | Enabled |
| /dashboard | SlightNudge home | A | Enabled |
| /dashboard | Collapse sidebar | BUTTON | Enabled |
| /dashboard | Projects— | BUTTON | Enabled |
| /dashboard | Playground | A | Enabled |
| /dashboard | How it works | A | Enabled |
| /dashboard | Import project | BUTTON | Enabled |
| /dashboard | All projects | BUTTON | Enabled |
| /dashboard | Imported | BUTTON | Enabled |
| /dashboard | Playground | BUTTON | Enabled |
| /dashboard | Search projects | INPUT | Enabled |
| /dashboard | Explore the editing workflow | A | Enabled |
| /dashboard | Close import | BUTTON | Enabled |
| /dashboard | (unnamed) | INPUT | Enabled |
| /dashboard | Cancel | BUTTON | Enabled |
| /dashboard | Import repository | BUTTON | Enabled |
| /dashboard | Open issues overlay | BUTTON | Enabled |
| /dashboard | Collapse issues badge | BUTTON | Enabled |
| /design | SlightNudge home | A | Enabled |
| /design | Open navigation | BUTTON | Enabled |
| /design | About SlightNudge | A | Enabled |
| /design | Projects | A | Enabled |
| /design | Default action | BUTTON | Enabled |
| /design | Hover preview | BUTTON | Enabled |
| /design | Focus state | BUTTON | Enabled |
| /design | Loading | BUTTON | Disabled |
| /design | Disabled | BUTTON | Disabled |
| /design | (unnamed) | INPUT | Enabled |
| /design | (unnamed) | INPUT | Enabled |
| /design | (unnamed) | INPUT | Enabled |
| /design | Copy fix prompt | BUTTON | Enabled |
| /design | Open issues overlay | BUTTON | Enabled |
| /design | Collapse issues badge | BUTTON | Enabled |
| /fixtures/1 | On | BUTTON | Enabled |
| /fixtures/1 | Back to projects | A | Enabled |
| /fixtures/1 | Back to projects | A | Enabled |
| /fixtures/1 | Projects | A | Enabled |
| /fixtures/1 | Desktop preview | BUTTON | Enabled |
| /fixtures/1 | Tablet preview | BUTTON | Enabled |
| /fixtures/1 | Mobile preview | BUTTON | Enabled |
| /fixtures/1 | Zoom out | BUTTON | Enabled |
| /fixtures/1 | Reset zoom | BUTTON | Enabled |
| /fixtures/1 | Zoom in | BUTTON | Enabled |
| /fixtures/1 | Undo | BUTTON | Enabled |
| /fixtures/1 | Pages | BUTTON | Enabled |
| /fixtures/1 | Layers | BUTTON | Enabled |
| /fixtures/1 | + | BUTTON | Disabled |
| /fixtures/1 | 1Product overview | A | Enabled |
| /fixtures/1 | 2Feature section | A | Enabled |
| /fixtures/1 | 3Pricing panel | A | Enabled |
| /fixtures/1 | 4Customer cards | A | Enabled |
| /fixtures/1 | 5Responsive layout | A | Enabled |
| /fixtures/1 | All projects | A | Enabled |
| /fixtures/1 | Get started → | A | Enabled |
| /fixtures/1 | n northstar | A | Enabled |
| /fixtures/1 | Product | A | Enabled |
| /fixtures/1 | Pricing | A | Enabled |
| /fixtures/1 | Resources | A | Enabled |
| /fixtures/1 | Log in ↗ | A | Enabled |
| /fixtures/1 | Open issues overlay | BUTTON | Enabled |
| /fixtures/1 | Collapse issues badge | BUTTON | Enabled |
| /fixtures/2 | On | BUTTON | Enabled |
| /fixtures/2 | Back to projects | A | Enabled |
| /fixtures/2 | Back to projects | A | Enabled |
| /fixtures/2 | Projects | A | Enabled |
| /fixtures/2 | Desktop preview | BUTTON | Enabled |
| /fixtures/2 | Tablet preview | BUTTON | Enabled |
| /fixtures/2 | Mobile preview | BUTTON | Enabled |
| /fixtures/2 | Zoom out | BUTTON | Enabled |
| /fixtures/2 | Reset zoom | BUTTON | Enabled |
| /fixtures/2 | Zoom in | BUTTON | Enabled |
| /fixtures/2 | Undo | BUTTON | Enabled |
| /fixtures/2 | Pages | BUTTON | Enabled |
| /fixtures/2 | Layers | BUTTON | Enabled |
| /fixtures/2 | + | BUTTON | Disabled |
| /fixtures/2 | 1Product overview | A | Enabled |
| /fixtures/2 | 2Feature section | A | Enabled |
| /fixtures/2 | 3Pricing panel | A | Enabled |
| /fixtures/2 | 4Customer cards | A | Enabled |
| /fixtures/2 | 5Responsive layout | A | Enabled |
| /fixtures/2 | All projects | A | Enabled |
| /fixtures/2 | Open issues overlay | BUTTON | Enabled |
| /fixtures/2 | Collapse issues badge | BUTTON | Enabled |
| /fixtures/3 | On | BUTTON | Enabled |
| /fixtures/3 | Back to projects | A | Enabled |
| /fixtures/3 | Back to projects | A | Enabled |
| /fixtures/3 | Projects | A | Enabled |
| /fixtures/3 | Desktop preview | BUTTON | Enabled |
| /fixtures/3 | Tablet preview | BUTTON | Enabled |
| /fixtures/3 | Mobile preview | BUTTON | Enabled |
| /fixtures/3 | Zoom out | BUTTON | Enabled |
| /fixtures/3 | Reset zoom | BUTTON | Enabled |
| /fixtures/3 | Zoom in | BUTTON | Enabled |
| /fixtures/3 | Undo | BUTTON | Enabled |
| /fixtures/3 | Pages | BUTTON | Enabled |
| /fixtures/3 | Layers | BUTTON | Enabled |
| /fixtures/3 | + | BUTTON | Disabled |
| /fixtures/3 | 1Product overview | A | Enabled |
| /fixtures/3 | 2Feature section | A | Enabled |
| /fixtures/3 | 3Pricing panel | A | Enabled |
| /fixtures/3 | 4Customer cards | A | Enabled |
| /fixtures/3 | 5Responsive layout | A | Enabled |
| /fixtures/3 | All projects | A | Enabled |
| /fixtures/4 | On | BUTTON | Enabled |
| /fixtures/4 | Back to projects | A | Enabled |
| /fixtures/4 | Back to projects | A | Enabled |
| /fixtures/4 | Projects | A | Enabled |
| /fixtures/4 | Desktop preview | BUTTON | Enabled |
| /fixtures/4 | Tablet preview | BUTTON | Enabled |
| /fixtures/4 | Mobile preview | BUTTON | Enabled |
| /fixtures/4 | Zoom out | BUTTON | Enabled |
| /fixtures/4 | Reset zoom | BUTTON | Enabled |
| /fixtures/4 | Zoom in | BUTTON | Enabled |
| /fixtures/4 | Undo | BUTTON | Enabled |
| /fixtures/4 | Pages | BUTTON | Enabled |
| /fixtures/4 | Layers | BUTTON | Enabled |
| /fixtures/4 | + | BUTTON | Disabled |
| /fixtures/4 | 1Product overview | A | Enabled |
| /fixtures/4 | 2Feature section | A | Enabled |
| /fixtures/4 | 3Pricing panel | A | Enabled |
| /fixtures/4 | 4Customer cards | A | Enabled |
| /fixtures/4 | 5Responsive layout | A | Enabled |
| /fixtures/4 | All projects | A | Enabled |
| /fixtures/4 | Open issues overlay | BUTTON | Enabled |
| /fixtures/4 | Collapse issues badge | BUTTON | Enabled |
| /fixtures/5 | On | BUTTON | Enabled |
| /fixtures/5 | Back to projects | A | Enabled |
| /fixtures/5 | Back to projects | A | Enabled |
| /fixtures/5 | Projects | A | Enabled |
| /fixtures/5 | Desktop preview | BUTTON | Enabled |
| /fixtures/5 | Tablet preview | BUTTON | Enabled |
| /fixtures/5 | Mobile preview | BUTTON | Enabled |
| /fixtures/5 | Zoom out | BUTTON | Enabled |
| /fixtures/5 | Reset zoom | BUTTON | Enabled |
| /fixtures/5 | Zoom in | BUTTON | Enabled |
| /fixtures/5 | Undo | BUTTON | Enabled |
| /fixtures/5 | Pages | BUTTON | Enabled |
| /fixtures/5 | Layers | BUTTON | Enabled |
| /fixtures/5 | + | BUTTON | Disabled |
| /fixtures/5 | 1Product overview | A | Enabled |
| /fixtures/5 | 2Feature section | A | Enabled |
| /fixtures/5 | 3Pricing panel | A | Enabled |
| /fixtures/5 | 4Customer cards | A | Enabled |
| /fixtures/5 | 5Responsive layout | A | Enabled |
| /fixtures/5 | All projects | A | Enabled |
| /fixtures | On | BUTTON | Enabled |
| /fixtures | Back to projects | A | Enabled |
| /fixtures | Back to projects | A | Enabled |
| /fixtures | Projects | A | Enabled |
| /fixtures | Desktop preview | BUTTON | Enabled |
| /fixtures | Tablet preview | BUTTON | Enabled |
| /fixtures | Mobile preview | BUTTON | Enabled |
| /fixtures | Zoom out | BUTTON | Enabled |
| /fixtures | Reset zoom | BUTTON | Enabled |
| /fixtures | Zoom in | BUTTON | Enabled |
| /fixtures | Undo | BUTTON | Enabled |
| /fixtures | Pages | BUTTON | Enabled |
| /fixtures | Layers | BUTTON | Enabled |
| /fixtures | + | BUTTON | Disabled |
| /fixtures | 1Product overview | A | Enabled |
| /fixtures | 2Feature section | A | Enabled |
| /fixtures | 3Pricing panel | A | Enabled |
| /fixtures | 4Customer cards | A | Enabled |
| /fixtures | 5Responsive layout | A | Enabled |
| /fixtures | All projects | A | Enabled |
| /fixtures | 1. Plain static classNamefixtures/1-plain-static.tsx | A | Enabled |
| /fixtures | 2. Several utilities in one classNamefixtures/2-several-utilities.tsx | A | Enabled |
| /fixtures | 3. className built with cn()/clsx and a conditionfixtures/3-conditional-cn.tsx | A | Enabled |
| /fixtures | 4. One component rendered twice with different propsfixtures/4-shared-component.tsx | A | Enabled |
| /fixtures | 5. Responsive classes (md:, lg:)fixtures/5-responsive-classes.tsx | A | Enabled |
| /how-it-works | SlightNudge home | A | Enabled |
| /how-it-works | Open navigation | BUTTON | Enabled |
| /how-it-works | Home | A | Enabled |
| /how-it-works | Workflow | A | Enabled |
| /how-it-works | Source editing | A | Enabled |
| /how-it-works | Product | A | Enabled |
| /how-it-works | Pricing | A | Enabled |
| /how-it-works | Guide | A | Enabled |
| /how-it-works | Open playground | A | Enabled |
| /how-it-works | Open the playground | A | Enabled |
| /how-it-works | SlightNudge home | A | Enabled |
| /how-it-works | Home | A | Enabled |
| /how-it-works | Workflow | A | Enabled |
| /how-it-works | Source | A | Enabled |
| /how-it-works | Product | A | Enabled |
| /how-it-works | Pricing | A | Enabled |
| /how-it-works | Guide | A | Enabled |
| /how-it-works | Open playground | A | Enabled |
| /how-it-works | Privacy policy | A | Enabled |
| /how-it-works | Terms of service | A | Enabled |
| /login | SlightNudge home | A | Enabled |
| /login | Open navigation | BUTTON | Enabled |
| /login | About SlightNudge | A | Enabled |
| /login | Projects | A | Enabled |
| /login | SlightNudge | A | Enabled |
| /login | local editor | A | Enabled |
| /login | (unnamed) | INPUT | Enabled |
| /login | (unnamed) | INPUT | Enabled |
| /login | Sign in | BUTTON | Disabled |
| /login | Create an account | BUTTON | Enabled |
| /login | Forgot password? | BUTTON | Enabled |
| /new | SlightNudge home | A | Enabled |
| /new | Open navigation | BUTTON | Enabled |
| /new | Home | A | Enabled |
| /new | Workflow | A | Enabled |
| /new | Source editing | A | Enabled |
| /new | Product | A | Enabled |
| /new | Pricing | A | Enabled |
| /new | Guide | A | Enabled |
| /new | Open playground | A | Enabled |
| /new | Open playground | A | Enabled |
| /new | How it works | A | Enabled |
| /new | Try the playground | A | Enabled |
| /new | Open the playground | A | Enabled |
| /new | Open playground | A | Enabled |
| /new | SlightNudge home | A | Enabled |
| /new | Home | A | Enabled |
| /new | Workflow | A | Enabled |
| /new | Source | A | Enabled |
| /new | Product | A | Enabled |
| /new | Pricing | A | Enabled |
| /new | Guide | A | Enabled |
| /new | Open playground | A | Enabled |
| /new | Privacy policy | A | Enabled |
| /new | Terms of service | A | Enabled |
| / | SlightNudge home | A | Enabled |
| / | Open navigation | BUTTON | Enabled |
| / | Home | A | Enabled |
| / | Workflow | A | Enabled |
| / | Source editing | A | Enabled |
| / | Product | A | Enabled |
| / | Pricing | A | Enabled |
| / | Guide | A | Enabled |
| / | Open playground | A | Enabled |
| / | Open playground | A | Enabled |
| / | How it works | A | Enabled |
| / | Try the playground | A | Enabled |
| / | Open the playground | A | Enabled |
| / | Open playground | A | Enabled |
| / | SlightNudge home | A | Enabled |
| / | Home | A | Enabled |
| / | Workflow | A | Enabled |
| / | Source | A | Enabled |
| / | Product | A | Enabled |
| / | Pricing | A | Enabled |
| / | Guide | A | Enabled |
| / | Open playground | A | Enabled |
| / | Privacy policy | A | Enabled |
| / | Terms of service | A | Enabled |
| /pricing | SlightNudge home | A | Enabled |
| /pricing | Open navigation | BUTTON | Enabled |
| /pricing | Home | A | Enabled |
| /pricing | Workflow | A | Enabled |
| /pricing | Source editing | A | Enabled |
| /pricing | Product | A | Enabled |
| /pricing | Pricing | A | Enabled |
| /pricing | Guide | A | Enabled |
| /pricing | Open playground | A | Enabled |
| /pricing | Open the playground | A | Enabled |
| /pricing | See current product limits | A | Enabled |
| /pricing | SlightNudge home | A | Enabled |
| /pricing | Home | A | Enabled |
| /pricing | Workflow | A | Enabled |
| /pricing | Source | A | Enabled |
| /pricing | Product | A | Enabled |
| /pricing | Pricing | A | Enabled |
| /pricing | Guide | A | Enabled |
| /pricing | Open playground | A | Enabled |
| /pricing | Privacy policy | A | Enabled |
| /pricing | Terms of service | A | Enabled |
| /privacy | SlightNudge home | A | Enabled |
| /privacy | Open navigation | BUTTON | Enabled |
| /privacy | About SlightNudge | A | Enabled |
| /privacy | Projects | A | Enabled |
| /refunds | SlightNudge home | A | Enabled |
| /refunds | Open navigation | BUTTON | Enabled |
| /refunds | About SlightNudge | A | Enabled |
| /refunds | Projects | A | Enabled |
| /runs/audit-missing | SlightNudge home | A | Enabled |
| /runs/audit-missing | Open navigation | BUTTON | Enabled |
| /runs/audit-missing | About SlightNudge | A | Enabled |
| /runs/audit-missing | Projects | A | Enabled |
| /terms | SlightNudge home | A | Enabled |
| /terms | Open navigation | BUTTON | Enabled |
| /terms | About SlightNudge | A | Enabled |
| /terms | Projects | A | Enabled |
| /workspace | SlightNudge home | A | Enabled |
| /workspace | Collapse sidebar | BUTTON | Enabled |
| /workspace | Projects— | BUTTON | Enabled |
| /workspace | Playground | A | Enabled |
| /workspace | How it works | A | Enabled |
| /workspace | Import project | BUTTON | Enabled |
| /workspace | All projects | BUTTON | Enabled |
| /workspace | Imported | BUTTON | Enabled |
| /workspace | Playground | BUTTON | Enabled |
| /workspace | Search projects | INPUT | Enabled |
| /workspace | Explore the editing workflow | A | Enabled |
| /workspace | Close import | BUTTON | Enabled |
| /workspace | (unnamed) | INPUT | Enabled |
| /workspace | Cancel | BUTTON | Enabled |
| /workspace | Import repository | BUTTON | Enabled |
| /editor | Open issues overlay | BUTTON | Enabled |
| /editor | Collapse issues badge | BUTTON | Enabled |
| /r/audit-missing | SlightNudge home | A | Enabled |
| /r/audit-missing | Open navigation | BUTTON | Enabled |
| /r/audit-missing | About SlightNudge | A | Enabled |
| /r/audit-missing | Projects | A | Enabled |
| /r/audit-missing | Run scan on your site | A | Enabled |
| /r/audit-missing | Open issues overlay | BUTTON | Enabled |
| /r/audit-missing | Collapse issues badge | BUTTON | Enabled |
| /runs/audit-missing | SlightNudge home | A | Enabled |
| /runs/audit-missing | Open navigation | BUTTON | Enabled |
| /runs/audit-missing | About SlightNudge | A | Enabled |
| /runs/audit-missing | Projects | A | Enabled |
| /runs/audit-missing | Open issues overlay | BUTTON | Enabled |
| /runs/audit-missing | Collapse issues badge | BUTTON | Enabled |
| /studio/audit-missing/edit | Close layers | BUTTON | Enabled |
| /studio/audit-missing/edit | SlightNudge | A | Enabled |
| /studio/audit-missing/edit | Layers | BUTTON | Enabled |
| /studio/audit-missing/edit | Search layers | INPUT | Enabled |
| /studio/audit-missing/edit | Move editing toolbar | BUTTON | Enabled |
| /studio/audit-missing/edit | Back to Studio | A | Enabled |
| /studio/audit-missing/edit | Edit | BUTTON | Enabled |
| /studio/audit-missing/edit | Browse | BUTTON | Enabled |
| /studio/audit-missing/edit | Toggle layers | BUTTON | Enabled |
| /studio/audit-missing/edit | Toggle design panel | BUTTON | Enabled |
| /studio/audit-missing/edit | Editor view | SELECT | Enabled |
| /studio/audit-missing/edit | Toggle lightweight outline drag | BUTTON | Enabled |
| /studio/audit-missing/edit | Desktop | BUTTON | Enabled |
| /studio/audit-missing/edit | Tablet | BUTTON | Enabled |
| /studio/audit-missing/edit | Mobile | BUTTON | Enabled |
| /studio/audit-missing/edit | Preview width | INPUT | Disabled |
| /studio/audit-missing/edit | Responsive edit scope | SELECT | Disabled |
| /studio/audit-missing/edit | Change history | BUTTON | Enabled |
| /studio/audit-missing/edit | Undo | BUTTON | Enabled |
| /studio/audit-missing/edit | Redo | BUTTON | Disabled |
| /studio/audit-missing/edit | Save changes | BUTTON | Enabled |
| /studio/audit-missing/edit | (unnamed) | INPUT | Disabled |
| /studio/audit-missing/edit | Connect | BUTTON | Disabled |
| /studio/audit-missing/edit | Close design panel | BUTTON | Enabled |
| /studio/audit-missing/edit | Open issues overlay | BUTTON | Enabled |
| /studio/audit-missing/edit | Collapse issues badge | BUTTON | Enabled |
| /studio/audit-missing | Back to projects | A | Enabled |
| /studio/audit-missing | Back to projects | A | Enabled |
| /studio/audit-missing | Projects | A | Enabled |
| /studio/audit-missing | All projects | A | Enabled |
| /studio/audit-missing | Open issues overlay | BUTTON | Enabled |
| /studio/audit-missing | Collapse issues badge | BUTTON | Enabled |
| /studio/audit-missing/window | Close layers | BUTTON | Enabled |
| /studio/audit-missing/window | SlightNudge | A | Enabled |
| /studio/audit-missing/window | Layers | BUTTON | Enabled |
| /studio/audit-missing/window | Search layers | INPUT | Enabled |
| /studio/audit-missing/window | Move editing toolbar | BUTTON | Enabled |
| /studio/audit-missing/window | Back to Studio | A | Enabled |
| /studio/audit-missing/window | Edit | BUTTON | Enabled |
| /studio/audit-missing/window | Browse | BUTTON | Enabled |
| /studio/audit-missing/window | Toggle layers | BUTTON | Enabled |
| /studio/audit-missing/window | Toggle design panel | BUTTON | Enabled |
| /studio/audit-missing/window | Editor view | SELECT | Enabled |
| /studio/audit-missing/window | Toggle lightweight outline drag | BUTTON | Enabled |
| /studio/audit-missing/window | Desktop | BUTTON | Enabled |
| /studio/audit-missing/window | Tablet | BUTTON | Enabled |
| /studio/audit-missing/window | Mobile | BUTTON | Enabled |
| /studio/audit-missing/window | Preview width | INPUT | Disabled |
| /studio/audit-missing/window | Responsive edit scope | SELECT | Disabled |
| /studio/audit-missing/window | Change history | BUTTON | Enabled |
| /studio/audit-missing/window | Undo | BUTTON | Enabled |
| /studio/audit-missing/window | Redo | BUTTON | Disabled |
| /studio/audit-missing/window | Save changes | BUTTON | Enabled |
| /studio/audit-missing/window | (unnamed) | INPUT | Disabled |
| /studio/audit-missing/window | Connect | BUTTON | Disabled |
| /studio/audit-missing/window | Close design panel | BUTTON | Enabled |
| /studio/audit-missing/window | Open issues overlay | BUTTON | Enabled |
| /studio/audit-missing/window | Collapse issues badge | BUTTON | Enabled |
| /studio/preview/fixture-1 | Get started → | A | Enabled |
| /studio/preview/fixture-1 | n northstar | A | Enabled |
| /studio/preview/fixture-1 | Product | A | Enabled |
| /studio/preview/fixture-1 | Pricing | A | Enabled |
| /studio/preview/fixture-1 | Resources | A | Enabled |
| /studio/preview/fixture-1 | Log in ↗ | A | Enabled |
| /studio/preview/fixture-1 | Open issues overlay | BUTTON | Enabled |
| /studio/preview/fixture-1 | Collapse issues badge | BUTTON | Enabled |



