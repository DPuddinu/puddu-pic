# Plan: Feature 3 — Desk import of the final edit set

Spec: [`docs/features/03-desk-final-edit-set-import.md`](../features/03-desk-final-edit-set-import.md).  
Depends on: [Feature 2](./02-live-selection-review.md).

## Goal

Desk stores photo ids at upload, later imports the proof gallery final edit set, and marks matching local files Kept. No move or delete. Match by photo id only.

## Locked decisions

Map file:

- Directory: same app-data root as selections, subfolder `uploads`. Windows: `%APPDATA%\PudduPic\desk\uploads\`.
- Path: `{galleryId}.json`
- JSON: `{ "version": 1, "entries": [ { "photoId", "folderKey", "relativePath", "absolutePath", "uploadedAt" } ] }`
- No gallery-level `folderKey`.
- `folderKey` uses the exported `selection_store` canonical helper, `\\?\` stripped. Null when no folder was open at upload.
- `relativePath` is set only when the file sits in the folder open at upload. Desk scan is top-level, so this is usually the filename.
- Path compare strips `\\?\` and is case-insensitive on Windows.
- Snapshot the open folder root at upload start. `publish_kept_photos` receives that root. Append uses the open folder if one is open.

Match, in this order, for each entry:

1. If `absolutePath` still exists and sits inside the open folder, use that file.
2. Else if `folderKey` equals the open folder key and `relativePath` is set, use `openFolder.join(relativePath)` when that file exists.
3. Else the entry is unmatched for this open folder.

Folder-move rematch, only after confirm and only when rewriting the map:

- Run rematch separately for each distinct previous `folderKey` that is not null and is not the open folder key.
- For one previous key, collect entries with that key whose `absolutePath` no longer exists.
- Drop entries whose `relativePath` is null from that rematch set. Those entries never rematch by name. They stay unmatched unless step 1 still finds `absolutePath`.
- If the remaining rematch set is empty, rematch does not run for that key. An empty set is a failure, not a success.
- Rematch succeeds for that key only when every remaining entry finds an existing file at `openFolder.join(relativePath)`.
- If any of those relative files is missing, rewrite nothing for that key. Absolute-path matches from step 1 still apply. Missing files go to the unmatched report.
- If rematch succeeds, rewrite only those rematched entries: `folderKey` becomes the open folder key, `absolutePath` becomes `openFolder.join(relativePath)`. Then run match again.
- A different shoot that merely shares camera filenames does not rematch, because rematch requires the previous absolute paths to be gone and the full previous relative set to be present.
- Entries with `relativePath: null` never rematch by name. They match only by surviving `absolutePath`.

Other locks:

- Writes: process-wide mutex. Four upload workers merge after each successful register. Windows replace: tmp, remove destination, rename.
- Register success + map write failure: warning, one retry. Photo stays registered.
- Cancel or partial failure keeps ids already registered.
- Re-upload of the same path appends the new photo id. Import matches if any stored id for that resolved path is in the set.
- Import requires an open folder. Blocked during upload, cull copy/move, compress, and scan.
- `folder_gen` checked before fetch, when fetch returns, and again after confirm. Folder change discards the result. Confirm cancel does not rewrite the map.
- Delivery pick resolves `sourceProofGalleryId`, GETs that proof set, loads the proof map. Null source: error dialog, no marks changed.
- Gallery cache stores `status` and `sourceProofGalleryId`, serde defaults `proof` / null, refresh on import.
- Replace clears Kept only, leaves Rejected, then marks matched files Kept. Confirm copy states that. Empty set also confirms.
- Apply marks with `index.set_cull`. No pair-sync helpers. Pair sync does not mark a sibling without its own photo id.
- After marks change, call `persist_selection`, which writes through `selection_store::save_index`. Folder reopen and Desk restart must restore the imported Kept set. Then refresh the Kept filter.
- 401: clear token, login, retry once.
- Pre-map galleries: every set id unmatched. Re-upload mints new ids and does not restore the old set.
- Review UI: Import final edit set, gallery picker, background fetch, confirm, report dialog of unmatched set ids and open-folder files with no stored id.
- Gallery picker lists Easy and Pro proof galleries, and delivery galleries of either mode.
- Tests: `cargo test` plus manual desktop. No mobile Desk.

## Web contract from Feature 2

- `GET /api/v1/galleries` photographer list includes `status`, `sourceProofGalleryId`
- `GET /api/v1/galleries/:proofId/final-edit-set` → `{ photoIds: string[] }`, Bearer, 401 if logged out, 404 if delivery id is passed

This plan does not reimplement those routes. It consumes them. If a field is missing, Feature 2 is not done.

## Desk modules

- `upload_map.rs` mutex, tmp+rename, merge, relative rematch
- `upload_one` returns registered id to the merger
- test seam: `PhotoRegistrar` trait so cargo tests can mock register
- `ApiClient::final_edit_set`
- import action in Review

## Edge cases

- Duplicate remote filenames, two ids, one id in the set: only the matching local path is marked
- File deleted locally: unmatched
- Map path outside open folder: unmatched, listed
- Network fail: keepers unchanged
- Pair sync on or off: same id-only marks
- Gallery move of photos: map keyed by upload gallery; if `galleryId` on the photo changed, import reports unmatched
- Restart Desk: map still loads
- Folder switch during fetch: marks unchanged
- Second import after rematch still finds files
- Append-from-elsewhere matches only when that folder is open

## Implementation steps

1. Map store with mutex and tests under 4-thread merge. Done when 100 mocked registers keep 100 ids.
2. Persist ids on create-upload and append-upload, including cancel. Done when restart loads the map.
3. Client fetch, delivery→proof resolve, relative rematch. Done when cargo tests cover those cases.
4. Replace Kept, leave Rejected, report dialog, Review UI.

## Tests

### cargo test

- mutex merge keeps all ids
- tmp+rename round-trip
- restart load
- Windows-style prefix normalize
- relative rematch after folder rename in a temp dir
- duplicate filenames in one folder, import one id
- re-upload keeps old id match
- delivery gallery resolves to proof map
- pair sync on does not mark unuploaded RAW
- pair sync on marks uploaded RAW only if its id is in the set
- empty set clears Kept, leaves Rejected
- import never calls cull copy/move
- map write failure surfaces warning
- folder_gen change after confirm discards marks
- confirm cancel does not rewrite the map
- different shoot with the same filenames does not rematch
- rematch refuses when one previous relative file is missing
- delivery with null sourceProofGalleryId errors
- 401 clears token and retries once
- append-from-elsewhere matches only when that folder is open
- rematch refuses when every considered entry has `relativePath: null`
- rematch runs per distinct previous `folderKey`
- rematch rewrite sets `absolutePath` to `openFolder.join(relativePath)`
- import persists marks through `persist_selection` / `selection_store::save_index`
- restart or folder reopen restores imported Kept marks

### Manual Desk desktop

- Upload, restart Desk, import, Keep badges match the set
- No files moved
- Re-import after set change
- Pick delivery gallery, marks come from proof set
- Moved folder with same relative files still imports

### Web

Feature 2 already denies non-photographer GET. This plan adds a Desk 401 test with no Bearer.

## Out of scope

Filename fallback, Lightroom sync, move/copy after import, mobile Desk, pair-sync marks without photo ids.

## Done when

Feature 3 spec acceptance passes, ids survive restart, import marks by id only, and a moved folder rematches by relative path when the files are still there.
