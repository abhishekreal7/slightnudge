# SlightNudge

> A visual editing workspace for making product changes directly against a project’s source.

SlightNudge is evolving from the earlier ShipCheck prototype into a visual editor for SaaS interfaces. The current workspace includes a guided playground, a source-aware element inspector, a source-change review step, verified static Tailwind edits for mapped source, local before/after edit history, and public GitHub repository import. Changes are previewed first, then written to the local source file when applied. SlightNudge does not stage or commit repository files. Browser tests check Save, reload, and byte-exact Undo in the Next.js playground and in imported projects, including Haven SaaS on Vite. Each edit depends on verified source ownership, compiler output, and the project cascade.

## Product direction

The goal is to let a product builder select an element in a running page, adjust its layout or visual style, and see the change reflected in source without hand-editing CSS for every small refinement. Longer term this includes text, color, images, reusable elements, and motion controls. The current implementation is an early foundation, not a finished general-purpose website editor.

## Stack

- Next.js App Router, TypeScript, Tailwind CSS
- React-based visual playground
- Local Git repository handling for import and source edits
- Existing Supabase, browser automation, Anthropic, and Dodo Payments modules from the previous ShipCheck prototype

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` for the public product overview. Visit `/workspace` to open the project workspace, try the local playground, or use **Add repository** to clone a public GitHub repository. Private repository authorization is not connected yet. Imported projects are cloned under `.slightnudge/repositories` and listed in `.slightnudge/repositories.json`; this local state is ignored by Git. `/how-it-works` describes the current editing flow and support limits. See `/pricing` for free local previews and paid plans that unlock verified source write-back.

The local playground and eligible Next.js imports use a Webpack development loader for click-to-source. Vite imports using React and Tailwind CSS 3 or 4 have a separate development plugin. For either import, install the project's dependencies, enable source mapping in project setup, and restart its dev server before connecting the local preview. The Vite adapter preserves the original config alongside its wrapper and restores it on removal. Vite apps without this React and Tailwind setup are preview-only. Both adapters send source edits through the same verification, Save, and Undo pipeline.

The imported repository studio can also start supported Next.js and Vite apps in Docker with a read-only source mount, resource limits, and temporary dependency/build volumes. Starting a preview runs the repository's dependency install scripts and dev server inside the container. Docker network access remains enabled. Stop the preview from the studio to remove its container and temporary volumes.

## Build

```bash
npm run build
```

The legacy ShipCheck scanning and report modules remain in the codebase for now, but they are not the main SlightNudge product experience. Do not use their old landing copy, route assumptions, or visual language when extending the editor.

### Imported project browser checks

Run `npm run gate -- --workflow keymail` to run the KeyMail editor and list-data workflows in the release gate. Both are included in `npm run gate`. The gate reads the committed source and tests. To run the KeyMail tests against working-tree changes, use `npm run test:keymail`.

Install the dependencies for the KeyMail import at `.slightnudge/repositories/abhishekreal7-keymail`, or set `SLIGHTNUDGE_KEYMAIL_PROJECT` to an equivalent checkout with dependencies installed. The tests save and undo edits in disposable copies of the project.

Run `npm run test:imported-preview` for the cold-connection and horizontal drag workflow on the public Next.js SaaS Starter and Open React template. It tests exact JSX selection, outline alignment during scroll and drag, Save, a browser reload, and file restoration using Ctrl+Z. Install Playwright Chromium with `npx playwright install chromium` before running the browser checks.

Run `npm run test:vite` with Haven SaaS and its dependencies installed at `.slightnudge/repositories/local-haven-saas`, or set `SLIGHTNUDGE_HAVEN_PROJECT` to its checkout. The browser test uses a disposable copy to check CSS-first Tailwind 4, exact JSX selection, styling, resize, Free Move, Save, a full reload, and byte-exact Ctrl+Z.

### Hosted editor sign-in and billing

Configure Supabase Auth (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`), the Dodo API key, editor product IDs, webhook signing secret, and `SLIGHTNUDGE_TOKEN_SECRET` on the `slightnudge.com` deployment. See `.env.example` for variable names. Use distinct Dodo products for $15/month and $79 lifetime. Subscribe the Dodo webhook at `https://slightnudge.com/api/webhooks/dodo` to `payment.succeeded`, `subscription.active`, `subscription.cancelled`, and `subscription.expired`. Users sign in through `/login` (with `/auth/sign-in` redirecting to `/login`).

Run the local editor with `npm run dev`. Open **Account** from the editor and sign in, then confirm the localhost connection. The local server stores the token and last verified billing state in `~/.slightnudge/session.json`. Preview is free. Save checks the hosted account before writing source and requires an active paid plan. If the session expires after 30 days, reconnect through **Account**. The editor reads billing entitlements from Supabase `app_metadata` and requires no direct PostgreSQL credentials in the local editor runtime.
