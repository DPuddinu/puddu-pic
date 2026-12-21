# Design: Feature 4 — Proofing mode

Plan: [`docs/plans/04-proofing-mode.md`](../plans/04-proofing-mode.md).  
Mode: Experience on share galleries. Operate on photographer controls and the password gate.

## Job

A viewer opens a viewer link and looks. A reviewer opens a reviewer link and enters the password. After Feature 4, that reviewer still only looks. The photographer manages links, password, watermark, pick limit, and delivery from the proof gallery.

## Inherit

Keep the current gallery grid, lightbox, navbar search, and admin list. Add role chrome. Do not restyle the photo.

## Surfaces

### 1. Viewer gallery `/v/[token]/g`

Desktop 1280:

- Navbar: PudduPics, search, theme. No upload, no logout unless the photographer opened this URL; share role still wins, so photographer tools stay hidden.
- Toolbar: gallery name on the left. Search may stay. No download, no stars filter, no color filter, no Select.
- Grid: current 4:5 cards. Filename search may stay. No download icon, no stars, no color dots.
- Lightbox: black field, photo centered, Close, Prev, Next. Bottom chrome is empty of stars and colors. Swipe and arrow keys still change photo.
- Watermark, when on: gallery watermark text, low-contrast, repeated across the photo, `pointer-events: none`, still readable as a deterrent. Default text is the gallery name.

Mobile 390:

- Same omissions. Grid uses the current small-screen column count.
- Lightbox swipe works. Close stays reachable. No download control in the thumb zone.

Empty: “No photos in this gallery yet.”
Missing preview photos stay hidden. No broken-image tile on share.

### 2. Delivery gallery `/d/[token]/g`

Same look-only gallery as viewer. Watermark stays off. No reviewer tools.

### 3. Reviewer password `/r/[token]`

This is a gate, not a gallery. No photos, no thumbs, no image requests.

Desktop and mobile:

- Centered column, max width 24rem, current page background.
- Gallery name as `h1` when the token resolves. If the name cannot be shown before unlock, use “Reviewer gallery”.
- One line: “Enter the reviewer password from your photographer.”
- Label “Password”, password input, primary button “Continue”.
- Wrong password: stay, inline error “That password is wrong.” Input keeps focus.
- 429: “Too many attempts. Try again later.” Button disabled while limited.
- Mobile: input `text-base`, button full width, 44px tall. No horizontal overflow.

### 4. Reviewer look-only `/r/[token]/g` (Feature 4 only)

After password, before Feature 1: same look-only gallery as viewer, watermark allowed. No identity form yet.

### 5. Photographer proof gallery `/gallery/[slug]`

Keep current photographer toolbar: upload, download, select, filters, sort, color tags, stars.

Add a Share control in the toolbar, after Upload.

Desktop: Share opens a popover, 320px.
Mobile: Share opens a full-width sheet.

Share panel contents, top to bottom:

1. Viewer link. Read-only field. Copy. Regenerate.
2. Reviewer link. Same. Disabled copy until a password exists, with helper “Set a reviewer password first.”
3. Reviewer password. Set or change. Length 6–128. Never show the current password.
4. Pick limit. Empty means no maximum. Stored now, used in Feature 1.
5. Watermark toggle and text. Empty text falls back to gallery name.
6. Create delivery gallery. Confirm: “Create a delivery gallery? Proof links stay as they are.”

Copy success: toast “Link copied.” Clipboard fail: the URL stays selectable.

Regenerate confirm: “The old link will stop working.”

Missing preview on a photographer card: small badge “No preview”. Share links hide that photo.

### 6. Delivery gallery, photographer

Toolbar: upload, download, Share with delivery link copy and regenerate. No reviewer password, no watermark, no pick limit, no Create delivery.

### 7. Admin list

Keep current cards. Each proof card shows Proof. Each delivery card shows Delivery. Share actions can live on the gallery page; the card may show a Proof or Delivery label only.

### 8. Denied and missing

Guessed slug, dead token, wrong role path: current not-found page. No gallery name leak.

### 9. Home copy

Layout stays. Proposed copy, pending photographer approval:

- Title: `PudduPics · Private proof galleries`
- Description: `Share a proof gallery with a viewer link or a reviewer link. Delivery is a separate look-only gallery.`
- Hero `h1`: `Every frame, ready to look through.`
- Hero body: `Your photographer sends a private link. Open the gallery on your phone or laptop and look through the shoot.`
- FeatureShare `h2`: `One link. No app, no account.`
- FeatureShare body: `A viewer link opens the photos. A reviewer link asks for the password your photographer sent.`
- FeatureRate `h2`: `Reviewers mark the frames.`
- FeatureRate body: `A reviewer can rate and choose. A viewer link only shows the photos.`
- FeatureDownload: replace the download demo promise with delivery as a later look-only gallery. Photographer download stays a signed-in tool.

## States

- Password empty submit: native required, no request.
- Watermark on/off updates on next gallery load.
- Regenerated link: old URL not-found.
- Photographer signed in on `/gallery/[slug]`: full tools.

## Test look

Desktop and mobile:

- Viewer: photos, no password, no download, no stars.
- Reviewer: password, then look-only photos.
- Delivery: look-only, no watermark.
- Password form usable at 390px.
- Share sheet on mobile, popover on desktop.

## Direction contract

THESIS: The photo grid stays the page. Role decides which tools exist. The design refuses a public gallery with every control visible.

OWN-WORLD: Current zinc gallery, black lightbox, existing buttons and inputs. Share tools hide. Gates are a single centered form.

STORY: A viewer looks. A reviewer proves the password. The photographer copies the right link.

FIRST VIEWPORT: Viewer and delivery open on the gallery name and photo grid. Reviewer opens on the password form. Photographer opens on the current gallery with Share in the toolbar.

FORM: Inherit incumbent gallery. Local extension. seed: none (unavailable)

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.
