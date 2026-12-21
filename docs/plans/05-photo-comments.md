# Plan: Feature 5 — Photo comments

Spec: [`docs/features/05-photo-comments.md`](../features/05-photo-comments.md).  
Depends on: [Feature 4](./04-proofing-mode.md), [Feature 1](./01-reviewer-selection.md).

## Goal

Reviewers and the photographer comment on any proof photo and reply in a nested thread. Comments update live. Edited comments show `edited`. Deleted parents show `Parent deleted`.

## Locked decisions

- Body trim, 1–2000, render as text.
- Nesting unlimited in data. Indent up to depth 6, then flat indent, Reply still works.
- Siblings sort by `createdAt`, then `id`.
- Stub label is exactly `Parent deleted`.
- On delete, set `deletedAt` and set `body` to `''`. GET never returns deleted body text.
- Count badge: number of rows with `deletedAt` null.
- Access first: every comment read/write calls `resolveGalleryAccess`. Reviewer needs `reviewer_session`. Photographer needs admin session on `/gallery/[slug]`. Easy without username, Pro viewer, delivery, unlock-only: 404.
- `photo.galleryId` and `comment.galleryId` must match the session gallery. Gallery must be `proof`. Easy and Pro proof galleries both allow comments after identity.
- CSRF origin checks on reviewer and photographer cookie writes.
- Live: `getReviewStateAction` and `GET /api/v1/galleries/:id/review-state` grow comment fields. Client sends `photoIds`, optional `openPhotoId`, and `commentRevision`.
- `galleries.commentRevision` integer not null default 0. Increment on every comment create, edit, or delete.
- Poll response adds `commentRevision`, `commentCounts: { photoId, count }[]` for requested photo ids, and `comments` for `openPhotoId` using the comment DTO. If `openPhotoId` is omitted, `comments` is `[]`.
- First paint: `listPhotosPaginatedAction` overlays `commentCount` for identified Easy/Pro reviewer and photographer only. Easy without username, Pro viewer, delivery, and unlock-only omit it.
- Photographer DTO: `name: "Photographer"`, `color: null`. `own` is true only when `authorKind = photographer`.
- `parentId` is not a database foreign key. The server checks that the parent exists on the same photo. Soft delete keeps the parent row. Photo delete and gallery delete run `DELETE FROM comments WHERE photoId IN (...)` with no parent FK to block it.
- Photo move is allowed only between proof galleries of the same mode. Update `comments.galleryId`. If the destination has a reviewer with the same Pro email or Easy username, remap `reviewerId` to that destination row. If not, set `reviewerId` null and keep `authorKind = reviewer`. DTO `name`/`color` use the live reviewer row when `reviewerId` is set, otherwise `authorName`/`authorColor`.
- Check: if `reviewerId` is not null, `authorKind` must be `reviewer`. `authorKind = reviewer` may have null `reviewerId` after an unbound move.
- `deletePhoto` and `deleteGallery` delete comments for the affected photos before deleting photos or the gallery.
- Feature 5 adds `reviewers.lastSelectionAt` if Feature 2 has not added it yet.
- Every review-state chunk returns `commentCounts` for that chunk’s photo ids. Only the first chunk returns `comments` and `truncated` for `openPhotoId`.
- Thread cap keeps the newest 1000 comments. Older ones are omitted and `truncated: true`.
- On Pro identify, reattach unbound comments in that gallery whose `authorEmail` matches, setting `reviewerId`.
- On Easy identify, reattach unbound comments whose `authorName` matches the username, setting `reviewerId`. Easy comments store `authorEmail` null.
- Reviewer rename bumps `commentRevision`.
- Photo move bumps `commentRevision` on source and destination.
- Photographer DTO `own` is true only when `authorKind = photographer`.
- Truncated threads show “Older comments are hidden” under the list.
- Desktop comment panel sits under the photo chrome, not over Close.
- Copy photos does not copy comments. Move onto a delivery gallery is rejected.
- Rate-limit keys: `comment:reviewer:{reviewerId}` and `comment:photographer:{ip}`.
- 429 keeps composer text and shows a toast.
- Thread GET and poll return the newest 1000 comments for one photo, then sort that window oldest first. If more exist, return `truncated: true`.
- Comment writes require the Easy or Pro reviewer flow gallery, same as Feature 1 picks.
- Comment create/edit/delete updates `reviewers.lastSelectionAt` for Feature 2. Photographer comments do not.
- v1 paths: `GET|POST /api/v1/photos/:photoId/comments`, `PATCH|DELETE /api/v1/comments/:commentId`. Photographer uses cookie or Bearer.
- Rate limit 20 writes / reviewer / 15 min, 60 / photographer / 15 min. Create, edit, delete all count. 429 toast.
- Breakpoint: mobile sheet below 768px, desktop right panel 360px at 768px and up.
- Changing lightbox photo loads that photo’s thread.
- Photographer on a delivery gallery sees no thread.
- Regenerated link: same Pro email or Easy username continues the same comments after identify.
- Proof comments never copy onto delivery photos.
- Photo move follows the locked proof-to-proof rule above.

