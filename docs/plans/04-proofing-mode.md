# Plan: Feature 4 — Proofing mode

Spec: [`docs/features/04-proofing-mode.md`](../features/04-proofing-mode.md).  
Order: first.

## Goal

A new gallery is a proof gallery. At create, the photographer chooses Easy or Pro. Easy opens one link: look and download with the link. Pro viewers open a viewer link and only look. Pro reviewers open a reviewer link and enter the password. After editing, the photographer creates a separate delivery gallery. Easy delivery allows look and download. Pro delivery is look-only.

Feature 4 does not add username, name/email, picks, or comments. After the Easy link, Feature 4 shows photos and downloads. After the Pro reviewer password, Feature 4 shows photos look-only until Feature 1 ships.

## Current code this plan must change

- `galleries` has only `id`, `name`, `slug`, `createdAt`.
- `/gallery/[slug]` is a public client `GalleryView`.
- Gallery UI loads data with `getGalleryBySlugAction` and `listPhotosPaginatedAction` using `galleryId`.
- `verifySession()` never rejects a visitor.
- Public reads: by-slug, photo list, photo get, filenames.
- Public writes: rating, color.
- Public downloads: photo, ZIP, manifest, jobs, job status.
- Display URLs are `r2PublicUrl`. JPEG/PNG display uses original `r2Key`.
- `next.config.ts` allows only the public `*.r2.dev` host. `minimumCacheTTL` is 30 days.
- Web upload in `use-photo-upload.ts` stores original + blur, no `previewR2Key`.
- Desk can register a raster after preview failure.
- No password hashing.
- CSRF origin checks run only when `admin_token` is present.
- Home `parseGalleryLink` accepts only `/gallery/[slug]`.
- Home copy promises no password and full-res download.
- Playwright has no `e2e/`, no mobile project, no `webServer`.
- `vercel.json` runs `drizzle-kit push --force && next build`.
- Desk `list_photos` sends no Bearer.

## Locked decisions

- Tokens: 32 random bytes, base64url, stored, unique.
- Password: length 6–128. Hash with `crypto.scrypt`, `N=16384`, `r=8`, `p=1`, `keylen=64`, salt 16 bytes. Store `scrypt$16384$8$1$<saltHex>$<hashHex>`. Verify with `timingSafeEqual` on equal-length buffers.
- Password failures: new helper `consumeFailureLimit(key, 8, 15min)` that increments only on failure and clears on success. Key `reviewer-pw:{galleryId}:{ip}`. Do not reuse `admin_login_limits` or raw `consumeRequestLimit`.
- Gallery `mode` is `easy` or `pro`, required at create, never updated later.
- Easy proof and Easy delivery: `downloadsEnabled` is `1`. Anyone with the Easy or Easy delivery `share_session` may download originals through the existing download routes.
- Pro proof and Pro delivery: `downloadsEnabled` stays `0` for share links. No photographer toggle in v1.
- Easy mints `easyToken`. Pro mints viewer and reviewer tokens. Delivery mints `deliveryToken` and copies `mode` from the source proof gallery.
- `watermarkText` is stored at gallery create as the gallery name.
- Delivery gallery name: `{proofName} delivery`. If that name exists, append ` 2`, ` 3`, …. Multiple delivery galleries per proof are allowed.
- Deleting a proof gallery sets child `sourceProofGalleryId` to null. Delivery photos stay.
- One active `share_session` cookie. Opening another share link replaces it.
- Denied share access: 404.
- Photographer admin APIs without session: 401.
- CSRF: extend `assertMutationAllowed` so origin checks also run when `share_session`, `reviewer_unlock`, or later `reviewer_session` is present.
- Share images go through same-origin `/api/gallery/image/[photoId]`. Gallery `<Image>` uses `unoptimized` so the browser sends cookies. Do not use the Next optimizer for these URLs. Do not put R2 signed URLs in HTML.
- JWTs for `share_session` and `reviewer_unlock` use `jose` HS256 and `JWT_SECRET`, same as admin tokens, with a distinct `role` claim.
- `consumeFailureLimit` stores failures in `request_limits` under `reviewer-pw-fail:{galleryId}:{ip}`. Increment only after a failed password. Clear the row on success.
- `createGallery` requires `mode`. Easy mints `easyToken`. Pro mints viewer and reviewer tokens. Delivery create mints a delivery token and copies mode.
- Empty watermark text falls back to the gallery name. If the photographer renames a gallery and `watermarkText` still equals the old name, update it to the new name.
- Access is resource-scoped. `resolveGalleryAccess({ galleryId })` checks cookies against that gallery. Image and API requests take `galleryId` from the photo or query, never from the page path alone.
- Cookie minting cannot happen in a Server Component. Use Route Handlers.
- R2 bucket public access must be turned off in Cloudflare, or `R2_PUBLIC_URL` objects must stop being world-readable. The app must not emit public object URLs on any share or photographer page after this feature. Photographer pages also use the same-origin image route, authorized by `admin_token`.
- Preview is required for share display. Web upload generates a 2560px JPEG preview, same idea as Desk. If preview generation fails, the photo can exist for the photographer and stays hidden on share links until a preview exists.
- Existing photos: one-shot backfill script generates missing previews. Until a preview exists, share links hide that photo.
- Migration is an idempotent script `scripts/migrate-proofing.ts`, run once after schema push. It never converts `delivery` back to `proof`. Existing galleries become Easy. It mints missing tokens only.
- Reviewer password change clears `reviewer_unlock` for that gallery by bumping `reviewerUnlockVersion` stored on the gallery and embedded in the unlock cookie.
- Regenerating the reviewer link also bumps that version and kills the old URL.

