# Remote client photo selection and proofing tools

Research date: 21 December 2026.

Scope: tools professional photographers use when a client cannot sit with the photographer and choose photos on a laptop on site. The documented workflow is: photographer uploads proofs, client gets a link, client marks favorites/selects/rejects/comments, photographer receives the selection and maps it back into Lightroom or Capture One without the client typing filenames by hand.

Method: official product pages, help centers, and vendor docs are primary sources. Reddit and other photographer communities are secondary and labeled as such. Features that could not be verified on a primary source are marked unverified. Generic file-share tools (Google Drive, Dropbox, WeTransfer, SwissTransfer, email attachments) are excluded from the recommended list.

This is not a measured market-share study. “Dominant” below means tools whose official docs show a mature remote-proofing workflow, plus secondary community mentions.

---

## Anti-pattern to avoid

Sending proofs through Google Drive, Dropbox, WeTransfer, SwissTransfer, or email attachments leaves the client looking at files and then writing filenames by hand. Dedicated proofing galleries keep the original filenames on the photographer’s side and return a list, CSV, or catalog sync instead.

Pelli’s gallery page states the intended outcome as “A clear selection, instead of a list of numbers by email.” Source: https://pelli.io/online-gallery

---

## Standard remote proofing workflow

1. Cull and export web-size proofs while keeping the original filenames. Filename matching is how most tools map picks back. Pixieset, ShootProof, and CloudSpot all document filename search after copy/paste. Sources: https://help.pixieset.com/hc/en-us/articles/115003505192-Viewing-client-favorites-in-Lightroom ; https://help.shootproof.com/hc/en-us/articles/115009451587-Can-I-view-client-Favorites-in-Lightroom ; https://help.cloudspot.io/en/articles/114574-how-to-copy-image-filenames-from-a-favorites-list
2. Upload proofs to a private client gallery (web upload or Lightroom publish plugin).
3. Send a private link, usually with a password. picdrop recommends a password even when the gallery URL is unguessable. Source: https://www.picdrop.com/web/faq/who-can-view-and-access-a-gallery
4. Client opens the link, marks picks (hearts, flags, color labels, stars, or sets), optionally comments or scribbles, and submits.
5. Photographer is notified, reviews the list, and maps filenames back into the catalog.
6. Photographer retouches the selected files and delivers finals through the same gallery or another delivery channel.

Two return paths exist:

- **Filename / CSV paste-filter.** Photographer copies filenames and pastes them into Lightroom Library Filter → Text → Filename Contains, or Capture One search / Select by Filename List. The catalog is not updated until the photographer pastes and then flags or collects the filtered files.
- **Lightroom Classic plugin sync.** Photographer runs a plugin command (or, on clientgallery.io, the plugin polls while Lightroom is open). Picks land as collections, flags, stars, color labels, and/or comments. This still requires the photographer to publish from Lightroom Classic; cloud Lightroom does not load these plugins.

Capture One is documented as a filename-list or search path on Pixieset, picdrop, and clientgallery.io. No official Capture One plugin that auto-writes picks into a Capture One catalog was verified for the tools in this report.

---

## Loop classification (from official docs)

### Closes the loop into Lightroom Classic (plugin import/sync of client picks)

| Tool | How picks return | Photographer action | Notes |
| --- | --- | --- | --- |
| Pic-Time | Sync Gallery pulls Selections, Collections, and Favorites into a Lightroom Selections folder | Click Sync Gallery | Professional and Advanced plans. Comments from Selection Requests sync to the Comments panel in Pic-Time 2.0. Source: https://help.pic-time.com/en/articles/7834728-how-do-i-sync-lightroom-selections-collections-and-favorites |
| Pass Gallery | “CLIENT SELECTIONS SYNC … click Sync Now directly from Lightroom” | Click Sync Now | Exact catalog mapping (flags/stars/collections) is not detailed on the plugin page. Source: https://passgallery.com/blogs/setting-up-the-lightroom-plugin |
| clientgallery.io | Flags, stars, color labels, picks collection, comments | Auto-sync about every 2 minutes while Lightroom is open, plus a manual sync command | Lightroom Classic only. Source: https://clientgallery.io/lightroom |
| photoproof.io | Collection, color label, and/or Pick flag | Library → Plug-in Extras → Get client picks from photoproof.io | Lightroom Classic only. Plugin 1.0.5. Source: https://photoproof.io/lightroom |
| Pelli | 3 stars for a like, 5 for a favourite; comments in Comments panel; import as collections | Plugin import | Plugin is labeled Beta. Paste fallback also documented. Source: https://pelli.io/lightroom-plugin-client-gallery |
| dosya.dev | Metadata field, per-client collection, Pick flag or color label, Comments panel | Plug-in Extras → Sync client selections | Lightroom Classic 10 or newer. Source: https://dosya.dev/integration/lightroom/ |
| Zenfolio (Advanced) | Image List Import Plug-in generates a Lightroom collection from a Favorites list | Export image list, then run the import plugin | Separate from Zenfolio’s publish/upload plugin. Unique filenames recommended. Source: https://support.zenfolio.com/hc/en-us/articles/7432673749779-All-About-Favorites-Lists |

### Still requires copying filenames or a CSV, then a paste/filter step

