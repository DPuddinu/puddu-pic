# Design: Feature 1 — Reviewer selection

Plan: [`docs/plans/01-reviewer-selection.md`](../plans/01-reviewer-selection.md).  
Depends on Feature 4 design. Mode: Operate on identity and picks. Experience on the photo.

## Job

After the password, the reviewer enters name and email, then rates and picks. Other reviewers and the photographer see colored marks and presence. There is no Submit.

## Entry

1. No session, no unlock: Feature 4 password page.
2. Unlock, no session: identity form. No photos.
3. Valid session: gallery.

Identity form matches the password gate layout.

- `h1`: “Who is reviewing?”
- Line: “Your email keeps this selection on another device.”
- Name, 1–40. Email.
- Button: “Enter gallery”
- Errors inline. Empty name and invalid email stay on the form.
- Mobile: `text-base` inputs, full-width 44px button.

## Reviewer gallery

Desktop:

- Presence row under the toolbar: 28px circles, first letter of the name, fill = reviewer color, 2px gap. Overflow scrolls horizontally. Viewers never appear.
- Toolbar: My picks filter. Hide rating and color filters. Hide download.
- Limit text when `pickLimit` is set: “3 of 10 picks”. No limit: “3 picks”.
- Card: heart, 44px hit area, bottom-right. Own stars, bottom-left, own rating only. Pick marks: up to 5 color dots, then `+N`.
- Own pick: heart filled. Other people’s marks stay informational.
- Lightbox: photo center. Bottom chrome: own stars, heart, pick dots. Watermark if enabled.

Mobile 390:

- Presence row horizontal under the name.
- Heart 44px. Bottom chrome respects safe area.
- My picks in the current filter sheet.

Photographer proof gallery:

- Same presence row and pick dots.
- No heart. Photographer stars and color tags stay.
- Averages may show for the photographer.

Viewer and delivery: no presence, no hearts, no dots, no stars.

## Pick limit

Adding past the limit: heart reverts, toast “Pick limit reached.” Existing picks stay if the limit is later lowered.

429 pick: heart reverts, toast.

## Live

Marks and presence update without reload. No “saved” banner. No Submit.

## Test look

Desktop and mobile: identity form, heart, presence, My picks, two colors on one photo, viewer has none of these.

## Direction contract

THESIS: The reviewer’s own heart is the action. Other picks are color marks. The design refuses a Submit bar.

OWN-WORLD: Current gallery cards and black lightbox. Reviewer color is the only new chroma, used for presence, marks, and the filled heart.

STORY: Identify once, pick freely, see who else is here.

FIRST VIEWPORT: Identity is a centered form. The gallery opens on presence, pick count, and the photo grid with hearts.

FORM: Inherit incumbent gallery. Local extension. seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
