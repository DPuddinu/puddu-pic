# Feature 1: Reviewer selection

Implementation spec for later work. Do not implement from this file until the photographer asks.

Vocabulary lives in [`CONTEXT.md`](../../CONTEXT.md). Shared access rules live in [Feature 4: Proofing mode](./04-proofing-mode.md).

## Goal

A reviewer identifies once and builds a personal selection of photos. Other reviewers and the photographer see those picks live. Stars stay a separate 1–5 rating. Easy mode uses a unique username. Pro mode uses the reviewer password, then name and email.

## Current behavior

Today anyone who opens `/gallery/[slug]` can rate photos. Ratings are stored per signed `gallery_fp` fingerprint. The gallery shows an average. There is no pick, no per-person list, and no reviewer identity. Color tags sit on the photo and any visitor can write them through `PUT /api/v1/photos/:photoId/color`, because `updatePhotoColor` calls `verifySession` and does not require the photographer.

Filenames in a gallery are not unique.

## Settled decisions

- A reviewer can rate and select. A Pro viewer can only see photos.
- Easy: after the Easy link, the reviewer enters a username. Username is identity and the name others see. Username is unique in that gallery. No email. No password.
- The same Easy username on another device continues that reviewer’s ratings and selection.
- Pro: after the reviewer password, the reviewer enters name and email. Email is identity. Name is what others see. No email verification in v1.
- The same Pro email continues that reviewer’s ratings and selection on another device.
- Each reviewer has one selection per proof gallery.
- A pick is binary. Stars stay 1–5 and stay separate from picks.
- Reviewers see each other’s picks live, one color per person.
- The system assigns a distinct reviewer color per Easy username or Pro email in that gallery.
- A photo shows a mark in each picking reviewer’s color. Several reviewers produce several marks.
- Presence shows reviewers currently on the page. Each avatar is the first letter of the name plus that reviewer’s color. Pro viewers do not appear.
- The photographer may set a pick limit per Pro reviewer. Empty means no maximum. Easy has no pick limit.
- There is no Submit button. The selection never freezes. The reviewer can add or remove picks at any time while the gallery is a proof gallery.
- Pro color tags stay a photographer tool. Easy color tags may be set by anyone who has entered a username on the Easy link.

## Roles

| Action | Easy link, no username | Easy reviewer | Pro viewer | Pro reviewer | Photographer |
| --- | --- | --- | --- | --- | --- |
| See photos | yes | yes | yes | yes | yes |
| Download originals | yes | yes | no | no | yes |
| Rate 1–5 | no | yes | no | yes | yes, as today for Desk and admin tools |
| Add or remove a pick | no | own selection only | no | own selection only | no, unless acting as photographer review tools in Feature 2 |
| See other reviewers’ picks | no | yes, live | no | yes, live | yes, live |
| See presence | no | yes | no | yes | yes |
| Set a color tag | no | yes | no | no | yes |

## Data

Add tables. Names below are the intended model, not a required SQL spelling.

**reviewers**

- `id`
- `galleryId`
- `email` normalized to lowercase, Pro only
- `username` normalized for uniqueness, Easy only
- `name`
- `color`
- `createdAt`
- unique on `(galleryId, email)` for Pro
- unique on `(galleryId, username)` for Easy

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

- gallery `mode`
- Easy link token
- `pickLimit` nullable integer, Pro only
- reviewer password hash, Pro only
- reviewer link token, Pro only

## Reviewer session

Easy:

1. Reviewer opens the Easy link. Photos and downloads work.
2. Before rating, picking, commenting, or tagging, the reviewer enters a username.
3. Server finds or creates the reviewer row for that gallery and username.
4. If the username already exists, keep the stored color and continue that row.
5. Issue a signed reviewer session cookie bound to `galleryId` and `reviewerId`.
6. Later visits with a valid session skip the username form.

Pro:

1. Reviewer opens the reviewer link.
2. Reviewer enters the reviewer password.
3. Reviewer enters name and email.
4. Server finds or creates the reviewer row for that gallery and email.
5. If the email already exists, keep the stored color. Update the stored name to the latest name entered.
6. Issue a signed reviewer session cookie bound to `galleryId` and `reviewerId`.
7. Later visits with a valid session skip name and email. Password is still required when the session is missing.

A second device that enters the same Easy username or the same Pro email joins the same reviewer row, the same selection, and the same ratings.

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
- Pro viewers never appear. Easy visitors without a username never appear.

## Photographer gallery view

The photographer opening the proof gallery sees every reviewer’s marks and the presence row. Feature 2 owns the selection lists, intersection, and final edit set.

## API and UI work

Replace the current public gallery write path:

- Easy link: read photos and download originals. Rating, pick, comment, and color tag require an Easy reviewer session.
- Pro viewer link: read photos, no rating, no pick, no color, no download.
- Pro reviewer link: rating and pick mutations require a reviewer session.
- Pro color tag writes require the photographer.
- Stop using `gallery_fp` as the identity for reviewer ratings.

Keep Desk rating upload on fingerprint `puddupic-desk`. That rating is the photographer’s local vote, not a reviewer pick.

Home copy that says the gallery has no password must change when Feature 4 ships. Viewer links still have no password. Reviewer links do.

## Edge cases

- Two Pro reviewers enter the same email: they share one selection. That is accepted in v1 because email is not verified.
- Two Easy visitors enter the same username: they share one selection. Username is unique in the gallery.
- A Pro reviewer changes the name on a later device: presence and labels use the new name.
- Pick limit lowered below a Pro reviewer’s current count: keep existing picks, block new picks until the count is at or under the limit.
- Reviewer link regenerated: old link dies. Existing reviewer rows and picks stay. The Pro reviewer opens the new link, enters the password, and continues with the same email. The Easy reviewer opens the new Easy link and continues with the same username.
- Empty username, empty name, or invalid email: reject identity form.

## Out of scope

- Submit, lock, or reopen a selection
- Email verification or reviewer accounts
- Viewer picks
- Using star averages as the selection

## Acceptance

- Two reviewers on two devices build two selections.
- The same Easy username or Pro email on a second device sees the first device’s picks.
- A reviewer sees another reviewer’s new pick without refreshing.
- A photo picked by two reviewers shows two color marks.
- Presence shows those reviewers and hides Pro viewers.
- A Pro pick over the limit is rejected.
- A reviewer can unpick after any amount of time. No Submit control exists.
- A Pro viewer link cannot rate or pick.
- A Pro reviewer cannot set a color tag.
- An Easy reviewer with a username can set a color tag.
- An Easy visitor without a username cannot rate or pick.

## Depends on

- Feature 4 for Easy or Pro mode, links, password, and proof gallery status