| Tool | Documented return path |
| --- | --- |
| Pixieset | Copy filenames; Lightroom Any Searchable Field Contains; Capture One Select by Filename List. Source: https://help.pixieset.com/hc/en-us/articles/115003505192-Viewing-client-favorites-in-Lightroom ; https://help.pixieset.com/hc/en-us/articles/11068982092429-Viewing-client-favorites-in-Capture-One |
| ShootProof | Copy filenames from Gallery Visitors; Lightroom Filename Contains. Spaces in filenames may break search. Source: https://help.shootproof.com/hc/en-us/articles/115009451587-Can-I-view-client-Favorites-in-Lightroom |
| CloudSpot | Copy Filenames; Lightroom Filename Contains. Source: https://help.cloudspot.io/en/articles/114574-how-to-copy-image-filenames-from-a-favorites-list |
| picdrop | Export set filter text; Lightroom Filename Contains; Capture One search or Select by File name list. Source: https://www.picdrop.com/web/faq/how-do-i-filter-out-my-customers-image-selections-in-lightroom-capture-one-finder-and-explorer |
| PhotoShelter | Copy the filenames; paste into Lightroom. Source: https://support.photoshelter.com/hc/en-us/articles/204396664-Client-Proofing-Tool |
| Pixpa | Favorites: copy filenames / export CSV for Lightroom search. Ratings: Lightroom Filenames on the client ratings page. Sources: https://help.pixpa.com/kb/album-favorites-activity/ ; https://help.pixpa.com/kb/image-ratings/ |
| SmugMug | View Favorites gallery in the photographer account. A Lightroom pick-return path was not verified on fetched official pages. |
| Pic-Time without plugin | CSV list of filenames; Copy for Lightroom paste into Filename Contains. Source: https://help.pic-time.com/en/articles/7834820-how-do-i-modify-a-csv-list-and-use-it-in-lightroom |
| Pass Gallery without plugin | CSV List of filenames for Lightroom. Source: https://passgallery.com/blogs/how-do-i-request-a-client-selection |
| Pelli without plugin | Smart copy / paste into Lightroom search. Source: https://pelli.io/lightroom-plugin-client-gallery |
| photoproof.io without plugin | Copy photo codes and paste into Lightroom Filename Contains. Source: https://photoproof.io/guides/how-to-let-clients-choose-photos |
| clientgallery.io for Capture One / Phocus | One-tap filename list export; Export picks (.txt). Source: https://clientgallery.io/lightroom |

On Pixieset, ShootProof, CloudSpot, SmugMug, Zenfolio, and PhotoShelter, the Lightroom plugin documented on official pages is primarily upload/publish. Zenfolio’s favorites import plugin is a separate tool. Pic-Time’s plugin does both publish and pick sync.

---

## Dominant tools

Primary docs show mature remote proofing on Pixieset, Pic-Time, ShootProof, CloudSpot, Pass Gallery, and picdrop. Wedding/portrait gallery suites cluster around Pixieset, Pic-Time, ShootProof, CloudSpot, and Pass. Commercial, PR, and multi-stakeholder proofing is the use case picdrop and PhotoShelter document for themselves.

Secondary community evidence (not a census):

- r/WeddingPhotography thread “Fav Platform For Client Gallieries”: commenters named Pixieset, Pic-Time (multiple times), Pass Gallery, SmugMug, Sprout, and LightFolio. Source: https://www.reddit.com/r/WeddingPhotography/comments/1gg53uh/fav_platform_for_client_gallieries/
- r/photography thread “Proofing sites?”: the OP was on Pixieset; one commenter had moved from Pixieset to CloudSpot; another suggested Photodeck. Source: https://www.reddit.com/r/photography/comments/1kpydzt/proofing_sites/
- r/photography thread “Something similar to picdrop?”: the OP already uses picdrop for gallery presentation, voting, commenting, filtering, and client download; commenters named CaptureBook, Pikd, Pixieset, Piwigo, and picu. Source: https://www.reddit.com/r/photography/comments/1mi6i1i/something_similar_to_picdrop/

Italian forum discussions could not be retrieved: nikonclub.it forum search returned 403; juzaforum.com did not resolve during collection. Official Italian product pages exist for picdrop and Pelli.

---

## Per-tool findings

### Pixieset

**Typical use case:** wedding/portrait client galleries with proofing, delivery, and print sales. Product page: https://pixieset.com/client-gallery/ . Proofing guide: https://pixieset.com/resources/guides/client-galleries-photo-proofing/

**How the client selects:** heart icon; multiple Favorite Lists; notes on favorited photos if the photographer enables notes; client can send the list and confirm they are finished. Sources: https://help.pixieset.com/hc/en-us/articles/115003733131-Using-favorite-lists-for-client-proofing ; https://help.pixieset.com/hc/en-us/articles/115003733191-Allowing-clients-to-add-notes-on-favorite-photos . Product page also lists “Pick favorites” and “Comment on selections.” Source: https://pixieset.com/client-gallery/

**Required pick count:** Preset Favorite List with Max Selection. Source: https://help.pixieset.com/hc/en-us/articles/115003009872-How-do-I-limit-the-number-of-photos-my-client-can-select-for-a-Favorite-List

**Client account:** lists are saved under the client’s email. If logged out, the client re-enters that email. This is email identity, not a photographer-style Pixieset account. Source: https://help.pixieset.com/hc/en-us/articles/115003733171-How-does-my-client-access-their-Favorite-Lists

**How the photographer gets the selection:** Activities / Favorite Activity; download; export or copy filenames; CSV export. Sources: https://help.pixieset.com/hc/en-us/articles/115003733131-Using-favorite-lists-for-client-proofing ; https://help.pixieset.com/hc/en-us/articles/115003797011-Pixieset-and-Proofing

