---
version: 1
slug: "crates-ui-src-main-rs"
primary_target: "crates/ui/src/main.rs"
related_targets: []
---

# PudduPics Desk

Mode: Operate.

Audience: the photographer at a workstation. Job: move one shoot from a local folder to a PudduPic gallery. Task: open, review, cull, compress, upload, then work the galleries. Constraint: native gpui, jumpable bottom nav, local pipeline first.

## Direction contract

THESIS: One photo owns the room, and the bottom page bar is the only map through Review, Compress, Upload, and Galleries. Review owns the folder, rating, and the cull controls. The desk refuses a left rail with mode tabs in the header.

OWN-WORLD: Matte charcoal shell (#0d0d0d, #121212, #161616), warm paper type (#e8e6e1), amber for the current page and selection (#e67e22), keep green (#3d8b6e). Hairline dividers. Filter chips and page cells are flat native controls. Signature move: the current page carries an amber tick on the bottom bar.

STORY: The photographer sees the step and the frame's rating, and can jump to any page. Review filters are All, JPEG, RAW, Kept, and Unrated.

FIRST VIEWPORT: A 44px header holds the name and the shoot counts. The work row is a full-bleed viewer plus a 280px inspector for rating, keep, and that page's controls. Review shows a Filter label over All, JPEG, RAW, Kept, and Unrated, then the cull pass, destination, new pass, copy, and move controls. An 84px filmstrip sits under the viewer. A 68px page bar closes the window. Primary action on Review is Keep; on Compress it is that page's run control.

FORM: Page Bar, position 1 on the grounded list, with the Shoot Timeline header filters from position 5. seed:a4eb73ca22b81342

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
