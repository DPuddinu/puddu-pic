# Feature 4: Proofing mode

Implementation spec for later work. Do not implement from this file until the photographer asks.

Vocabulary lives in [`CONTEXT.md`](../../CONTEXT.md). Reviewer identity and picks live in [Feature 1](./01-reviewer-selection.md). Comments live in [Feature 5](./05-photo-comments.md).

## Goal

When creating a gallery, the photographer chooses Easy or Pro. Easy shares one link: look and download with the link, username to choose. Pro shares a viewer link for looking and a reviewer link plus password for choosing. After editing, the photographer publishes a separate delivery gallery.

## Current behavior

A gallery is `{ id, name, slug, createdAt }`. Anyone with `/gallery/[slug]` can view, rate, set color tags, download full-res, and download a ZIP. There is no password, no role link, no watermark, and no proof/delivery split. Home copy says the share link has no password.

## Settled decisions

- Gallery mode is `easy` or `pro`, chosen at create, and does not switch later.
- Easy: one Easy link. The link alone lets a person look and download originals. Username is required before rate, pick, comment, or color tag. No password. No email.
- Pro roles: photographer, viewer, reviewer.
- Pro viewer link: no password. View photos only. No download.
- Pro reviewer link: password required. Then name and email, then rate, pick, and comment. No download.
- One Easy link per Easy proof gallery. One viewer link and one reviewer link per Pro proof gallery. Photographer can regenerate a link, which kills the old one.
- New gallery starts as Proof. Watermark off until the photographer turns it on.
- Watermark text is photographer-set. Default: gallery name.
- Delivery is a different link and a new gallery with delivery status. Delivery inherits the proof gallery’s Easy or Pro mode.
- Pro delivery: look only. No rate, pick, comment, color tag, or download.
- Easy delivery: look and download originals. No rate, pick, comment, or color tag.
- The photographer still manages both galleries while signed in.
- Existing production galleries migrate to Easy.

Q31 had described switching the same links to Delivery. The later delivery decision replaces that: delivery is a new gallery and a new link. Proof links keep opening the proof gallery.

## Gallery status

**Proof gallery**

- status `proof`
- mode `easy` or `pro`
- Easy: `easyToken`
- Pro: viewer link token, reviewer link token, reviewer password hash
- Easy share downloads on. Pro share downloads off.
- `watermarkEnabled` default false
- `watermarkText` default gallery name
- `pickLimit` nullable, Pro only

**Delivery gallery**

- status `delivery`
- same mode as the source proof gallery
- delivery link token
- optional `sourceProofGalleryId`
- Easy delivery: share downloads on
- Pro delivery: share downloads off
- no reviewer tools
- no comments
- watermark off unless a later decision adds it

Creating a delivery gallery does not convert the proof gallery. The photographer uploads the edited photos into the delivery gallery, the same way photos enter any gallery today, including from Desk.

## Links

Use unguessable tokens, not the gallery name slug, as the share secret.

Suggested routes:

- `/e/[easyToken]` Easy proof
- `/v/[viewerToken]` Pro viewer
- `/r/[reviewerToken]` Pro reviewer
- `/d/[deliveryToken]` delivery. Easy delivery: look and download. Pro delivery: look only.

`/gallery/[slug]` stays available to the signed-in photographer. It must stop being a public writeable gallery.

Regenerating a token invalidates the previous URL immediately.

## Access matrix

| Surface | Easy link | Pro viewer | Pro reviewer | Easy delivery | Pro delivery | Photographer signed in |
| --- | --- | --- | --- | --- | --- | --- |
| See photos | yes | yes | after password | yes | yes | yes |
| Download originals | yes | no | no | yes | no | yes |
| Rate / pick | after username | no | after identity | no | no | no reviewer identity |
| Comment | after username | no | after identity | no | no | yes, on proof |
| Color tag | after username | no | no | no | no | yes |
| Watermark on proofs | if enabled | if enabled | if enabled | no | no | optional preview |

## Watermark

- Applies to proof photo display when enabled.
- Default text is the gallery name.
- Photographer can change the text.
- Delivery gallery shows edited photos without the proof watermark.
- Watermark is a display treatment. Easy downloads still return the original file.

Exact render path, CSS overlay versus baked preview, is an implementation choice. Pro share links must not download full-res originals. Easy share links may.

## Reviewer password

- Pro only. Photographer sets the password when creating or editing the reviewer link.
- Store a hash, not the raw password.
- Wrong password: stay on the password screen.
- Easy links, viewer links, and delivery links never ask for this password.

## Photographer controls

On create gallery: choose Easy or Pro.

On an Easy proof gallery:

- copy Easy link
- regenerate Easy link
- toggle watermark and edit watermark text
- create delivery gallery

On a Pro proof gallery:

- copy viewer link
- copy reviewer link
- set or change reviewer password
- regenerate either link
- set pick limit
- toggle watermark and edit watermark text
- create delivery gallery

On a delivery gallery:

- copy delivery link
- regenerate delivery link
- upload edited photos

## Existing galleries

Existing galleries today behave like open public galleries. On migrate, treat them as Easy proof galleries, mint Easy tokens, and turn share downloads on. Do not leave the old slug URL as an anonymous download path.

## Edge cases

- Easy visitor opens the Easy link: photos and download, then username before choosing.
- Viewer opens a Pro reviewer URL: password screen, then identity. The viewer link remains the look-only path.
- Reviewer opens a Pro viewer URL: look-only. No picks.
- Easy delivery link forwarded widely: look and download.
- Pro delivery link forwarded widely: look-only.
- Proof gallery still reachable after delivery exists: yes.
- Watermark enabled with empty text: fall back to gallery name.
- Mode cannot change after create.

## Out of scope

- Switching a gallery from Easy to Pro or Pro to Easy
- Expiry dates
- Per-person invite links
- Client accounts
- Download of finals from a Pro delivery link
- Same-link switch from Proof to Delivery

## Acceptance

- New gallery requires Easy or Pro.
- Easy link opens photos and downloads with no password. Username is required before choosing.
- Pro viewer link opens photos with no password and no tools.
- Pro reviewer link asks for the password, then name and email.
- Regenerating a link kills the old URL.
- Photographer can create a delivery gallery with a new link.
- Easy delivery link shows photos and allows download.
- Pro delivery link shows photos and offers no actions.
- Signed-in photographer can still download and manage both galleries.
- Old public slug URL no longer lets a stranger download or rate.
- Existing galleries become Easy.

## Depends on

- Feature 1 and Feature 5 run on a proof gallery after Easy username or Pro reviewer session
