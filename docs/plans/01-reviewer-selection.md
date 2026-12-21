# Plan: Feature 1 — Reviewer selection

Spec: [`docs/features/01-reviewer-selection.md`](../features/01-reviewer-selection.md).  
Depends on: [Feature 4](./04-proofing-mode.md).

## Goal

Easy: after the Easy link, the reviewer enters a unique username, rates, and builds a live personal selection. Pro: after the reviewer password, the reviewer enters name and email, then does the same. Other reviewers and the photographer see picks and presence. No Submit button.

## Current code after Feature 4

- Share access uses `share_session` / `reviewer_unlock`.
- Rating on share links is denied.
- Photographer rating uses `puddupic-photographer`.
- Gallery list still goes through `listPhotosPaginatedAction` and `'use cache'` pages with a per-request overlay.
- UI writes today would still go through server actions if left unchanged.

## Locked decisions

- Easy return visit: a valid Easy `reviewer_session` skips the username form.
- Pro return visit: a valid `reviewer_session` skips password, name, and email. Password is required only when that session is missing.
- `reviewer_unlock` is required only to reach the Pro identity form.
- `reviewer_session` JWT TTL 30 days. Claims: `role: reviewer`, `galleryId`, `reviewerId`, share token, `unlockVersion` on Pro. Cookie flags match Feature 4.
- Easy username: trim, 1–40, unique per gallery, case-insensitive. Stored as `username`. `name` equals username. `email` is null.
- Easy photos and downloads work with Easy `share_session` before username. Rating, pick, comment, color tag, presence, and pick marks require Easy `reviewer_session`.
- One `reviewer_session` cookie. Opening another gallery’s reviewer link replaces it.
- Writes require: valid `reviewer_session`, request is on that gallery’s Easy or Pro reviewer flow, `photo.galleryId === session.galleryId`. A reviewer cookie on a Pro viewer or delivery URL cannot write.
- CSRF origin checks apply to `reviewer_unlock` and `reviewer_session` mutations.
- Email lowercase trim. Name trim 1–40. Email max 254, simple `local@domain`.
- Pro photos stay hidden until identity succeeds. After this feature ships, list, photo get, and `/api/gallery/image/[photoId]` for a Pro reviewer gallery require `reviewer_session`. `reviewer_unlock` alone can open the identity form only.
- Easy photos stay visible with Easy `share_session`.
- Password change bumps `reviewerUnlockVersion`. `reviewer_session` stores `unlockVersion`. A version mismatch kills the session.
- `pickLimit` null means no maximum. Easy ignores `pickLimit`.
- Watermark overlay applies to role `reviewer` as well as viewer.
- Image URLs stay `/api/gallery/image/[photoId]`. No signed URL remint.
- Poll all currently loaded photo ids in chunks of 100. Infinite scroll can load more than 100 photos.
- `ownPicks=1` is an uncached server filter on `listPhotosPaginatedAction`.
- Heartbeat writes `reviewers.lastSeenAt`.
- Pro reviewer pages hide color-tag controls. Pro reviewer color PUT returns 404. Easy reviewer pages show color-tag controls. Easy color PUT requires Easy `reviewer_session`.
- Reviewer sort does not offer rating-high / rating-low.
- `ratePhotoAction` keeps the photographer path on `/gallery/[slug]` with `puddupic-photographer`. Reviewer ratings use `reviewer_session`.
- Rewrite `overlayUserRatings` and `getPhoto` to key reviewer stars by `reviewerId`.
- `getReviewStateAction`, `GET .../review-state`, and heartbeat allow only `reviewer_session` or photographer. Viewer, delivery, and unlock-only get 404.
- Pro reviewer list and photo get omit `avgRating`, `totalRatings`, and color tags. Pro reviewer list ignores `minRating`, `color`, `rating-high`, and `rating-low`.
- Easy reviewer list may include color tags and averages, matching production choosing. Easy may filter by color and rating.
- v1 `GET /api/v1/galleries/:id/photos` uses the same reviewer overlay as `listPhotosPaginatedAction`.
- `movePhotos` between proof galleries updates `picks.galleryId`. `copyPhotos` does not copy picks.
- Anonymous rating cleanup deletes `gallery_fp` rows only. Keep `puddupic-desk` and `puddupic-photographer`.
- Reviewer writes are authorized by `reviewer_session`. A viewer or delivery cookie cannot write, even if a reviewer cookie is also present on a `/v` or `/d` page.
- Reviewer ratings unique on `(photoId, reviewerId)`. Keep `clientFingerprint` as `reviewer:{reviewerId}` for the old unique index, and add unique `(photoId, reviewerId)` where `reviewerId` is not null.
- Same star click again clears the rating, matching today.
- Reviewer UI shows own stars only. Do not use `getDisplayRating` fallback to average.
- Photographer UI may show averages. Average includes reviewer ratings, Desk ratings, and photographer ratings. After migrate, delete leftover anonymous `gallery_fp` rating rows and recompute averages.
- Colors: 12 named hues, unique per gallery among those 12. After 12, assign `#` + 6 hex from hash of `galleryId:identity:attempt`, where identity is Easy username or Pro email. Retry on collision. Insert reviewer in a transaction; retry on unique identity or color conflict.
- Palette: `#ef4444 #f97316 #eab308 #22c55e #14b8a6 #3b82f6 #6366f1 #a855f7 #ec4899 #84cc16 #06b6d4 #f43f5e`
- Pick toggle is transactional: count picks, reject if adding would exceed `pickLimit`.
- Live poll every 2s while visible. Presence heartbeat every 15s, including when the tab is visible. Pause both when hidden. Drop presence after 45s.
- Poll payload is scoped to currently loaded photo ids, sent in chunks of 100. Response has marks, own picks, presence, pickLimit, ownPickCount. No emails.
- Image URLs stay `/api/gallery/image/[photoId]?size=...`. Cookies authorize the request. No remint.
- Reviewer filters: My picks only. Hide photographer color-tag and average-rating filters on reviewer pages.
- Identify limit: 20 / IP / 15 min and 10 / email or username / 15 min.
- Rating limits: 30 / IP / 15 min and 20 / reviewer / 15 min.
- Pick limits: 60 / reviewer / 15 min.

