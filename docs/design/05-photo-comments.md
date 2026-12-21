# Design: Feature 5 — Photo comments

Plan: [`docs/plans/05-photo-comments.md`](../plans/05-photo-comments.md).  
Depends on Feature 4 and Feature 1. Mode: Operate in the thread. Experience on the photo.

## Job

Reviewers and the photographer comment on any proof photo and reply in a nested thread. Easy needs a username first. Pro viewers, Easy visitors without username, and delivery see nothing. Easy authors show username and color.

## Grid

Identified Easy reviewer, Pro reviewer, and photographer proof cards show a comment count when `commentCount` > 0. Count ignores deleted stubs. Easy without username, Pro viewer, and delivery cards show no count.

## Lightbox thread

Desktop, 768px and up:

- Right panel, 360px, under the photo chrome.
- Panel sits below Close. Next stays usable; the panel does not cover Close or Next.
- Photo remains the large field on the left.

Mobile, below 768px:

- Bottom sheet. Photo stays visible above the sheet.
- Sheet respects safe area. Composer and Send stay above the keyboard.
- Changing photo loads that photo’s thread.

Thread:

- Oldest at top.
- Reviewer: name in reviewer color.
- Photographer: label `Photographer`.
- Time. `edited` beside time when `editedAt` is set.
- Body as text.
- Reply, Edit, Delete on own comments. Photographer also sees Delete on others.
- Indent to depth 6, then flat. Reply still works.
- Deleted parent with replies: `Parent deleted`, no body, no name.
- Empty: “No comments yet.”
- Truncated: “Older comments are hidden.”

Composer: one field, Send. Reply sets a “Replying to {name}” line with Cancel.

429: keep composer text, toast.

## Hidden

Easy without username, Pro viewer lightbox, delivery lightbox, unlock-only: no thread, no count.

## Test look

Desktop and mobile: comment, reply to depth 3, edit shows `edited`, delete parent shows `Parent deleted`, viewer has no thread, mobile sheet keeps Send reachable.

## Direction contract

THESIS: The photo stays open. The thread is a side conversation. The design refuses a comments page that leaves the photo.

OWN-WORLD: Black lightbox, current type, reviewer color on names. Photographer comments use the word Photographer, no fake avatar.

STORY: Read the thread, reply, see edits live.

FIRST VIEWPORT: Desktop lightbox with photo left and 360px thread right. Mobile lightbox with photo above a bottom sheet.

FORM: Inherit incumbent lightbox. Local extension. seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
