# Feature 5: Photo comments

Implementation spec for later work. Do not implement from this file until the photographer asks.

Vocabulary lives in [`CONTEXT.md`](../../CONTEXT.md). Access lives in [Feature 4](./04-proofing-mode.md). Reviewer identity lives in [Feature 1](./01-reviewer-selection.md).

## Goal

On a proof gallery, reviewers and the photographer can comment on every photo and reply in a Reddit-style tree. Comments update live. An edited comment shows the word edited.

## Current behavior

Photos have an optional caption set at upload. There are no comments, replies, or threads.

## Settled decisions

- A reviewer can comment on every photo, not only on picks.
- Replies nest without a depth limit, same as Reddit.
- Reviewers and the photographer can read, write, and reply.
- Easy comments require a username. Easy authors show username and reviewer color.
- Pro viewers see no comments.
- Easy visitors without a username see no comments.
- Author can edit or delete their own comment.
- Photographer can delete any comment.
- Deleting a parent leaves replies, marked as parent deleted.
- If a comment is edited, show a clear `edited` label, as Instagram or WhatsApp do.
- New comments appear live, same as selections.
- Delivery gallery has no comments.

## Roles

| Action | Easy, no username | Easy reviewer | Pro viewer | Pro reviewer | Photographer |
| --- | --- | --- | --- | --- | --- |
| Read thread | no | yes | no | yes | yes |
| Write comment or reply | no | yes | no | yes | yes |
| Edit own comment | no | yes | no | yes | yes |
| Delete own comment | no | yes | no | yes | yes |
| Delete any comment | no | no | no | no | yes |

A delivery link shows no thread.

## Data

**comments**

- `id`
- `galleryId`
- `photoId`
- `parentId` nullable
- `authorKind` `reviewer` or `photographer`
- `reviewerId` nullable
- `body`
- `createdAt`
- `editedAt` nullable
- `deletedAt` nullable

A deleted comment keeps its row so replies can still hang under “parent deleted”. Body is cleared or hidden.

## Thread rules

- Top-level comments have `parentId` null.
- A reply points at another comment on the same photo.
- Unlimited nesting.
- Sort siblings by `createdAt` ascending, oldest first, so a conversation reads downward.
- Show reviewer name and reviewer color on reviewer comments. Easy name is the username.
- Show a photographer label on photographer comments.

## Edit

- Only the author edits.
- Empty body after trim is rejected.
- On successful edit, set `editedAt` and show the word `edited` next to the timestamp or author line.
- Do not keep a public edit history in v1.

## Delete

- Author delete or photographer delete sets `deletedAt`.
- If the comment has replies, keep a stub labeled parent deleted.
- If the comment has no replies, it may disappear from the thread.
- Photographer delete uses the same stub rule.

## Live updates

Reviewers and the photographer see new, edited, and deleted comments without refreshing the page. Same live requirement as picks.

## UI

- Photo modal on the reviewer proof gallery and on the photographer proof gallery shows the thread.
- Grid may show a comment count.
- Easy proof gallery without username, Pro viewer proof gallery, and every delivery view omit the thread and the count.

## Edge cases

- Photo deleted: delete or hide its comments with the photo.
- Reviewer renamed: old comments show the current reviewer name.
- Reviewer link regenerated: same Pro email or Easy username continues the same comments.
- Two people share one email: they share comment authorship. Accepted in v1.
- Delivery created later: proof comments stay on the proof gallery. They do not copy onto edited delivery photos.

## Out of scope

- Viewer comments
- Email on reply
- Mentions, reactions, attachments
- Edit history
- Comments on the delivery gallery

## Acceptance

- Reviewer comments on a photo that is not picked.
- Reply-to-reply works past two levels.
- Pro viewer sees no comments. Easy visitor without username sees no comments.
- Author edit shows `edited`.
- Author can delete own comment. Photographer can delete any comment.
- Replies remain under a deleted parent stub.
- A second open reviewer page sees the new comment live.
- Delivery gallery shows no comments.

## Depends on

- Feature 1 for reviewer session, name, and color
- Feature 4 for proof versus delivery access
