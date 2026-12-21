# Feature 3: Desk import of the final edit set

Implementation spec for later work. Do not implement from this file until the photographer asks.

Vocabulary lives in [`CONTEXT.md`](../../CONTEXT.md). The set itself is built in [Feature 2](./02-live-selection-review.md).

## Goal

PudduPics Desk pulls the photographer’s final edit set and marks the matching local files as keepers in the open folder. Desk does not move or delete files.

## Current behavior

Desk uploads a local folder into a PudduPic gallery. Register returns `{ photo: { id, galleryId, gallerySlug } }`. Desk currently checks that `id` is present and then discards it. Upload may send a local rating under fingerprint `puddupic-desk`. Desk can read `avgRating`, `totalRatings`, and `color` back. Desk does not import client choices.

Filenames in a gallery are not unique, so filename match is unsafe.

## Settled decisions

- Match by photo id stored at upload, not by filename.
- Desk imports the final edit set the photographer built.
- Desk marks those local files as keepers in the open folder.
- Desk does not move or delete anything.
- Desk does not guess a set from stars, averages, or one reviewer’s live list.

## What Desk must store at upload

When register succeeds, persist a local map for that upload batch:

- local file path
- `photoId`
- `galleryId`

Keep the map on disk next to Desk’s other local state so a later session can import without re-uploading.

If a file was never uploaded by this Desk install, it has no photo id. Import cannot mark it by filename.

## Import flow

1. Photographer opens the local folder that was uploaded.
2. Photographer chooses the gallery. Easy and Pro proof galleries both appear.
3. Desk requests the final edit set. If the picked gallery is a delivery gallery, Desk first resolves `sourceProofGalleryId` and requests that proof gallery’s set. A delivery id sent to the final-edit-set route is 404. A delivery gallery with null `sourceProofGalleryId` errors and changes no marks. Photographer auth required.
4. Desk matches each returned `photoId` to a local path in the stored map.
5. Desk marks matched files as keepers in the current folder view.
6. Desk reports unmatched ids: in the set but missing locally, and local files with no photo id.

Import is a mark operation. Existing scrematura keep state may be replaced or merged; choose replace for the imported set so the folder reflects the photographer’s final edit set, and say so in the Desk UI.

## API

Add a photographer-only read:

`GET /api/v1/galleries/:proofId/final-edit-set`

Response: `{ photoIds: string[] }`

The path id is the proof gallery. Desk must resolve a picked delivery gallery to `sourceProofGalleryId` before this request. A delivery gallery id returns 404.

Empty set returns an empty list. Desk then clears or leaves keepers according to the replace rule above; empty import means no keepers from the set.

No Desk write-back of keepers is required in v1.

## Edge cases

- Photo deleted on the server after upload: id is absent from the set or unknown locally. Report it.
- Same photo uploaded twice: two photo ids. Match the id Desk stored for that local path.
- Folder moved on disk: stored absolute paths break. Prefer storing path relative to the folder Desk opened at upload, plus gallery id.
- Final edit set changed after import: photographer runs import again.
- Gallery is already a delivery gallery: import still reads the proof gallery’s final edit set, because that is the set that was edited. Delivery gallery photos are new uploads of edited files and will not share proof photo ids.

## Out of scope

- Move, copy, or delete after import
- Lightroom or Capture One catalog sync
- Filename or CSV paste-filter as the primary path
- Importing a live reviewer selection unless the photographer first copied it into the final edit set

## Acceptance

- After upload, Desk still knows each local file’s photo id.
- Import marks exactly the local files whose photo ids are in the final edit set.
- Duplicate filenames do not cause a wrong mark.
- No file is moved or deleted.
- Unmatched ids are listed.
- A non-photographer cannot read the final edit set.

## Depends on

- Feature 2 for the final edit set
- Existing Desk upload register response, which already returns photo id
