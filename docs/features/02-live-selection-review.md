# Feature 2: Live selection review

Implementation spec for later work. Do not implement from this file until the photographer asks.

This replaces the earlier “submit / close selection” idea. Reviewers do not press Submit. Selections stay live and editable.

Vocabulary lives in [`CONTEXT.md`](../../CONTEXT.md). Per-reviewer picks live in [Feature 1](./01-reviewer-selection.md). Desk import lives in [Feature 3](./03-desk-final-edit-set-import.md).

## Goal

The photographer watches every reviewer’s current selection, compares chosen lists, sees the intersection, and builds the final edit set that will be edited and later imported by Desk.

## Current behavior

The gallery can filter by average rating or color tag and copy matching filenames. There is no per-person list, no intersection, and no photographer-owned edit set. Filename copy is a weak stand-in and fails when filenames repeat.

## Settled decisions

- There is no Submit button and no freeze.
- The photographer sees each reviewer’s current selection.
- Intersection is computed from the selections the photographer chooses to compare. Default: every current selection.
- After seeing lists and intersection, the photographer builds a final edit set. Start from the intersection, from one reviewer’s selection, or from empty, then add or remove photos.
- Desk imports that final edit set, not a raw reviewer list, unless the photographer copied that list into the final edit set.
- In-app only in v1. The proof gallery shows reviewer activity. No email in v1.
- Because nothing is submitted, activity means current reviewers, pick counts, and recent pick or comment changes.

## Roles

Only the photographer uses this feature. Reviewers keep editing their own live selections. Viewers see none of these tools.

## Data

**final_edit_set_items**

- `galleryId`
- `photoId`
- `createdAt`
- unique on `(galleryId, photoId)`

The final edit set belongs to the proof gallery. It is independent of any reviewer selection. Changing a reviewer pick does not rewrite the final edit set.

Intersection is computed, not stored.

## Photographer screens

On the proof gallery, photographer-only:

1. Reviewer list: name, color, pick count, last activity time. Easy rows use username and have no email. Pro rows may show email.
2. One reviewer’s selection: filter the gallery to that reviewer’s current picks.
3. Compare: photographer selects which reviewers to include. Default: all reviewers who have a reviewer row.
4. Intersection: photos present on every included selection.
5. Final edit set: the photographer’s working list.

Actions on the final edit set:

- Replace with intersection
- Replace with one reviewer’s selection
- Clear
- Add or remove individual photos

Show a live count on the final edit set.

## Intersection rules

- Include a reviewer’s current picks at read time.
- A reviewer with zero picks makes the intersection empty if that reviewer is included.
- The photographer can exclude empty or unwanted reviewers before reading the intersection.
- Intersection updates when included reviewers change picks, without refresh.

## Activity, in place of submit

The proof gallery photographer view shows:

- who has a reviewer row
- each pick count
- last pick or comment time

No “submitted” state exists. No reopen action exists.

## Notifications

v1 is in-app only. The photographer sees activity on the gallery. No email, no push, no digest.

## Edge cases

- Reviewer unpicks a photo that is already on the final edit set: the final edit set keeps the photo until the photographer removes it.
- Reviewer is excluded from compare: that reviewer’s picks stay stored and stay visible on that reviewer’s own filter.
- Photo deleted: remove it from picks, intersection results, and the final edit set.
- Proof gallery with no reviewers: intersection is empty. Photographer can still build a final edit set by hand.

## Out of scope

- Submit, lock, deadline, reminder
- Automatic final edit set from stars or averages
- Email when a reviewer “finishes”
- Desk marking, which is Feature 3

## Acceptance

- Photographer can open each reviewer’s current picks.
- Default compare uses every current selection.
- Intersection matches the photos shared by the included selections.
- Photographer can seed the final edit set from intersection, from one selection, or from empty, then edit it.
- A later reviewer pick change does not silently change the final edit set.
- No Submit control appears for reviewers.
- No email is sent.

## Depends on

- Feature 1 for reviewer rows and picks
- Feature 4 for photographer access to the proof gallery
- Feature 5 for comment activity timestamps