## Schema

**galleries.commentRevision** integer not null default 0.

**reviewers.lastSelectionAt** timestamp nullable, added here if missing.

**comments**: `id` pk, `galleryId` fk cascade, `photoId` fk cascade, `parentId` nullable with no FK, `authorKind`, `reviewerId` nullable fk set null, `authorName`, `authorEmail` nullable, `authorColor` nullable, `body`, `createdAt`, `editedAt`, `deletedAt`.

Indexes: `(photoId, createdAt)`, `(galleryId, createdAt)`.

Check: `authorKind = photographer` implies `reviewerId` null. If `reviewerId` is not null, `authorKind` is `reviewer`.

## DTO

```json
{
  "id": "...",
  "parentId": null,
  "authorKind": "reviewer",
  "name": "Ada",
  "color": "#ef4444",
  "body": "Keep this one",
  "createdAt": "...",
  "editedAt": null,
  "deleted": false,
  "own": true
}
```

Deleted stub: `deleted: true`, `body: ""`, `name` omitted, UI text `Parent deleted`.

GET returns stubs that still have undeleted descendants. If the last descendant is deleted, the stub disappears on the next poll.

## API and actions

- `listPhotoCommentsAction(photoId)`
- `createPhotoCommentAction({ photoId, body, parentId? })`
- `editCommentAction({ commentId, body })` author only
- `deleteCommentAction({ commentId })` author or photographer

v1: `GET|POST /api/v1/photos/:photoId/comments`, `PATCH|DELETE /api/v1/comments/:commentId`. Web lightbox uses the actions.

PATCH on a deleted stub: 404.

## UI

Reviewer and photographer proof lightbox only.

- Desktop: right panel
- Mobile: bottom sheet, photo remains visible
- Composer, Reply, Edit, Delete
- Reviewer name and color on reviewer comments
- Label `Photographer` on photographer comments
- `edited` beside time when `editedAt` is set
- Grid badge from `commentCount` overlay, not from `'use cache'`

Empty thread: “No comments yet.”

## Edge cases

- Reply to stub allowed
- XSS shown as text
- Shared email shares authorship
- Rename updates name on next poll
- Pro viewer GET 404
- Easy without username GET 404
- Concurrent replies ordered by time then id
- Photographer cannot edit a reviewer comment
- Reviewer cannot delete another reviewer’s comment
- Reviewer cannot delete a photographer comment
- Unlock-only and delivery GET comments: 404
- No-op edit with the same body does not set `editedAt`
- Reply to stub works

## Implementation steps

1. Schema, access, CRUD, DTO. Done when unit tests cover gallery bind, stub body clear, and viewer 404.
2. Lightbox UI desktop and mobile. Done when reply depth 3 works.
3. Poll merge for create/edit/delete and counts. Done when a second browser updates without reload.
4. Photo move updates comment gallery id.

## Tests

### Unit

- empty and 2001 reject
- author edit sets editedAt
- non-author edit 404
- delete clears body
- stub kept while replies remain
- stub removed after last reply deleted
- parent on another photo reject
- gallery mismatch 404

### Component

- `edited` label
- `Parent deleted` stub
- reviewer name and color
- viewer modal has no thread

### Playwright desktop and mobile

- Comment on unpicked photo
- Reply, reply to reply, reply again (depth 3)
- Edit shows `edited`
- Delete parent: `Parent deleted`, reply remains
- Photographer deletes reviewer comment
- Photographer writes and replies
- Reviewer cannot delete another reviewer comment
- Second context sees create, edit, and delete live
- Photographer sees reviewer comment live
- Pro viewer: no count, no thread, GET 404
- Easy without username: no count, no thread, GET 404
- Easy with username: comment and reply
- Delivery: no thread
- Regenerated Pro link, same email, old comments remain
- Regenerated Easy link, same username, old comments remain
- Mobile sheet, keyboard, Send reachable, swipe to next photo shows the other thread

## Out of scope

Mentions, reactions, attachments, email, edit history, viewer comments.

## Done when

Feature 5 spec acceptance passes on desktop and mobile, including live edit/delete and the `edited` and `Parent deleted` labels.
