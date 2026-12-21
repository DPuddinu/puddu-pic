# Proofing feature designs

These designs sit on the implementation plans in [`docs/plans/`](../plans/). They inherit the current web gallery and PudduPics Desk. They do not start a new visual world.

Vocabulary: [`CONTEXT.md`](../../CONTEXT.md). Product: [`PRODUCT.md`](../../PRODUCT.md).

## Order

1. [Feature 4: Proofing mode](./04-proofing-mode.md)
2. [Feature 1: Reviewer selection](./01-reviewer-selection.md)
3. [Feature 5: Photo comments](./05-photo-comments.md)
4. [Feature 2: Live selection review](./02-live-selection-review.md)
5. [Feature 3: Desk import](./03-desk-final-edit-set-import.md)

## Shared web rules

- Inherit current gallery chrome: `bg-zinc-50 dark:bg-black`, existing navbar, `GalleryToolbar`, 4:5 photo cards, black lightbox.
- Type stays the current sans. Display face stays on home only.
- Operate surfaces use the existing `Button`, `Input`, `Sheet`, `Dialog`, `ConfirmDialog`.
- Desktop check: 1280×800. Mobile check: 390×844.
- Mobile tap targets at least 44px. Identity and password inputs use `text-base`.
- Focus rings stay the current `ring` token. WCAG 2.2 AA.
- Motion stays 150–250 ms, state only. Honor `prefers-reduced-motion`.
- Home layout stays. Only copy that promises public rating, tagging, or download changes. Proposed home copy lives in Feature 4 and needs photographer approval before it ships.
- Gallery create chooses Easy or Pro.
- Easy share roles can download. Easy reviewers can set color tags after username.
- Pro share roles never see photographer download, color tags, upload, select, or delete.

## Shared Desk rules

- Inherit Desk Review: charcoal shell, amber current page, keep green, 280px inspector, filmstrip, bottom page bar.
- Feature 3 adds one Review action. It does not restyle cull.
