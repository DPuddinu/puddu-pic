# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users of the web app:

- Photographer: owns galleries, chooses Easy or Pro when creating a gallery, uploads the shoot, creates share links, watches selections, and builds the final edit set.
- Easy visitor: opens an Easy link, looks, and downloads. After a unique username, rates, picks, comments, and sets color tags.
- Viewer: opens a Pro viewer link and looks at photos. Nothing else.
- Reviewer: opens a Pro reviewer link, enters the reviewer password, identifies with name and email, then rates, picks, and comments.

PudduPics Desk is the photographer’s local companion for cull and upload. Desk is not the web product record; see `desk/PRODUCT.md`.

## Product Purpose

PudduPics lets a photographer share a gallery in Easy mode or Pro mode. Easy is one link for friends and models: look, download, and choose with a username. Pro splits looking from choosing, keeps proof downloads off, and uses a reviewer password plus email. After editing, delivery is a separate gallery.

Success: a casual Easy share works from one link, a Pro reviewer can finish a selection from a phone or a desktop browser, the photographer can see who picked what, and Pro viewers never get proof downloads.

## Positioning

The photographer picks Easy or Pro at gallery create. Easy is one link with username identity and downloads. Pro splits viewer and reviewer links, and keeps share downloads off. Neighboring tools that publish originals in one public album cannot truthfully claim that split.

## Operating Context

- Desk prepares and uploads a shoot into a gallery.
- The photographer creates an Easy or Pro gallery and sends the matching links.
- Easy reviewers work in the browser with a username. Pro reviewers continue the same selection on another device with the same email.
- The photographer reviews live picks, intersection, comments, and presence, then imports the final edit set in Desk.
- Vocabulary lives in `CONTEXT.md`. Feature specs live in `docs/features/`.

## Capabilities and Constraints

Confirmed:

- Gallery mode is Easy or Pro at create, and does not switch later.
- Easy link: look and download with the link. Username, then rate, pick, comment, color tag. No password. No email. No pick limit.
- Easy delivery link: look and download. No rate, pick, comment, or color tag.
- Pro viewer link: look only, no password, no rate, pick, comment, or download.
- Pro reviewer link: password, then name and email. Ratings, personal selection, comments. No Submit freeze.
- Pro delivery link: look only. No rate, pick, comment, or download.
- Optional watermark, defaulting to the gallery name.
- Optional pick limit per Pro reviewer.
- Live colored picks. Presence is reviewers only.
- Comments are nested. Edited comments show as edited. Deleted parents show as Parent deleted.
- Desk matches keepers by photo id stored at upload.
- Existing production galleries migrate to Easy.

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

1. Gallery mode decides the share rules. Easy is one open link. Pro splits looking from choosing.
2. Proofs stay on the site until the photographer delivers a separate gallery.
3. A reviewer’s selection stays editable. The photographer’s final edit set is a different list.
4. Match local files by photo id, never by filename.
5. The photographer’s desk work and the client’s browser work stay in their own apps.

## Accessibility & Inclusion

Web gallery target: WCAG 2.2 AA.
