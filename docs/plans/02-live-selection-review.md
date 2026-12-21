# Plan: Feature 2 — Live selection review

Spec: [`docs/features/02-live-selection-review.md`](../features/02-live-selection-review.md).  
Depends on: Feature 1, Feature 4, Feature 5.

## Goal

The photographer watches live selections, compares chosen lists, reads the intersection, and builds the final edit set. Later picks do not rewrite that set.

## Locked decisions

- Intersection computed on read.
- Default compare: all reviewer ids. Query `reviewerIds` omitted means all. Empty `reviewerIds=` means empty intersection.
- Foreign reviewer ids: 404.
- List filters `reviewerId`, `intersection=1&reviewerIds=`, `finalEditSet=1` work on `listPhotosPaginatedAction` and the v1 list route. Photographer only. Any other role sending those params gets 404.
- Those filtered lists are not served from the shared `'use cache'` photo page. Read picks/set at request time.
- Photographer poll is `getReviewStateAction` / `GET .../review-state`. The photographer client also sends current compare `reviewerIds`. Omitted means all. Empty means empty.
- Photographer poll returns gallery-wide `intersectionPhotoIds` for that compare set, `intersectionCount`, `finalEditSetCount`, `finalEditSetPhotoIds` for loaded photos, reviewer activity, and reviewer ids. A newly identified reviewer joins default-all compare on the next poll.
- Reviewer and viewer review-state omit intersection and final-edit-set fields.
- If Intersection, one-reviewer, or Final edit set filter is active, refetch that list when poll membership for that filter changes.
- `inFinalEditSet` is a required photographer overlay after cache, never stored in `'use cache'`.
- Web writes use server actions: `seedFinalEditSetFromIntersectionAction`, `seedFinalEditSetFromReviewerAction`, `clearFinalEditSetAction`, `addFinalEditSetPhotoAction`, `removeFinalEditSetPhotoAction`. v1 routes stay for Desk reads.
- POST `from-intersection` uses the same omitted/empty `reviewerIds` rules as GET.
- Review filters combine with search and sort. Changing a review filter resets pagination to offset 0.
- Photo move between proof galleries updates `final_edit_set_items.galleryId`. Move onto delivery is rejected.
- Feature 1 pick/unpick and Feature 5 comment writes update `lastSelectionAt`.
- `GET /api/v1/galleries/:id/final-edit-set` returns `{ photoIds: string[] }`. Cookie or Bearer photographer auth. Empty set: `{ photoIds: [] }`. Delivery gallery: 404.
- Seed/replace is a server write that copies ids. Client does not send a partial page. `POST .../final-edit-set/from-intersection` body `{ reviewerIds?: string[] }`. `POST .../from-reviewer` body `{ reviewerId }`. `POST .../clear`.
- Replace on a non-empty set confirms, including Clear and empty intersection replace.
- Empty intersection: Use intersection stays enabled and confirms if the set is non-empty.
- “Use this reviewer’s selection” is a button on that reviewer row.
- Activity time: `reviewers.lastSelectionAt`, updated on pick, unpick, comment create, comment edit, comment delete. Heartbeat does not update it. Photographer comments do not update reviewer activity.
- Desktop: left panel 280px. Mobile: review sheet, separate from the filter drawer.
- Final-edit toggle is distinct from admin bulk `selectionMode`.
- Gallery list/detail for Desk includes `status` and `sourceProofGalleryId`.

## Schema

**final_edit_set_items**: `galleryId` fk cascade, `photoId` fk cascade, `createdAt`. PK `(galleryId, photoId)`.

**reviewers.lastSelectionAt** timestamp nullable.

Push schema.

## API

All `requireAdmin` / Bearer:

- `GET .../reviewers` → `{ reviewers: [{ id, name, email, username, color, pickCount, lastSelectionAt }] }`. Easy rows have `username` and null `email`. Pro rows have `email` and null `username`.
- `GET .../intersection?reviewerIds=` → `{ photoIds, count }`
- `GET .../final-edit-set` → `{ photoIds }`
- `POST .../final-edit-set/from-intersection`
- `POST .../final-edit-set/from-reviewer`
- `POST .../final-edit-set/clear`
- `POST .../final-edit-set/:photoId` idempotent add
- `DELETE .../final-edit-set/:photoId` idempotent remove

PUT replace is not used. Seed endpoints copy server-side.

Photo DTO for photographer may include `inFinalEditSet`. Share DTOs never include it.

## Intersection

Included reviewer with zero picks → empty. One included reviewer → that reviewer’s picks. Updates live through photographer poll + filtered refetch.

## UI

Photographer proof gallery only, Easy or Pro. Reviewer, Easy visitor, and Pro viewer pages have no review panel.

Empty gallery, no reviewers: intersection empty, photographer adds by hand.

## Edge cases

- Unpick keeps final edit set
- New pick does not enter the set
- Photo delete removes set row
- Unchecked reviewer excluded from intersection
- Delivery 404
- Concurrent photographer add and seed: last write wins, seed is transactional replace

## Implementation steps

1. Schema, admin APIs, Desk DTO fields. Done when unauthenticated GET final-edit-set is 401 and body is `{ photoIds }`.
2. Photographer list filters through server action, uncached. Done when Intersection chip respects unchecked reviewers.
3. UI desktop panel and mobile sheet. Done when Playwright passes.
4. Live intersection refetch. Done when a reviewer pick changes the filtered grid without reload.

## Tests

### Unit

- omitted reviewerIds = all
- empty reviewerIds = empty
- zero-pick included reviewer empties intersection
- seed copies full id list, not one page
- lastSelectionAt updates on unpick, not on heartbeat

### Playwright desktop and mobile

- Open each reviewer list
- Default intersection
- Uncheck reviewer, grid and count change
- After uncheck, a pick that only affects the remaining compare set still updates the live intersection
- POST from-intersection with empty reviewerIds seeds an empty set
- Seed from intersection, from one reviewer, from empty/clear, then add/remove on card and lightbox
- Later unpick and later new pick leave the set unchanged
- No Submit
- Reviewer/viewer cannot open review APIs
- Delivery final-edit-set 404
- Photo delete removes from set
- No email sent
- Mobile review sheet works beside filter drawer

## Out of scope

Desk marking, Submit, email, auto set from stars.

## Done when

Feature 2 spec acceptance passes on desktop and mobile, Desk can read `{ photoIds }`, and non-photographers cannot read the set.
