# Feature 1: Reviewer selection

Implementation spec for later work. Do not implement from this file until the photographer asks.

Vocabulary lives in [`CONTEXT.md`](../../CONTEXT.md). Shared access rules live in [Feature 4: Proofing mode](./04-proofing-mode.md).

## Goal

A reviewer opens a reviewer link, identifies once, and builds a personal selection of photos. Other reviewers and the photographer see those picks live. Stars stay a separate 1–5 rating.

## Current behavior

Today anyone who opens `/gallery/[slug]` can rate photos. Ratings are stored per signed `gallery_fp` fingerprint. The gallery shows an average. There is no pick, no per-person list, and no reviewer identity. Color tags sit on the photo and any visitor can write them through `PUT /api/v1/photos/:photoId/color`, because `updatePhotoColor` calls `verifySession` and does not require the photographer.

Filenames in a gallery are not unique.

## Settled decisions

- A reviewer can rate and select. A viewer can only see photos.
- After the reviewer password, the reviewer enters name and email. Email is identity. Name is what others see. No email verification in v1.
- The same email continues that reviewer’s ratings and selection on another device.
- Each reviewer has one selection per proof gallery.
- A pick is binary. Stars stay 1–5 and stay separate from picks.
- Reviewers see each other’s picks live, one color per person.
- The system assigns a distinct reviewer color per email in that gallery.
- A photo shows a mark in each picking reviewer’s color. Several reviewers produce several marks.
- Presence shows reviewers currently on the page. Each avatar is the first letter of the name plus that reviewer’s color. Viewers do not appear.
- The photographer may set a pick limit per reviewer. Empty means no maximum.
- There is no Submit button. The selection never freezes. The reviewer can add or remove picks at any time while the gallery is a proof gallery.
- Color tags stay a photographer tool.

## Roles

| Action | Viewer | Reviewer | Photographer |
| --- | --- | --- | --- |
| See photos | yes | yes | yes |
| Rate 1–5 | no | yes | yes, as today for Desk and admin tools |
| Add or remove a pick | no | own selection only | no, unless acting as photographer review tools in Feature 2 |
| See other reviewers’ picks | no | yes, live | yes, live |
| See presence | no | yes | yes |
| Set a color tag | no | no | yes |

## Data

Add tables. Names below are the intended model, not a required SQL spelling.

**reviewers**

- `id`
- `galleryId`
- `email` normalized to lowercase
- `name`
- `color`
- `createdAt`
- unique on `(galleryId, email)`

**picks**

- `id`
- `galleryId`
- `reviewerId`
- `photoId`
- `createdAt`
- unique on `(reviewerId, photoId)`

**ratings**

Keep the existing ratings table for Desk fingerprint `puddupic-desk` and for any photographer-side rating that still uses a fingerprint. Reviewer ratings in a proof gallery must key off `reviewerId`, not `gallery_fp`. A reviewer rating is unique on `(photoId, reviewerId)`.

Gallery fields used here, owned by Feature 4:

- `pickLimit` nullable integer
- reviewer password hash
- reviewer link token

## Reviewer session

1. Reviewer opens the reviewer link.
2. Reviewer enters the reviewer password.
3. Reviewer enters name and email.
4. Server finds or creates the reviewer row for that gallery and email.
5. If the email already exists, keep the stored color. Update the stored name to the latest name entered.
6. Issue a signed reviewer session cookie bound to `galleryId` and `reviewerId`.
7. Later visits with a valid session skip name and email. Password is still required when the session is missing.

A second device that enters the same email joins the same reviewer row, the same selection, and the same ratings.

## Pick rules

- Toggle pick on a photo for the current reviewer.
- Reject a new pick when `pickLimit` is set and the reviewer already has that many picks.
- Removing a pick is always allowed.
- Picks belong to the proof gallery. A delivery gallery has no picks.
- Deleting a photo deletes its picks.

## Live visibility

Reviewers and the photographer see pick changes without a full page refresh. Transport is an implementation choice. Polling, SSE, or another live channel are all acceptable if the marks update while the page stays open.

Each photo in the grid and in the modal shows one mark per reviewer who picked it, in that reviewer’s color.

The current reviewer’s own pick control must stay obvious. Other people’s marks are informational.

## Presence

- Heartbeat while a reviewer has the proof gallery open.
- Drop a reviewer from presence after a short idle timeout.
- Show avatars at the top of the reviewer page and on the photographer’s gallery view.
- Avatar: first letter of the current stored name, filled with the reviewer color.
- Viewers never appear.

## Photographer gallery view

The photographer opening the proof gallery sees every reviewer’s marks and the presence row. Feature 2 owns the selection lists, intersection, and final edit set.

## API and UI work

Replace the current public gallery write path:

- Viewer link: read photos, no rating, no pick, no color, no download.
- Reviewer link: rating and pick mutations require a reviewer session.
- Color tag writes require the photographer.
- Stop using `gallery_fp` as the identity for reviewer ratings.

Keep Desk rating upload on fingerprint `puddupic-desk`. That rating is the photographer’s local vote, not a reviewer pick.

Home copy that says the gallery has no password must change when Feature 4 ships. Viewer links still have no password. Reviewer links do.

## Edge cases

- Two reviewers enter the same email: they share one selection. That is accepted in v1 because email is not verified.
- A reviewer changes the name on a later device: presence and labels use the new name.
- Pick limit lowered below a reviewer’s current count: keep existing picks, block new picks until the count is at or under the limit.
- Reviewer link regenerated: old link dies. Existing reviewer rows and picks stay. The reviewer opens the new link, enters the password, and continues with the same email.
- Empty name or invalid email: reject identity form.

## Out of scope

- Submit, lock, or reopen a selection
- Email verification or reviewer accounts
- Viewer picks
- Using star averages as the selection

## Acceptance

- Two reviewers on two devices build two selections.
- The same email on a second device sees the first device’s picks.
- A reviewer sees another reviewer’s new pick without refreshing.
- A photo picked by two reviewers shows two color marks.
- Presence shows those reviewers and hides viewers.
- A pick over the limit is rejected.
- A reviewer can unpick after any amount of time. No Submit control exists.
- A viewer link cannot rate or pick.
- A reviewer cannot set a color tag.

## Depends on

- Feature 4 for reviewer link, password, and proof gallery status
