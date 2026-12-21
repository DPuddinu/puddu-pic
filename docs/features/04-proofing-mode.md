# Feature 4: Proofing mode

Implementation spec for later work. Do not implement from this file until the photographer asks.

Vocabulary lives in [`CONTEXT.md`](../../CONTEXT.md). Reviewer identity and picks live in [Feature 1](./01-reviewer-selection.md). Comments live in [Feature 5](./05-photo-comments.md).

## Goal

A new gallery starts as a proof gallery: downloads off, optional watermark, viewer link for looking, reviewer link plus password for choosing. After editing, the photographer publishes a separate delivery gallery with its own link. People who open the delivery gallery can only look.

## Current behavior

A gallery is `{ id, name, slug, createdAt }`. Anyone with `/gallery/[slug]` can view, rate, set color tags, download full-res, and download a ZIP. There is no password, no role link, no watermark, and no proof/delivery split. Home copy says the share link has no password.

## Settled decisions

- Roles: photographer, viewer, reviewer.
- Viewer link: no password. View photos only.
- Reviewer link: password required. Then name and email, then rate, pick, and comment.
- One viewer link and one reviewer link per proof gallery. Photographer can regenerate either link, which kills the old one.
- New gallery starts as Proof. Downloads off. Watermark off until the photographer turns it on.
- Watermark text is photographer-set. Default: gallery name.
- Delivery is a different link and a new gallery with delivery status.
- On the delivery gallery, nobody can take an action: no rate, pick, comment, color tag, or download.
- Proof gallery downloads stay off.
- The photographer still manages both galleries while signed in.

Q31 had described switching the same links to Delivery. The later delivery decision replaces that: delivery is a new gallery and a new link. Proof links keep opening the proof gallery.

## Gallery status

**Proof gallery**

- status `proof`
- viewer link token
- reviewer link token
- reviewer password hash
- `downloadsEnabled` false
- `watermarkEnabled` default false
- `watermarkText` default gallery name
- `pickLimit` nullable

**Delivery gallery**

- status `delivery`
- delivery link token
- optional `sourceProofGalleryId`
- downloads off for anyone opening the delivery link
- no reviewer tools
- no comments
- watermark off unless a later decision adds it

Creating a delivery gallery does not convert the proof gallery. The photographer uploads the edited photos into the delivery gallery, the same way photos enter any gallery today, including from Desk.

## Links

Use unguessable tokens, not the gallery name slug, as the share secret.

Suggested routes:

- `/v/[viewerToken]` viewer
- `/r/[reviewerToken]` reviewer
- `/d/[deliveryToken]` delivery

`/gallery/[slug]` stays available to the signed-in photographer. It must stop being a public writeable gallery.

Regenerating a token invalidates the previous URL immediately.

## Access matrix

| Surface | Viewer link | Reviewer link | Delivery link | Photographer signed in |
| --- | --- | --- | --- | --- |
| See photos | yes | after password | yes | yes |
| Download | no | no | no | yes |
| Rate / pick | no | yes | no | no reviewer identity |
| Comment | no | yes | no | yes |
| Color tag | no | no | no | yes |
| Watermark on proofs | if enabled | if enabled | no | optional preview |

## Watermark

- Applies to proof photo display when enabled.
- Default text is the gallery name.
- Photographer can change the text.
- Delivery gallery shows edited photos without the proof watermark.
- Watermark is a display treatment for proofing. It is not a substitute for turning downloads off.

Exact render path, CSS overlay versus baked preview, is an implementation choice. Full-res originals must not be downloadable from proof or delivery links.

## Reviewer password

- Photographer sets the password when creating or editing the reviewer link.
- Store a hash, not the raw password.
- Wrong password: stay on the password screen.
- Viewer and delivery links never ask for this password.

## Photographer controls

On a proof gallery:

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

Existing galleries today behave like open public galleries. On migrate, treat them as proof galleries with downloads off for share links, and create viewer and reviewer tokens. The photographer must set a reviewer password before the reviewer link works. Do not leave the old slug URL as an anonymous download path.

## Edge cases

- Viewer opens a reviewer URL: password screen, then identity. The viewer link remains the look-only path.
- Reviewer opens a viewer URL: look-only. No picks.
- Delivery link forwarded widely: look-only, which matches the settled rule.
- Proof gallery still reachable after delivery exists: yes. The photographer can regenerate or stop sharing proof links.
- Watermark enabled with empty text: fall back to gallery name.

## Out of scope

- Expiry dates
- Per-person invite links
- Client accounts
- Download of finals from the delivery link
- Same-link switch from Proof to Delivery

## Acceptance

- New gallery is Proof, downloads off, watermark off.
- Viewer link opens photos with no password and no tools.
- Reviewer link asks for the password, then name and email.
- Regenerating a link kills the old URL.
- Photographer can create a delivery gallery with a new link.
- Delivery link shows photos and offers no actions.
- Signed-in photographer can still download and manage both galleries.
- Old public slug URL no longer lets a stranger download or rate.

## Depends on

- Feature 1 and Feature 5 run only on a proof gallery reviewer session