**Catalog sync:** paste/filter. Lightroom: copy filenames, paste into Library Find, Any Searchable Field Contains. Capture One: copy filenames with commas off; Select > Select by > Filename List, delimiter Space. Sources: https://help.pixieset.com/hc/en-us/articles/115003505192-Viewing-client-favorites-in-Lightroom ; https://help.pixieset.com/hc/en-us/articles/11068982092429-Viewing-client-favorites-in-Capture-One

**Lightroom plugin:** upload and sync photos from Lightroom to Pixieset. Product page: https://pixieset.com/client-gallery/ . Help: https://help.pixieset.com/hc/en-us/articles/115003504512-How-do-I-upload-from-Lightroom ; https://help.pixieset.com/hc/en-us/articles/115003009832-How-do-I-install-the-Lightroom-Plugin . Official Lightroom favorites article documents filename copy, not plugin auto-sync of picks.

**Official URLs:** https://pixieset.com/client-gallery/ ; https://help.pixieset.com/

---

### Pic-Time

**Typical use case:** wedding/portrait client galleries, print sales, album design, retouching selections. Selection Request is documented for album design, prints, proofing, and retouching. Sources: https://www.pic-time.com/features/client-galleries ; https://help.pic-time.com/en/articles/7831183-how-do-i-request-a-client-selection ; https://help.pic-time.com/en/articles/16191349-how-do-i-request-a-client-selection-in-pic-time-2-0

**How the client selects:** Flag icon on photos; review flagged photos; Send to Photographer. Client cannot send more than the requested Amount. Sources: https://help.pic-time.com/en/articles/7831155-how-does-a-client-select-photos-via-the-selection-request-tool-desktop ; https://help.pic-time.com/en/articles/16634020-how-does-my-client-select-photos-via-the-selection-request-tool-in-pic-time-2-0 . Clients can also create collections and favorites. Source: https://help.pic-time.com/en/articles/11771979-how-can-my-clients-create-collections-and-favorites-in-pic-time-2-0

**Required pick count:** Amount is the maximum; client may submit fewer. Source: https://help.pic-time.com/en/articles/7831183-how-do-i-request-a-client-selection

**Client account:** Main Clients always require an account and password. Selection Requests are only for Main Clients. Guests can order without an account. Sources: https://help.pic-time.com/en/articles/7923134-user-login-access-password-creation-and-management ; https://help.pic-time.com/en/articles/7905042-what-are-the-differences-between-types-of-clients

**How the photographer gets the selection:** email when the client submits; Workflow > User’s Favorites; download CSV. Source: https://help.pic-time.com/en/articles/7908443-where-do-i-see-my-client-s-favorited-photos . Selection Request CSV List of filenames. Source: https://help.pic-time.com/en/articles/7831183-how-do-i-request-a-client-selection

**Catalog sync:** Lightroom plugin Sync Gallery pulls Selections, Collections, and Favorites into the Lightroom Selections folder. Photographer must click Sync Gallery. Professional and Advanced plans only. Comments from Pic-Time 2.0 Selection Requests sync to Lightroom’s Comments panel; pinned comments are labeled `Pinned:`. Source: https://help.pic-time.com/en/articles/7834728-how-do-i-sync-lightroom-selections-collections-and-favorites . CSV fallback: https://help.pic-time.com/en/articles/7834820-how-do-i-modify-a-csv-list-and-use-it-in-lightroom . Plugin manual: https://help.pic-time.com/en/articles/7910206-lightroom-plug-in-manual . Retouch workflow: https://help.pic-time.com/en/articles/8313133-lightroom-plug-in-retouching-workflow

**Capture One plugin pick-sync:** not verified on fetched Pic-Time pages.

**Official URLs:** https://www.pic-time.com/features/client-galleries ; https://help.pic-time.com/

---

### ShootProof

**Typical use case:** wedding/portrait client galleries and print sales. Help center: https://help.shootproof.com/hc/en-us

**How the client selects:** Favorites in the gallery. Linked Contact can also label and hide files; labels are photographer-defined. Sources: https://help.shootproof.com/hc/en-us/articles/115009451587-Can-I-view-client-Favorites-in-Lightroom ; https://help.shootproof.com/hc/en-us/articles/115010151928-How-does-a-Linked-Contact-label-and-hide-files-in-a-gallery . Gallery visitor activity tracks favorites, labeling, and hiding. Source: https://help.shootproof.com/hc/en-us/articles/360051209934-How-do-I-view-and-track-gallery-visitor-activity

**Required pick count:** not verified on fetched ShootProof pages.

**Client account:** Favorites Notification and labeling/hiding are documented for a Linked Contact. The Linked Contact enters the contact email and, for labels/hide, an Access Code. Email Required should be on. Sources: https://help.shootproof.com/hc/en-us/articles/1500009323842-How-to-use-Favorites-Notification ; https://help.shootproof.com/hc/en-us/articles/115010151928-How-does-a-Linked-Contact-label-and-hide-files-in-a-gallery . Whether an ordinary gallery visitor can favorite without being a Linked Contact is suggested by the Lightroom favorites article (“clients have chosen as Favorites”) but the exact visitor-vs-contact rule was not fully spelled out on that page.

