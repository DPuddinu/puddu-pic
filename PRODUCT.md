# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users of the web app:

- Photographer: owns galleries, uploads the shoot, creates viewer, reviewer, and delivery links, watches selections, and builds the final edit set.
- Viewer: opens a viewer link and looks at photos. Nothing else.
- Reviewer: opens a reviewer link, enters the reviewer password, identifies with name and email, then rates, picks, and comments.

PudduPics Desk is the photographer’s local companion for cull and upload. Desk is not the web product record; see `desk/PRODUCT.md`.

## Product Purpose

PudduPics lets a photographer share one proof gallery through role-specific links so people can look or choose without receiving the originals. After editing, delivery is a separate look-only gallery.

Success: reviewers can finish a selection from a phone or a desktop browser, the photographer can see who picked what, and viewers never get proof downloads.

## Positioning

Proofing is split by role. A viewer link needs no password. A reviewer link needs a password, then a name and email. Delivery is a new gallery with a look-only link. Neighboring tools that publish originals in one public album cannot truthfully claim that split.

## Operating Context

- Desk prepares and uploads a shoot into a gallery.
- The photographer sends a viewer link, a reviewer link, or later a delivery link.
- Reviewers work in the browser, often on a phone, and continue the same selection on another device with the same email.
- The photographer reviews live picks, intersection, comments, and presence, then imports the final edit set in Desk.
- Vocabulary lives in `CONTEXT.md`. Feature specs live in `docs/features/`.

## Capabilities and Constraints

Confirmed:

- Viewer link: look only, no password, no rate, pick, comment, or download.
- Reviewer link: password, then name and email. Ratings, personal selection, comments. No Submit freeze.
- Delivery link: look only. No rate, pick, comment, or download.
- Proof downloads are off. Optional watermark, defaulting to the gallery name.
- Optional pick limit per reviewer.
- Live colored picks. Presence is reviewers only.
- Comments are nested. Edited comments show as edited. Deleted parents show as Parent deleted.
- Desk matches keepers by photo id stored at upload.

Open:

- Exact watermark artwork beyond the gallery-name default.
- Whether the photographer wants a public accessibility statement beyond the WCAG target below.

## Brand Commitments

Product name: PudduPics. Desk display name: PudduPics Desk.

## Evidence on Hand

- Web app in the repo root: Next.js gallery, photographer admin, current public gallery.
- Desk app under `desk/`.
- Domain vocabulary in `CONTEXT.md`.
- Do not fabricate testimonials, client names, shoot counts, or benchmarks.

## Product Principles

1. Role decides what a person can do. A link is not a generic public gallery.
2. Proofs stay on the site until the photographer delivers a separate gallery.
3. A reviewer’s selection stays editable. The photographer’s final edit set is a different list.
4. Match local files by photo id, never by filename.
5. The photographer’s desk work and the client’s browser work stay in their own apps.

## Accessibility & Inclusion

Web gallery target: WCAG 2.2 AA.
