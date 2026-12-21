# Design: Feature 3 — Desk import of the final edit set

Plan: [`docs/plans/03-desk-final-edit-set-import.md`](../plans/03-desk-final-edit-set-import.md).  
Depends on Feature 2. Mode: Operate. Desk Review only. No mobile Desk.

## Job

The photographer imports the proof gallery final edit set and marks matching local files Kept. No move or delete.

## Inherit

Keep Desk Review: header filters, viewer, 280px inspector, filmstrip, Keep, pair sync, bottom page bar.

## Placement

Review inspector, below pair sync:

- Button: `Import final edit set`
- Enabled only with an open folder, and not during upload, cull copy/move, compress, or scan.

## Flow

1. Click Import.
2. Gallery picker lists Easy and Pro proof galleries, and delivery galleries, from the photographer list.
3. Fetch on a background thread. Inspector shows “Loading final edit set…”.
4. Confirm: “Replace keepers with the final edit set. Rejected marks stay unless a file is imported.” Empty set uses the same confirm.
5. Cancel: no mark change, no map rewrite.
6. Success: Kept marks update, Kept filter refresh, persist selection.
7. Report dialog: unmatched set ids, and open-folder files with no stored photo id.

Delivery pick resolves the source proof gallery. Null source: error dialog, marks unchanged.

401: login again, retry once, then visible error.

Network fail: keepers unchanged.

## Marks

Replace clears Kept only. Rejected stays unless that file is imported, then it becomes Kept. Pair sync does not mark a sibling that has no photo id.

## Report

Dialog, not a toast. Two lists. Empty lists say “None.” Pre-map galleries: every set id unmatched, with a line that re-upload mints new ids.

## Test look

Manual desktop: upload, restart, import, Keep badges match the set, no files moved, delivery gallery imports the proof set, moved folder rematches when relative files are still there.

## Direction contract

THESIS: Import is a Review mark action. The design refuses a new Desk page and refuses move/copy after import.

OWN-WORLD: Desk charcoal, amber current page, keep green on imported keepers. The inspector button uses the same flat control language as pair sync.

STORY: Pick the gallery, confirm replace, read the unmatched report, keep culling.

FIRST VIEWPORT: Review with the open folder, Keep as the primary mark, Import final edit set in the inspector.

FORM: Inherit Desk Review. Local extension. seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