**How the photographer gets the selection:** Linked Contact can Send Favorites; photographer gets email and dashboard notification. Lightroom workflow: Galleries > All Galleries > Quick Actions > Gallery Visitors; copy filenames from the Filenames box. Sources: https://help.shootproof.com/hc/en-us/articles/1500009323842-How-to-use-Favorites-Notification ; https://help.shootproof.com/hc/en-us/articles/115009451587-Can-I-view-client-Favorites-in-Lightroom . Labeled files: copy filenames of labeled files. Source: https://help.shootproof.com/hc/en-us/articles/115010151928-How-does-a-Linked-Contact-label-and-hide-files-in-a-gallery

**Catalog sync:** paste/filter. Lightroom Library Filter → Text → Filename Contains. Spaces in filenames may prevent a successful search. Source: https://help.shootproof.com/hc/en-us/articles/115009451587-Can-I-view-client-Favorites-in-Lightroom

**Lightroom plugin:** official plugin section documents upload/publish. Source: https://help.shootproof.com/hc/en-us/sections/360009588214-ShootProof-Lightroom-Plugin . The official Lightroom favorites article is filename copy, not plugin auto-sync.

**Capture One:** not documented on the Lightroom favorites article.

**Official URLs:** https://help.shootproof.com/hc/en-us ; https://www.shootproof.com/ (homepage returned 403 to automated fetch during this research)

---

### picdrop

**Typical use case:** photographers, PR teams, image editing, marketing, events, producers and retailers. Proofing page: https://www.picdrop.com/web/how-it-works/photo-proofing . Company imprint on FAQ pages: PicDrop GmbH, Berlin. Italian site: https://www.picdrop.com/web/it . Italian homepage text: clients and collaborators mark preferences with color labels Sì, No, Forse, or Definitiva.

**How the client selects:** color-coded flags, likes, comments, scribbles. Collaboration Mode; Start new set; save the set with name and email; optional message. Color flags are recommended when one person marks favorites; sets when several people each save a selection. Sources: https://www.picdrop.com/web/how-it-works/photo-proofing ; https://www.picdrop.com/web/faq/how-to-use-the-selection-tool-in-picdrop ; https://www.picdrop.com/web/faq/color-markings-or-image-selection-what-is-what-better ; https://www.picdrop.com/web/faq/how-can-i-activate-scribbles-to-leave-comments-in-an-image

**Required pick count:** not documented on fetched picdrop pages.

**Client account:** collaboration page states clients do not need an account or password; a secure link is enough; photographer can add a gallery password and watermarks. Source: https://www.picdrop.com/web/how-it-works/how-collaboration-mode-helps-you-save-time-working-with-your-photo-clients . Anyone with the gallery URL can access it; password is recommended. Source: https://www.picdrop.com/web/faq/who-can-view-and-access-a-gallery . Saving a set asks for name and email. Source: https://www.picdrop.com/web/faq/how-to-use-the-selection-tool-in-picdrop

**How the photographer gets the selection:** photographer is notified of new comments; sets and color flags can be filtered in the gallery; Export set / Export selection produces filter text. Sources: https://www.picdrop.com/web/how-it-works/how-collaboration-mode-helps-you-save-time-working-with-your-photo-clients ; https://www.picdrop.com/web/faq/how-do-i-filter-out-my-customers-image-selections-in-lightroom-capture-one-finder-and-explorer ; https://www.picdrop.com/web/faq/how-do-i-filter-color-coded-images-in-lightroom-capture-one-finder-and-explorer

**Catalog sync:** paste/filter. Lightroom Filename Contains; then photographer can save a collection or mark stars/colors. Capture One search or Select by File name list. Photo Mechanic, Finder, and Explorer also documented. Sources: https://www.picdrop.com/web/faq/how-do-i-filter-out-my-customers-image-selections-in-lightroom-capture-one-finder-and-explorer ; https://www.picdrop.com/web/faq/how-do-i-filter-color-coded-images-in-lightroom-capture-one-finder-and-explorer

**Lightroom plugin:** FAQ says the plugin is automatic for accounts created before June 2022; later accounts must email support. Source: https://www.picdrop.com/web/faq/where-can-i-find-the-lightroom-plugin . Pick-sync through that plugin was not verified; official Lightroom return path is filename filter text.

**Official URLs:** https://www.picdrop.com/web ; https://www.picdrop.com/web/it ; https://www.picdrop.com/web/faq

---

### CloudSpot

**Typical use case:** wedding/portrait client galleries, proofing galleries, print sales. Product: https://cloudspot.io/client-galleries

**How the client selects:** heart / favorites lists; multiple lists; Alert Photographer when finished, with an optional short message. Sources: https://help.cloudspot.io/en/articles/114536-can-clients-create-favorites-lists ; https://help.cloudspot.io/en/articles/1711787-how-do-i-know-when-my-client-has-finished-favoriting-photos ; https://cloudspot.io/client-galleries

**Required pick count:** not verified on fetched CloudSpot pages.

**Client account:** if Email Capture is off, the client is prompted for name and email when favoriting, then can revisit favorites. Source: https://help.cloudspot.io/en/articles/114536-can-clients-create-favorites-lists . This is email identity, not a CloudSpot photographer account.

**How the photographer gets the selection:** Analytics > Favorites; Copy Filenames; download the favorite list. Sources: https://help.cloudspot.io/en/articles/114574-how-to-copy-image-filenames-from-a-favorites-list ; https://help.cloudspot.io/en/articles/114534-where-can-i-view-my-client-favorites ; https://help.cloudspot.io/en/articles/114538-how-to-download-a-client-s-favorite-list