## Schema

Add to `galleries`:

- `status` text not null default `'proof'`
- `mode` text not null. `easy` or `pro`. No default that silently picks a mode: create must send it. Existing rows migrate to `easy`.
- `easyToken` text unique
- `viewerToken` text unique
- `reviewerToken` text unique
- `deliveryToken` text unique
- `reviewerPasswordHash` text
- `reviewerUnlockVersion` integer not null default 1
- `downloadsEnabled` integer not null. Easy writes `1`. Pro writes `0`.
- `watermarkEnabled` integer not null default 0
- `watermarkText` text
- `pickLimit` integer nullable. Null means no maximum.
- `sourceProofGalleryId` text references `galleries.id` on delete set null

SQLite unique indexes allow multiple NULLs.

## Cookies

All httpOnly, sameSite lax, secure in production, path `/`.

**`share_session`** JWT, TTL 7 days:

- `role`: `easy` | `viewer` | `delivery`
- `galleryId`
- `token` current viewer or delivery token

**`reviewer_unlock`** JWT, TTL 12 hours:

- `role`: `reviewer_unlock`
- `galleryId`
- `reviewerToken`
- `unlockVersion`

Mint cookies in Route Handlers only:

- `GET /e/[easyToken]` validates the token, sets `share_session` role `easy`, redirects to `/e/[easyToken]/g`
- `GET /v/[viewerToken]` validates the token, sets `share_session`, redirects to `/v/[viewerToken]/g`
- `GET /d/[deliveryToken]` validates the token, sets `share_session`, redirects to `/d/[deliveryToken]/g`
- `/r/[reviewerToken]` is a password page until unlock. Password success is a Server Action that sets `reviewer_unlock` and redirects to `/r/[reviewerToken]/g`

The `/g` pages render `GalleryView`. They read the cookie. They do not set cookies.

## Access helper

`resolveGalleryAccess({ galleryId })` returns one of:

- `photographer` — valid admin session
- `easy` — valid `share_session` role easy, token matches gallery
- `viewer` — valid `share_session` role viewer, token matches gallery
- `delivery` — valid `share_session` role delivery, token matches gallery. Delivery access then follows gallery mode for downloads.
- `reviewer_unlock` — valid unlock cookie, token and version match
- `reviewer` — Feature 1 session; Feature 4 treats unlock as look-only
- `none`

Cookie precedence on a photographer browser: if the request is to `/gallery/[slug]` or `/admin`, photographer wins. If the request is to `/e`, `/v`, `/r`, or `/d`, the share role for that URL wins, even if the photographer is signed in.

Every gallery read and write calls this helper, including server actions.

## Surfaces to lock

Return 404 unless the role is allowed:

- `getGalleryBySlugAction` / `GET /api/v1/galleries/by-slug/:slug` — photographer only
- `GET /api/v1/galleries/:id/photos` and `listPhotosPaginatedAction` — photographer, easy, viewer, delivery, reviewer_unlock. Feature 1 later requires `reviewer_session` for Pro reviewer photo reads. Easy photo reads work with the Easy `share_session`.
- `GET /api/v1/photos/:photoId` — same, and photo must belong to the resolved gallery
- Share pages bootstrap with `getShareGalleryAction({ token, kind })`, not `getGalleryBySlugAction`
- filenames list and `listFilteredPhotoFilenamesAction` — photographer only
- rating PUT and `ratePhotoAction` — deny easy without username, viewer, delivery, unlock, anonymous. Feature 1 later allows Easy and Pro reviewer sessions. Photographer may rate on `/gallery/[slug]` using fingerprint `puddupic-photographer`
- color PUT and action — photographer, or Easy reviewer session. Pro viewer, Pro reviewer, and delivery: 404
- download routes and actions — photographer, or Easy `share_session` on an Easy gallery. Pro share roles: 404
- `/api/gallery/image/[photoId]` — photographer or matching share role. Display uses preview bytes. Easy download routes may stream the original. Pro share roles never receive the original. Photographer may get the original when preview is missing. Feature 1 later requires `reviewer_session` for Pro reviewer-gallery images.

Stop issuing `gallery_fp` on share pages.

## Image route

`GET /api/gallery/image/[photoId]?size=thumb|display`

1. Resolve access.
2. Load photo, check gallery.
3. Choose `previewR2Key`, else 404 on share roles.
4. Stream the preview object with `Cache-Control: private, max-age=60`.
5. If watermark is on and role is viewer, reviewer_unlock, or later reviewer, the page overlays CSS text. The image route still serves the clean preview.
6. Photographer role: if preview is missing, stream the original. Pro share roles never receive the original. Easy share display still uses the preview. Easy originals leave through download routes, not through the display image route.

Gallery images use `unoptimized` `next/image` or `<img>` pointing at this route so cookies are sent. Cached photo DTOs in `photo-cache.ts` and `gallery-cache.ts` store keys only. The request layer replaces them with `/api/gallery/image/[photoId]?size=...` after the cache read.

## Reviewer password flow

`POST` server action `unlockReviewerGallery({ token, password })`:

1. Find gallery by reviewer token.
2. Check failure limit.
3. Verify hash.
4. Set `reviewer_unlock`.
5. Redirect to `/r/[token]/g`, which shows photos look-only until Feature 1.

Wrong password: stay, increment failure. 429 after 8 failures.

No photos, no image route success, until unlock cookie is valid.

## Routes and pages

- `/e/[easyToken]` Route Handler, then `/e/[easyToken]/g` Easy gallery with downloads
- `/v/[viewerToken]` Route Handler, then `/v/[viewerToken]/g` look-only `GalleryView`
- `/r/[reviewerToken]` password, then `/r/[reviewerToken]/g` look-only gallery
- `/d/[deliveryToken]` Route Handler, then `/d/[deliveryToken]/g`. Easy delivery: look and download, no watermark. Pro delivery: look-only, no watermark
- `/gallery/[slug]` photographer only, server `notFound()` otherwise

`GalleryView` role prop becomes `photographer | easy | viewer | delivery | reviewer`.

Easy proof chrome before Feature 1: photos and download. No stars, picks, comments, or color tags until Feature 1.
Pro viewer and Pro delivery chrome: no stars, colors, download, copy filenames, rating/color filters. Search by filename may stay.
Easy delivery chrome: download, no stars, colors, picks, or comments.

Lightbox hides stars and colors for Pro viewer and both delivery roles.

Navbar search runs on `/gallery`, `/e`, `/v`, `/r`, `/d`.

Revalidate `/gallery/[slug]`, `/e/[token]`, `/v/[token]`, `/r/[token]`, `/d/[token]`.

## Photographer controls

`/admin` cards and photographer gallery:

Create gallery asks Easy or Pro.

Easy proof:
- copy Easy link
- regenerate Easy link
- watermark toggle and text
- create delivery gallery

Pro proof:
- copy viewer link
- copy reviewer link, disabled until password exists
- set/change password
- regenerate viewer or reviewer link
- pick limit field, stored for Feature 1
- watermark toggle and text
- create delivery gallery

Delivery gallery: copy/regenerate delivery link, upload. Easy delivery Share copy says the link can download.

Mobile: full-width sheet. Desktop: popover. Clipboard fail: selectable URL field.

Admin list previews use the same-origin image route.

## Home

- `parseGalleryLink` accepts `/e/`, `/v/`, `/r/`, `/d/`, and photographer `/gallery/`. Do not lowercase tokens. Tokens are case-sensitive base64url.
- Home form navigates to the parsed path, not always `/gallery/${slug}`
- Rewrite FeatureShare, FeatureDownload, FeatureRate, FeatureFilter, hero copy, and metadata that promise public rating or full-res download