## Schema

Push with `bun run db:push`.

**reviewers**: `id` pk, `galleryId` fk cascade, `email` nullable, `username` nullable, `name`, `color`, `createdAt`, `lastSeenAt`. Unique `(galleryId, email)` where email is not null. Unique `(galleryId, username)` where username is not null. Unique `(galleryId, color)`.

**picks**: `id` pk, `galleryId` fk cascade, `reviewerId` fk cascade, `photoId` fk cascade, `createdAt`. Unique `(reviewerId, photoId)`. Index `(galleryId, photoId)`.

**ratings**: add `reviewerId` fk cascade nullable. Unique `(photoId, reviewerId)` for non-null reviewer ids.

## Entry flow

Easy:

1. `/e/[token]` sets Easy `share_session`. Gallery and downloads load.
2. First rate, pick, comment, or color tag opens the username form if no Easy `reviewer_session`.
3. `identifyEasyReviewerAction({ token, username })` upserts by unique username, sets `reviewer_session`.
4. Later visit with valid session: no username form.

Pro:

1. `/r/[token]` without session and without unlock: password.
2. Unlock cookie, no session: name + email form. No photos.
3. `identifyReviewerAction({ token, name, email })` checks unlock cookie gallery, token, and `unlockVersion`, upserts reviewer, sets `lastSeenAt`, sets `reviewer_session` with the same `unlockVersion`.
4. Gallery loads.
5. Later visit with valid session: gallery loads. No password.

## Server actions and APIs

Web uses server actions. v1 routes exist for the same operations.

- `identifyReviewerAction`
- `identifyEasyReviewerAction`
- `togglePickAction({ photoId, picked })`
- `ratePhotoAction`: reviewer session on reviewer pages; photographer fingerprint on `/gallery/[slug]`
- `listPhotosPaginatedAction` overlays `ownPicked`, `ownRating`, `pickMarks` after cache. Viewer/delivery overlays none of these.
- `getReviewStateAction({ galleryId, photoIds })`
- `heartbeatPresenceAction({ galleryId })`