**Catalog sync:** paste/filter. Lightroom Filename Contains. Filenames must match; spaces are problematic. Source: https://help.cloudspot.io/en/articles/114574-how-to-copy-image-filenames-from-a-favorites-list . Proofing-gallery article also says to search image filenames in Lightroom. Source: https://help.cloudspot.io/en/articles/9401702-how-to-create-a-proofing-gallery

**Lightroom plugin:** “one-way sync” from Lightroom to CloudSpot. Source: https://help.cloudspot.io/en/articles/114552-how-does-the-lightroom-plugin-work . Resync article: https://help.cloudspot.io/en/articles/7239658-how-to-resync-lightroom-and-cloudspot

**Capture One:** not documented on the CloudSpot filename-copy article.

**Official URLs:** https://cloudspot.io/client-galleries ; https://help.cloudspot.io/

---

### Pass Gallery

**Typical use case:** wedding/portrait galleries with print sales. Product and homepage emphasize print sales. Sources: https://passgallery.com/ ; https://passgallery.com/product

**How the client selects:** Flag Photos; checkmark the selection; review the flag tray; Send to Photographer. Client cannot send more than the requested amount. Source: https://passgallery.com/blogs/how-does-a-client-select-photos-via-client-selection-tool-desktop

**Required pick count:** Amount is the maximum; client may submit fewer. Source: https://passgallery.com/blogs/how-do-i-request-a-client-selection

**Client account:** Pass help uses “Main Client” language similar to Pic-Time, including an article titled “How do I add more than one Main Client?” Source: https://passgallery.com/articles . Whether a Main Client must create a passworded account was not verified on the Pass pages fetched for this report.

**How the photographer gets the selection:** email when the client submits; Workflow tab; CSV List of filenames. Source: https://passgallery.com/blogs/how-do-i-request-a-client-selection

**Catalog sync:** plugin page says that when the client completes selection, the photographer clicks Sync Now in Lightroom. Source: https://passgallery.com/blogs/setting-up-the-lightroom-plugin . The page does not specify whether Sync Now writes flags, stars, collections, or comments. CSV remains a documented fallback.

**Lightroom plugin file:** PassPlusLrPublisher.lrplugin. Source: https://passgallery.com/blogs/setting-up-the-lightroom-plugin

**Capture One:** not verified on fetched Pass pages.

**Official URLs:** https://passgallery.com/ ; https://passgallery.com/support ; https://passgallery.com/articles

---

### SmugMug

**Typical use case:** events, registered guests, favorites galleries, sales. Events/Favorites is Pro plan only. Source: https://www.smugmughelp.com/hc/en-us/articles/18212407552020-Create-and-share-Events-and-Favorites . Private client area: https://www.smugmughelp.com/hc/en-us/articles/18212368248596-Use-private-sharing-to-create-a-client-area

**How the client selects:** heart under each photo; favorites copied into a personal favorites gallery; View My Favorites. Maximum 1,000 favorites. Source: https://www.smugmughelp.com/hc/en-us/articles/18212423564948-Choose-favorite-photos-from-an-event ; https://www.smugmughelp.com/hc/en-us/articles/18212407552020-Create-and-share-Events-and-Favorites . Per-photo comments were not documented on the client favorites article; questions go through Contact My Pro.

**Required pick count:** 1,000 maximum on Events favorites. A photographer-set required count was not verified.

**Client account:** Participants are added by the photographer with name and email and receive a unique personal link. Registered Guests sign up and receive a special Event link. Registration can be required for everyone, only for Favorites, or turned off in favor of named Participants. Source: https://www.smugmughelp.com/hc/en-us/articles/18212407552020-Create-and-share-Events-and-Favorites . Private client area requires the guest to log in with the SmugMug guest account created when accepting the private-sharing invitation. Source: https://www.smugmughelp.com/hc/en-us/articles/18212368248596-Use-private-sharing-to-create-a-client-area

**How the photographer gets the selection:** Selling Tools > Events > View Favorites next to the participant’s name, or the favorites gallery in Organizer. Source: https://www.smugmughelp.com/hc/en-us/articles/18212407552020-Create-and-share-Events-and-Favorites

**Catalog sync:** a Lightroom filename-copy or pick-sync workflow was not verified on fetched SmugMug help pages. Official Lightroom help search results describe a Lightroom Publish Service / plugin for uploading. Source: https://www.smugmughelp.com/hc/en-us/search?query=lightroom

**Official URLs:** https://www.smugmug.com/ ; https://www.smugmughelp.com/hc/en-us

---

### Zenfolio

**Typical use case:** proofing and sales on the photographer’s Zenfolio site. Favorites examples include retouch lists, purchase lists, wedding-guest display lists, and dislike lists. Source: https://support.zenfolio.com/hc/en-us/articles/7432673749779-All-About-Favorites-Lists

**How the client selects:** heart icon; Favorites Lists; share the list with the photographer. Photo comments and guestbook can be enabled. Sources: https://support.zenfolio.com/hc/en-us/articles/7432673749779-All-About-Favorites-Lists ; https://support.zenfolio.com/hc/en-us/articles/7432693833107-Creating-Editing-and-Sharing-a-set-of-Favorites-For-Visitors ; https://support.zenfolio.com/hc/en-us/articles/7432717184403-Enabling-Guestbook-and-Photo-Comments

**Required pick count:** not verified on fetched Zenfolio pages.

**Client account:** visitor must log in or create an account under the photographer’s site before creating a Favorites list. Source: https://support.zenfolio.com/hc/en-us/articles/7432673749779-All-About-Favorites-Lists

