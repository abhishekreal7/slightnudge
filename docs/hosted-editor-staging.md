# Hosted editor staging

The staging surface is `/staging/editor/<project-id>`. Set `SLIGHTNUDGE_HOSTED_STAGING=1` at build and runtime and use the existing Supabase authentication configuration. The staging app API requires sign-in and explicit membership for every project. The `/api/slightnudge/` production guard still protects the local companion routes.

Apply `20261209124000_hosted_editor_staging.sql` to the selected database. It creates dedicated editor tables and one RPC that only the server-side service role can execute. The staging test creates temporary projects and identities, exercises them, and removes only its own fixtures.

The staging workflow supports text edits, Free Move, and width resizing on one registered, source-mapped text element per project. To enable geometry editing, register the original static `className` as `target.previewClassName`. The shared gesture engine paints directly in the actual preview during the drag. On release, the browser checkpoints the finished edit and submits it through the same draft flow as text edits. PostgreSQL stores verified drafts, saved source revisions, and receipts. Save commits to the staging source record. Undo restores the prior source revision. Imported preview hosts must be listed in `SLIGHTNUDGE_STAGING_PREVIEW_ORIGINS` and run the current source adapter on isolated origins.

Open `/staging` to import a source-mapped project. Select the project root and enter its approved preview URL. The beta accepts up to 80 JSX or TSX files and 512 KB of source. Import access can be restricted to Supabase account IDs with `SLIGHTNUDGE_HOSTED_IMPORT_ACCOUNTS`. The preview must use the same source version and paths as the upload.

Select a static text element to edit it. Eligible source-mapped HTML elements also show the shared Move tab and width-resize handles. The preview updates inside its own frame during a drag. On release, geometry joins the draft as inline JSX style properties, so it does not require a Tailwind rebuild. Existing text edits and geometry can be saved in the same revision. Geometry requires a matching uploaded source revision and a unique rendered target. Dynamic styles, conflicting transforms, and protected responsive width rules can limit the controls.

Save writes the edited source files to the hosted revision. Select an element and use **Download saved file** to export its source. Undo restores the previous saved source revision. Repository publishing and preview builds remain outside this flow.

To run the staging test from PowerShell against the configured Supabase project, set `SN_HOSTED_LIVE_TARGET` to the project reference. Use `SN_HOSTED_TEST_BUILD=1` to run against an isolated production build of the app. The test needs the workstation copies of Haven and KeyMail under `.slightnudge/repositories`.

```powershell
$env:SN_STRESS_HOSTED='1'
$env:SN_HOSTED_TEST_BUILD='1'
$env:SN_HOSTED_LIVE_TARGET='<project-ref>'
node --env-file=.env.local --import tsx test/editor-concurrent-recovery.browser.test.ts
```

For an isolated stress run, omit `SN_HOSTED_LIVE_TARGET` and set `SN_HOSTED_TEST_PGLITE` to the absolute path of an installed `@electric-sql/pglite` entry point. This runs the same migration against local PostgreSQL in WASM, with a fixture HTTP gateway for authentication and RPC. Add `SN_STRESS_API_ONLY=1` to skip Chrome.

## Gesture frame budget

Add `SN_HOSTED_RENDER_MODE=both` and `SN_HOSTED_FRAME_GATE=1` to the production browser run. The test verifies the rendering mode reported by Chromium and runs Apex, Haven, and KeyMail with software rendering and hardware acceleration. The hardware run requires an available GPU. Use `software` or `hardware` to run one mode.

The gate samples 400 idle intervals and 384 live intervals for each Move and width-resize gesture. It presses and releases the grip with Chromium input and delivers the intermediate coordinates inside the preview at animation-frame cadence, keeping test-driver round trips out of the frame benchmark. It allows up to 2 ms above idle p95, allows p99 up to the longer of idle p99 or two refresh intervals plus 2 ms, and allows up to five percentage points of additional missed refreshes estimated from frame intervals. It also checks that handles follow the element, the preview paints the edit before release, drag frames make zero draft requests, and reconnect, Save, and Undo preserve the staged geometry and source.

When rendering acceleration is limited and the preview detects sustained frame pressure, it can temporarily omit large backdrop blurs outside the edited element's tree during Move and resize. If pressure persists, it can also omit blur on independent decorative elements. Release and cancel restore the full effects.

For diagnosis, set `SN_HOSTED_DRAG_TRACE` to a local output directory and omit `SN_HOSTED_FRAME_GATE`. Chromium traces add overhead and contain URLs from the test session. Use the isolated database when collecting traces for sharing.