v1 routes:

- `POST /api/v1/reviewer/identify` `{ token, name, email }`
- `POST /api/v1/reviewer/identify-easy` `{ token, username }`
- `PUT /api/v1/photos/:photoId/pick` `{ picked }`
- `PUT /api/v1/photos/:photoId/rating` `{ rating }` with reviewer session, no fingerprint
- `POST /api/v1/galleries/:galleryId/presence`
- `GET /api/v1/galleries/:id/review-state?photoIds=`

Response:

```json
{
  "pickLimit": 10,
  "ownPickCount": 3,
  "presence": [{ "reviewerId": "...", "name": "Ada", "color": "#ef4444" }],
  "photos": [{ "photoId": "...", "ownPicked": true, "marks": [{ "reviewerId": "...", "color": "#ef4444" }] }]
}
```

Photographer poll uses the same endpoint with admin session. Pro reviewer list for photographer may include email. Easy reviewer list for photographer uses username and omits email. Reviewer poll must not include email.

## UI files to change

- `gallery-view.tsx`, `gallery-toolbar.tsx`, `photo-card.tsx`, `photo-modal.tsx`, `photo-modal-chrome.tsx`
- `use-gallery-view.ts`, `use-photo-actions.ts`
- `star-rating.tsx` usage
- `filter-sheet.tsx`
- `getDisplayRating` callers on reviewer pages

Desktop: presence row, heart, own stars, pick dots max 5 + `+N`, My picks filter, limit text.

Mobile 390: horizontal presence, 44px heart, bottom chrome with safe-area, identity inputs `text-base`.

Photographer sees dots and presence, no heart.

## Edge cases

- Shared email shares one selection
- Name change updates labels on next poll
- Unicode first grapheme, else `?`
- Two tabs last write wins
- Photo delete removes picks
- Session gallery A cannot touch gallery B
- Regenerated reviewer link: session token mismatch, 404, identify again
- Limit lowered: keep picks, block new
- 429 pick: revert heart, toast
- Viewer list never includes `pickMarks`

## Implementation steps

1. Schema and session. Done when same email maps to one reviewer.
2. Identify gate before photos. Done when unlock-only cannot list photos.
3. Picks, ratings, overlay, gallery bind, CSRF. Done when two reviewers make two colors and viewer cannot read marks.
4. Poll and heartbeat. Done when a second browser sees a mark without reload.
5. UI desktop and mobile. Done when Playwright passes.

## Tests

### Unit

- identity validation
- color unique retry
- transactional pick limit
- session dies on token regenerate
- overlay does not put ownPicked in cache
- anonymous rating rows removed and averages recomputed

### Component

- heart toggle
- two pick dots
- presence letter
- viewer card has no heart or marks
- reviewer stars ignore average

### Playwright desktop and mobile

- Two Easy usernames, two selections
- Same Easy username second context sees picks and stars
- Easy link downloads originals before username
- Easy username required before pick
- Two Pro emails, two selections
- Same Pro email second context sees picks and stars
- Live mark visible within 5 seconds, no reload
- Presence shows reviewers after heartbeat; viewer page has no presence
- Photographer page shows live marks
- Limit 1 rejects second pick
- Unpick works
- No Submit
- Viewer: no heart, no stars, no pickMarks in list JSON
- Reviewer cookie on viewer URL cannot pick
- Unlock without identity cannot list photos or load images
- Pro reviewer cannot set a color tag
- Easy reviewer with username can set a color tag
- Password change forces identify again
- My picks filter paginates correctly
- Mobile heart, presence, identity form
- Regenerated link forces password again

## Out of scope

Comments, intersection, Desk import, email verification, Submit.

## Done when

Feature 1 spec acceptance passes on desktop and mobile, share ratings no longer use `gallery_fp`, and viewer payloads contain no pick data.
