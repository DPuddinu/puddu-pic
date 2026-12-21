# Design: Feature 2 — Live selection review

Plan: [`docs/plans/02-live-selection-review.md`](../plans/02-live-selection-review.md).  
Depends on Features 1, 4, and 5. Mode: Operate. Photographer only.

## Job

The photographer watches live selections, compares lists, reads the intersection, and builds the final edit set.

## Desktop

Proof gallery, photographer:

- Left panel, 280px, beside the current grid. Grid stays the photo field.
- Panel title: Review.
- Reviewer rows: color dot, name, pick count, last activity. Easy rows show username. Pro rows may show email.
- Checkbox on each row for compare. Default: all checked.
- Row click filters the grid to that reviewer’s picks.
- Intersection count. Button: Show intersection.
- Final edit set count. Buttons: Use intersection, Clear.
- Each reviewer row also has “Use this reviewer’s selection”.
- Replace on a non-empty set uses ConfirmDialog.

Grid filters: All, one reviewer, Intersection, Final edit set. These combine with search and sort.

Card and lightbox: Add to final edit set / Remove from final edit set. Distinct from admin Select.

Delivery gallery: no review panel.

## Mobile

Review opens as a sheet, separate from the filter drawer. Same rows and actions. Grid remains usable after the sheet closes. Counts stay visible on a Review button in the toolbar.

## Empty

No reviewers: “No reviewers yet.” Intersection empty. Photographer can still add photos to the final edit set by hand.

Included reviewer with zero picks: intersection empty, copy “Intersection is empty.”

## Live

Intersection and filtered grids update without reload when included reviewers pick. Final edit set does not change unless the photographer edits it.

## Test look

Desktop panel and mobile sheet. Uncheck a reviewer. Seed, add, remove. Later picks leave the set unchanged.

## Direction contract

THESIS: The photographer compares lists against the same photo grid. The design refuses a separate spreadsheet of filenames.

OWN-WORLD: Current photographer gallery plus a 280px review panel. Reviewer colors mark people. Final edit set is a photographer state, not a reviewer heart.

STORY: See who picked what, read the intersection, lock a working edit list that later picks do not rewrite.

FIRST VIEWPORT: Photographer proof gallery with review panel left, grid right, intersection and final-edit counts visible.

FORM: Inherit incumbent photographer gallery. Local extension. seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
