---
description: 
alwaysApply: true
---

<!-- convex-ai-start -->
This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read `convex/_generated/ai/guidelines.md` first** for important guidelines on how to correctly use Convex APIs and patterns. The file contains rules that override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running `npx convex ai-files install`.
<!-- convex-ai-end -->

<!-- BEGIN:nextjs-agent-rules -->
 
# Next.js: ALWAYS read docs before coding
 
Before any Next.js work, find and read the relevant doc in `node_modules/next/dist/docs/`. Your training data is outdated — the docs are the source of truth.
 
<!-- END:nextjs-agent-rules -->

with tailwind, if you need to set a fixed height and width, instead of using w-* h-* use size-*

## Cursor Cloud specific instructions

**Stack reality check:** Despite the Convex boilerplate above (and in `CLAUDE.md` and `.cursor` rules), this app does **NOT** use Convex. There is no `convex/` directory or `convex` dependency. The backend is Next.js 16 Server Components / Server Actions with **Drizzle ORM + libSQL/Turso** (`db/`) and **Cloudflare R2** for image storage (`lib/r2.ts`). Ignore all `npx convex ...` instructions.

**Services:** A single Next.js process is the whole app (frontend + backend). Standard scripts are in `package.json` (`dev`, `build`, `start`, `db:push`, `db:studio`, `lint`). Package manager is npm (a `bun.lock` exists but Bun is not installed here).

**Local dev database:** No remote Turso is required. `.env.local` (gitignored, created during setup) points `TURSO_CONNECTION_URL` at a local libSQL file (`file:local.db`). If `.env.local` is missing, recreate it with at least: `TURSO_CONNECTION_URL=file:local.db`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `JWT_SECRET`. `db/index.ts` throws at startup if `TURSO_CONNECTION_URL` is unset.

**Creating tables:** Run `npm run db:push`. Non-obvious quirk: the `drizzle-kit` config uses `dialect: 'turso'`, which requires a **non-empty** `TURSO_AUTH_TOKEN` to pass validation even for a local `file:` DB. Use a dummy value, e.g. `TURSO_CONNECTION_URL='file:local.db' TURSO_AUTH_TOKEN='dummy' npm run db:push`. The running Next.js app itself is fine with an empty token for a `file:` DB.

**Env-dependent commands:** `next build`, `next dev`, and `db:push` read `.env.local` (Next.js) but `db:push` env is best passed inline as above. `next build` needs `TURSO_CONNECTION_URL` set or it fails collecting page data.

**Cloudflare R2 (photos):** Photo upload, download, and image display require real R2 credentials (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_PUBLIC_URL`). Without them, admin login and gallery create/rename/delete + browsing still work fully; only image operations fail. `next.config.ts` whitelists a specific `*.r2.dev` hostname for `next/image`, so a different public bucket host needs adding there.

**Admin flow:** Log in at `/admin` with `ADMIN_USERNAME`/`ADMIN_PASSWORD`; success sets a JWT cookie and redirects to `/` (Gallery Management dashboard). Public visitors browse galleries at `/gallery/[slug]`.

**Native bindings gotcha (why the update script does a clean install):** The committed lockfiles were generated on macOS, so a plain `npm install` on Linux silently skips platform-native optional deps (`lightningcss-linux-x64-gnu`, `@tailwindcss/oxide-linux-x64-gnu`, `@libsql/linux-x64-gnu`), causing `next build`/`dev` and `db:push` to fail with "Cannot find module ...". The startup update script removes `package-lock.json` before `npm install` so npm resolves the correct Linux bindings. If you ever hit a missing native `.node` module, re-run `rm -f package-lock.json && npm install`.