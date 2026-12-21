# Proofing implementation order

These plans implement the five feature specs. Do not start coding until the photographer asks.

Vocabulary: [`CONTEXT.md`](../../CONTEXT.md). Specs: [`docs/features/`](../features/).

## Order

1. [Feature 4: Proofing mode](./04-proofing-mode.md)
2. [Feature 1: Reviewer selection](./01-reviewer-selection.md)
3. [Feature 5: Photo comments](./05-photo-comments.md)
4. [Feature 2: Live selection review](./02-live-selection-review.md)
5. [Feature 3: Desk import](./03-desk-final-edit-set-import.md)

## Shared contracts

These names are used by every later plan.

- Gallery `mode`: `easy` or `pro`, chosen at create, never switched
- `share_session` cookie: Easy, Pro viewer, or delivery access after opening `/e`, `/v`, or `/d`
- `reviewer_unlock` cookie: Pro reviewer password accepted for one gallery
- `reviewer_session` cookie: Feature 1 identity. Easy identity is unique username. Pro identity is email.
- Easy share links may download originals. Pro share links may not.
- Access helper: `src/data/gallery-access.ts`
- Denied share access returns **404**
- Missing photographer auth on admin APIs returns **401**
- Share images are same-origin: `/api/gallery/image/[photoId]?size=thumb|display`
- Schema apply: `bun run db:push`

## Shared test viewports

Add Playwright `e2e/` plus:

- Desktop: Chromium, 1280×800
- Mobile: Chromium, 390×844, `isMobile: true`, `hasTouch: true`

`playwright.config.ts` must start the app with `webServer`. Photographer login fixture uses `ADMIN_USERNAME` / `ADMIN_PASSWORD` from the test env.

Every user-facing web check runs on both viewports. API-only checks run once. Desk checks are `cargo test` plus a manual desktop pass. Desk has no mobile client.