**How the photographer gets the selection:** shared Favorites lists in the dashboard; Export creates a text list of images (not displayed for all plans). Source: https://support.zenfolio.com/hc/en-us/articles/7432673749779-All-About-Favorites-Lists

**Catalog sync:** Advanced plan Image List Import Plug-in for Lightroom generates a Lightroom collection from a Favorites list. Unique image names recommended. Source: https://support.zenfolio.com/hc/en-us/articles/7432673749779-All-About-Favorites-Lists . The Lightroom Classic publish plugin is a separate upload tool. Source: https://support.zenfolio.com/hc/en-us/articles/7432716437139-How-to-use-Zenfolio-s-Lightroom-Classic-Plugin

**Plan limits:** Favorites exclusive to Pro and Advanced. Source: https://support.zenfolio.com/hc/en-us/articles/7432673749779-All-About-Favorites-Lists

**Official URLs:** https://www.zenfolio.com/ ; https://support.zenfolio.com/hc/en-us

---

### PhotoShelter

**Typical use case:** commercial / agency delivery and proofing. Product page lists “Efficient Delivery & Proofing” and a Client proofing tool. Source: https://go.photoshelter.com/photographers/ . Proofing tool is Standard and Pro only. Source: https://support.photoshelter.com/hc/en-us/articles/204396664-Client-Proofing-Tool

**How the client selects:** hover a thumbnail and click + to favorite; Review Favorites; Send. Client can filter by orientation, keywords, star rating, and photographer-created custom sets. Source: https://support.photoshelter.com/hc/en-us/articles/204396664-Client-Proofing-Tool

**Required pick count:** client may select as many images as they like. Source: https://support.photoshelter.com/hc/en-us/articles/204396664-Client-Proofing-Tool

**Client account:** favorites can be saved and sent only if the client logs into a PhotoShelter account, unless access was already tied to their email. A free account requires name, email, and password. Custom sets also require login unless access was tied to email. Source: https://support.photoshelter.com/hc/en-us/articles/204396664-Client-Proofing-Tool

**How the photographer gets the selection:** email notification; View Favorites; per-client lists; Actions: add selection to a new gallery, or Copy the filenames. Source: https://support.photoshelter.com/hc/en-us/articles/204396664-Client-Proofing-Tool

**Catalog sync:** copy filenames, paste into Lightroom, then publish finals back through PhotoShelter’s Lightroom publish service. Source: https://support.photoshelter.com/hc/en-us/articles/204396664-Client-Proofing-Tool . Plugin article: https://support.photoshelter.com/hc/en-us/articles/203373590-PhotoShelter-s-Adobe-Lightroom-Plug-in

**Official URLs:** https://www.photoshelter.com/ ; https://support.photoshelter.com/hc/en-us ; https://support.photoshelter.com/hc/en-us/articles/204396664-Client-Proofing-Tool

---

### Pixpa

**Typical use case:** portfolio website plus client galleries. Homepage: “Clients view, favorite and download”; “Private galleries with proofing and comments.” Source: https://www.pixpa.com/

**How the client selects:** favorite icon (heart, plus, or star); default and shared favorite lists; comments on images; optional Image Ratings as 1–5 stars or custom status labels. Sources: https://help.pixpa.com/kb/manage-client-galleries-favorites-and-comments-options/ ; https://help.pixpa.com/kb/image-ratings/

**Required pick count:** photographer can set Max Selection on a favorite list; 0 means unlimited. Source: https://help.pixpa.com/kb/album-favorites-activity/

**Client account:** clients enter Name and Email to access favorite lists. Source: https://help.pixpa.com/kb/manage-client-galleries-favorites-and-comments-options/ . Image Ratings require the client to be logged in to their account. Source: https://help.pixpa.com/kb/image-ratings/ . The ratings page does not define whether that account is a full Pixpa site account or the gallery email login.

**How the photographer gets the selection:** Favorites & Comments activity; Export filenames as CSV; copy filenames for Lightroom search. Source: https://help.pixpa.com/kb/album-favorites-activity/ . Ratings: Export CSV; Lightroom Filenames on the client ratings details page. Source: https://help.pixpa.com/kb/image-ratings/

**Catalog sync:** paste/filter via copied filenames. A Lightroom plugin that writes picks into the catalog was not verified on fetched Pixpa pages.

**Official URLs:** https://www.pixpa.com/ ; https://help.pixpa.com/article-category/client-galleries/ ; https://help.pixpa.com/kb/how-to-manage-client-galleries-on-pixpa/

---

### Pelli (France; Italian UI; Europe alternative)

**Typical use case:** wedding, family, portrait, event, maternity, boudoir, corporate, studios and agencies. Source: https://pelli.io/online-gallery . Italian site: https://pelli.io/it . Help: https://aide.pelli.io/en . Photos hosted in France; GDPR. Source: https://pelli.io/it

**How the client selects:** likes and favourites, with a limit on how many photos to choose; comments; drawings/circles on the photo. Sources: https://pelli.io/online-gallery ; https://pelli.io/features/super-likes-selection-photos ; https://pelli.io/photo-proofing-comments

**Required pick count:** “A limit on how many photos to choose.” Source: https://pelli.io/online-gallery

**Client account:** FAQ: clients do not need an account. They open the gallery with its link and password if set. To like photos they enter their email. Private galleries use a sign-in link by email. Source: https://pelli.io/online-gallery

**How the photographer gets the selection:** gallery selection; smart copy of likes or favourites. Source: https://pelli.io/lightroom-plugin-client-gallery