## Desk

- `list_photos` sends Bearer
- returned `url` / `thumbUrl` are same-origin image routes
- `fetch_bytes` sends Bearer on those image requests
- `cargo test` for authorized list and image headers

## Migration and backfill

Preview encoder: add `sharp`. Web upload writes a 2560px JPEG `previewR2Key`. HEIC/RAW without a generated preview stay photographer-only until backfill succeeds.

Deploy order:

1. `bun run db:push`
2. `bun scripts/migrate-proofing.ts` — if `status` is null set `proof`; set existing galleries to `mode = easy`; mint missing Easy tokens; set watermark text to name; set Easy `downloadsEnabled` to 1; never rewrite `delivery` to `proof`
3. `bun scripts/backfill-previews.ts`
4. Only then disable public bucket reads

Update `vercel.json` build to run push, migrate, backfill, then `next build`. Do not close public slugs in production before tokens exist.

Old `/gallery/[slug]` share links die. Photographer must send the new Easy, viewer, or reviewer link.

## Edge cases

- Guessed slug or gallery id: 404
- Regenerated token: old URL 404, old cookies fail token match
- Reviewer token on `/v`: 404
- Missing preview: hidden on share, visible to photographer with a badge
- HEIC/RAW without preview: same
- Shared IP password failures: 429
- Delivery create twice: two galleries, two links
- Photographer download while signed in: works
- Viewer image URL copied to another browser without cookie: 404

## Implementation steps

1. Schema, hash, cookies, access helper, CSRF extension. Done when unit tests resolve every role.
2. Preview generation on web upload, image route, stop public URLs. Done when share HTML has no `R2_PUBLIC_URL`.
3. Lock every surface in the list above, including rating. Done when anonymous rating/download/color/by-slug return 404/401.
4. Token pages and role chrome. Done when viewer/delivery/unlock see the right UI.
5. Photographer controls, delivery create, scripts, home, Desk auth. Done when a gallery can be shared and delivered.
6. Playwright harness. Done when checks below pass.

## Tests

### Unit

- scrypt round-trip and reject
- failure limiter increments only on failure
- access helper role matrix
- token regenerate invalidates cookie
- share DTO omits original R2 keys
- Pro share DTO omits ratings and colors
- Easy share DTO may include color tags
- image route denies missing cookie
- rating denied for viewer cookie

### Component

- Easy toolbar shows download
- Pro viewer toolbar look-only
- Easy delivery toolbar shows download
- Pro delivery toolbar look-only
- password form error
- photographer controls

### Playwright, each user-facing check on desktop 1280×800 and mobile 390×844

- New Easy gallery: one Easy link, downloads on, watermark off
- New Pro gallery: viewer and reviewer links, downloads off, watermark off
- Easy link: photos and original download, no password, no stars until Feature 1
- Easy delivery link: photos and original download, no watermark
- Pro viewer link: photos, no password, no download, no stars
- Pro reviewer link: password required; wrong stays; right shows photos look-only
- Pro delivery link: look-only, no watermark, no download
- Logged-out `/gallery/[slug]`: not found
- Pro anonymous download, rating, color, by-slug, photo get, filenames: denied
- Easy download without photographer session: allowed with Easy cookie
- Regenerate Easy, viewer, reviewer, and delivery links
- Watermark on: overlay on Easy and Pro viewer; off: none
- Photographer signed in can download
- Password 429
- Mobile password form usable, no overflow
- Mobile Pro viewer grid and lightbox swipe, no download
- Mobile Easy grid, download, and lightbox swipe

### Manual

- Public `R2_PUBLIC_URL/{key}` no longer returns the object
- Desk gallery thumbs load with Bearer

## Out of scope

- Reviewer identity, picks, comments, intersection, Desk import
- Expiry, client accounts, per-person links
- Baked watermarks
- Pro delivery-link downloads
- Switching gallery mode after create

## Done when

Feature 4 plan acceptance passes: share access is cookie-bound, Pro originals are not downloadable from share links, Easy share links can download originals, reviewer password works, Easy delivery can download, Pro delivery is look-only, and desktop + mobile checks pass. Easy username and Pro name and email are Feature 1. After Feature 1 ships, update the Feature 4 Playwright check so Easy asks for username before choosing, and a correct Pro password shows the identity form, not photos.