**Catalog sync:** Lightroom Classic plugin, labeled Beta. Publish from Lightroom; picks return as 3 stars for a like and 5 for a favourite; comments land in Lightroom’s Comments panel; import as collections. Without the plugin, the selection pastes into Lightroom search, Finder, or File Explorer. Source: https://pelli.io/lightroom-plugin-client-gallery

**Official URLs:** https://pelli.io/ ; https://pelli.io/it ; https://pelli.io/online-gallery ; https://pelli.io/lightroom-plugin-client-gallery ; https://aide.pelli.io/en

---

### clientgallery.io

**Typical use case:** branded client galleries and pick collection. Homepage: upload proofs, share a link, let clients pick favorites. Source: https://clientgallery.io/

**How the client selects:** tap once to star, twice to love; Send my picks. Source: https://clientgallery.io/

**Required pick count:** not verified on fetched clientgallery.io pages.

**Client account:** homepage says clients never see the clientgallery.io brand. Whether the client must create an account was not stated on the homepage or Lightroom page fetched for this report; treat as unverified.

**How the photographer gets the selection:** email when the client finishes; Export picks (.txt). Sources: https://clientgallery.io/ ; https://clientgallery.io/lightroom

**Catalog sync:** Lightroom Classic plugin flags loved photos and gathers picks into a collection. Plugin 4.0.2 documentation: picks and comments sync about every 2 minutes while Lightroom is open; selected = 3 stars plus Pick; loved = 5 stars plus Pick; client color labels become Lightroom color labels; comments appear in the Comments panel. Matching is by filename. Source: https://clientgallery.io/lightroom

**Capture One / Phocus:** one-tap filename list export. Source: https://clientgallery.io/lightroom

**Official URLs:** https://clientgallery.io/ ; https://clientgallery.io/lightroom ; https://clientgallery.io/darkroom

---

### photoproof.io

**Typical use case:** wedding, portrait, product, event, real estate, school. Source: https://photoproof.io/lightroom . Product: https://photoproof.io/ ; gallery: https://photoproof.io/client-gallery ; features: https://photoproof.io/features

**How the client selects:** select, reject, comment, then Confirm, which locks the selection. Source: https://photoproof.io/client-gallery ; https://photoproof.io/guides/how-to-let-clients-choose-photos

**Required pick count:** not verified on fetched photoproof.io pages.

**Client account:** no client account and no app. Source: https://photoproof.io/guides/how-to-let-clients-choose-photos ; https://photoproof.io/client-gallery

**How the photographer gets the selection:** dashboard lists each client’s picks as photo codes; CSV export. Sources: https://photoproof.io/client-gallery ; https://photoproof.io/lightroom

**Catalog sync:** without plugin, paste photo codes into Lightroom Filename Contains. Source: https://photoproof.io/guides/how-to-let-clients-choose-photos . With plugin: Library → Plug-in Extras → Get client picks from photoproof.io; add to a collection, set a color label, and/or Flag as Pick. Plugin 1.0.5, Lightroom Classic only. Source: https://photoproof.io/lightroom

**Official URLs:** https://photoproof.io/ ; https://photoproof.io/client-gallery ; https://photoproof.io/lightroom ; https://photoproof.io/wiki

---

### dosya.dev

**Typical use case:** cloud storage with a photographer solution: RAW archive and client galleries. Source: https://dosya.dev/solutions/photographers/

This is a real proofing-capable product because official photographer and Lightroom pages document favorites and pick return. It is closer to storage than a wedding print-store suite.

**How the client selects:** in galleries published from the Lightroom Classic plugin, the client marks favourites. Folder shares from the web app are galleries without favorites. Source: https://dosya.dev/solutions/photographers/

**Required pick count:** not verified on fetched dosya.dev pages.

**Client account:** client opens the link, enters a name, marks favourites, and sends the selection. No account needed. Source: https://dosya.dev/integration/lightroom/

**How the photographer gets the selection:** Sync client selections from Plug-in Extras. Source: https://dosya.dev/integration/lightroom/

**Catalog sync:** who picked what lands in a searchable metadata field; each client gets a collection; plugin can set Pick flag or a color label; Comments panel lists which clients favourited each photo and the note they sent. Photographer runs the sync. Source: https://dosya.dev/integration/lightroom/ . Requires Lightroom Classic 10 or newer.

**Official URLs:** https://dosya.dev/solutions/photographers/ ; https://dosya.dev/integration/lightroom/ ; https://dosya.dev/resources/comments/ ; https://help.dosya.dev/

---

## Italy / Europe alternatives

Verified official products with European hosting or Italian-language sites:

- **picdrop** (Berlin): Italian site https://www.picdrop.com/web/it ; proofing https://www.picdrop.com/web/how-it-works/photo-proofing
- **Pelli** (Brest, France): Italian site https://pelli.io/it ; galleries https://pelli.io/online-gallery ; Lightroom plugin https://pelli.io/lightroom-plugin-client-gallery

Named in secondary Reddit comments, not fully verified here:

- **CaptureBook** (https://capturebook.de/): a German-language commenter on r/photography recommended it as a picdrop alternative with hosting in Germany. The fetched homepage extract did not yield readable proofing-feature text, so CaptureBook features are unverified in this report. Community source: https://www.reddit.com/r/photography/comments/1mi6i1i/something_similar_to_picdrop/
- **Pikd** (https://pikd.io/): a commenter presented it as a picdrop alternative with scribbles, star ratings, and comments. The official page fetched for this report currently says Pikd has joined Vsble and describes file sharing, branded links, and client galleries. Proofing features claimed in the Reddit comment were not verified on that official page. Community source: https://www.reddit.com/r/photography/comments/1mi6i1i/something_similar_to_picdrop/

Italian photographer-forum usage of these tools was not verified. nikonclub.it forum search returned 403. juzaforum.com could not be fetched.

---

## Community evidence (secondary)

These posts show what some photographers say they use. They are not usage statistics.

| Source | What was observed |
| --- | --- |
| https://www.reddit.com/r/WeddingPhotography/comments/1gg53uh/fav_platform_for_client_gallieries/ | OP switching from ShootProof. Commenters named Pixieset, Pic-Time, Pass Gallery, SmugMug, Sprout, LightFolio. |
| https://www.reddit.com/r/photography/comments/1kpydzt/proofing_sites/ | OP currently uses Pixieset. One commenter moved from Pixieset to CloudSpot. Another suggested Photodeck. |
| https://www.reddit.com/r/photography/comments/1mi6i1i/something_similar_to_picdrop/ | OP already uses picdrop for voting, commenting, filtering, and client download, and wants a cheaper alternative. Commenters named CaptureBook, Pikd, Pixieset, Piwigo, picu. |
| https://www.reddit.com/r/photography/search/?q=picdrop%20OR%20pixieset%20proofing&restrict_sr=1 | Search titles include Pixieset, ShootProof, picdrop alternatives, and proofing sites. Thread bodies other than the two opened above were not fully read. |
| https://www.reddit.com/r/WeddingPhotography/search/?q=client%20gallery%20proofing&restrict_sr=1 | Search used to locate the wedding thread above. |

Photodeck, Sprout Studio, LightFolio, Format, and Fundy were named in community or product search but were not given full primary-source verification in this report.

---

## Unverified or incomplete items

- Market share or “most commonly used” ranking: not measured.
- Italian forum discussions: not retrieved.
- Pass Gallery Main Client account/password requirement: not verified.
- Pass Gallery Sync Now catalog mapping (flags vs collections vs comments): not detailed on the plugin page.
- SmugMug return path into Lightroom or Capture One: not verified.
- ShootProof required pick count: not verified.
- picdrop required pick count: not verified.
- picdrop Lightroom plugin pick-sync: not verified; official return path is filename filter.
- Pixpa Lightroom plugin pick-sync: not verified.
- clientgallery.io client-account requirement: not stated on fetched pages.
- CaptureBook and Pikd proofing features: community-named; official feature verification incomplete.
- Capture One auto-sync plugin for any listed tool: not verified. Documented Capture One paths are filename lists or search.

---

## Official source index

- Pixieset: https://pixieset.com/client-gallery/ ; https://help.pixieset.com/ ; https://help.pixieset.com/hc/en-us/articles/115003733131-Using-favorite-lists-for-client-proofing ; https://help.pixieset.com/hc/en-us/articles/115003505192-Viewing-client-favorites-in-Lightroom ; https://help.pixieset.com/hc/en-us/articles/11068982092429-Viewing-client-favorites-in-Capture-One
- Pic-Time: https://www.pic-time.com/features/client-galleries ; https://help.pic-time.com/ ; https://help.pic-time.com/en/articles/7831183-how-do-i-request-a-client-selection ; https://help.pic-time.com/en/articles/7834728-how-do-i-sync-lightroom-selections-collections-and-favorites
- ShootProof: https://help.shootproof.com/hc/en-us ; https://help.shootproof.com/hc/en-us/articles/115009451587-Can-I-view-client-Favorites-in-Lightroom
- picdrop: https://www.picdrop.com/web ; https://www.picdrop.com/web/it ; https://www.picdrop.com/web/how-it-works/photo-proofing ; https://www.picdrop.com/web/faq/how-do-i-filter-out-my-customers-image-selections-in-lightroom-capture-one-finder-and-explorer
- CloudSpot: https://cloudspot.io/client-galleries ; https://help.cloudspot.io/ ; https://help.cloudspot.io/en/articles/114574-how-to-copy-image-filenames-from-a-favorites-list
- Pass Gallery: https://passgallery.com/ ; https://passgallery.com/blogs/how-do-i-request-a-client-selection ; https://passgallery.com/blogs/setting-up-the-lightroom-plugin
- SmugMug: https://www.smugmughelp.com/hc/en-us/articles/18212407552020-Create-and-share-Events-and-Favorites ; https://www.smugmughelp.com/hc/en-us/articles/18212423564948-Choose-favorite-photos-from-an-event
- Zenfolio: https://support.zenfolio.com/hc/en-us/articles/7432673749779-All-About-Favorites-Lists
- PhotoShelter: https://support.photoshelter.com/hc/en-us/articles/204396664-Client-Proofing-Tool
- Pixpa: https://www.pixpa.com/ ; https://help.pixpa.com/kb/album-favorites-activity/ ; https://help.pixpa.com/kb/image-ratings/
- Pelli: https://pelli.io/ ; https://pelli.io/it ; https://pelli.io/online-gallery ; https://pelli.io/lightroom-plugin-client-gallery
- clientgallery.io: https://clientgallery.io/ ; https://clientgallery.io/lightroom
- photoproof.io: https://photoproof.io/ ; https://photoproof.io/lightroom ; https://photoproof.io/guides/how-to-let-clients-choose-photos
- dosya.dev: https://dosya.dev/solutions/photographers/ ; https://dosya.dev/integration/lightroom/
