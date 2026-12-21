# PudduPics

PudduPics is a photographer’s gallery system: PudduPics Desk prepares and uploads a shoot, and the web app shares the gallery through role-specific links.

## Language

**Photographer**:
The person who owns the galleries, uploads the shoot, creates share links, and edits chosen photos.
_Avoid_: Admin, user

**Easy mode**:
A gallery mode for casual sharing. The photographer chooses it when creating the gallery. One Easy link opens the gallery. Anyone with that link can look and download. A username is enough to vote, pick, comment, and tag.
_Avoid_: Public mode, simple mode, guest mode

**Pro mode**:
A gallery mode for serious proofing. The photographer chooses it when creating the gallery. A viewer link looks only. A reviewer link needs the reviewer password, then name and email. Proof and delivery downloads stay off for share links.
_Avoid_: Wedding mode, private mode

**Easy link**:
The share link for one Easy gallery. The link alone lets a person look and download. Username is required before rating, picking, commenting, or setting a color tag.
_Avoid_: Public link, guest link

**Viewer**:
A person who opens a Pro viewer link. A viewer can see photos and nothing else.
_Avoid_: Guest, visitor, client

**Reviewer**:
A person who chooses photos in a proof gallery. In Easy mode, a reviewer identifies with a unique username. In Pro mode, a reviewer opens a reviewer link, unlocks it with the reviewer password, and identifies with a name and email. A reviewer can rate photos, build a selection, and comment.
_Avoid_: Client, voter, collaborator

**Viewer link**:
A Pro share link that grants viewer access to one proof gallery. The link alone is enough.
_Avoid_: Public link, guest link

**Reviewer link**:
A Pro share link that grants reviewer access to one proof gallery after the reviewer password is entered.
_Avoid_: Client link, proofing link

**Delivery link**:
A share link that opens one delivery gallery. In Pro mode, anyone with the link can look, and nobody can rate, pick, comment, or download. In Easy mode, anyone with the link can look and download. Delivery never allows rate, pick, comment, or color tag.
_Avoid_: Final link, public gallery link

**Reviewer password**:
The secret required to use a Pro reviewer link. Easy links, viewer links, and delivery links do not use this password.
_Avoid_: Gallery password, PIN, login

**Username**:
The Easy-mode name a reviewer types to join a gallery. It is unique in that gallery. The same username on another device continues that reviewer’s work.
_Avoid_: Handle, nickname, login

**Reviewer color**:
The color assigned to one reviewer in a gallery, used to show that person’s picks and presence.
_Avoid_: Color tag, label

**Gallery**:
A named set of photos from one shoot. A gallery is Easy or Pro from creation, and stays in that mode.
_Avoid_: Album, collection

**Rating**:
A reviewer’s personal 1–5 star vote on a photo. Ratings may be averaged. A rating is not a selection.
_Avoid_: Score, vote, favorite

**Color tag**:
A mark on a photo. In Pro mode, only the photographer sets color tags. In Easy mode, anyone who has entered a username on the Easy link can set the photo’s shared color tag.
_Avoid_: Label, flag

**Selection**:
One reviewer’s current list of photos chosen in a proof gallery. Each reviewer has their own selection. The list stays editable.
_Avoid_: Official selection, favorites, shortlist, submitted list

**Pick**:
One photo on a reviewer’s selection. A pick is binary: the photo is on that list, or it is not.
_Avoid_: Favorite, like, keeper, star

**Intersection**:
The photos that appear on every selection the photographer is comparing.
_Avoid_: Overlap, common favorites, consensus

**Final edit set**:
The photos the photographer chooses to edit, after reviewing selections and intersections.
_Avoid_: Official selection, keepers, shortlist

**Comment**:
Text a reviewer or the photographer leaves on a photo. A comment can stand alone or reply to another comment on the same photo.
_Avoid_: Note, caption, feedback

**Reply**:
A comment written in response to another comment.
_Avoid_: Answer, thread message

**Edited comment**:
A comment whose author changed the text after posting. It stays visible as edited.
_Avoid_: Updated, revised

**Proof gallery**:
A gallery in the choosing stage. In Pro mode, share downloads are off. In Easy mode, anyone with the Easy link can download. A watermark is optional and photographer-controlled.
_Avoid_: Preview, draft, unpublished

**Delivery gallery**:
A separate gallery that holds the edited photos. In Pro mode, people who open it can only look. In Easy mode, people who open it can look and download.
_Avoid_: Final, published, public gallery

**Pick limit**:
An optional maximum number of picks the photographer sets for each Pro reviewer. Empty means no maximum. Easy mode has no pick limit.
_Avoid_: Quota, required count

**Presence**:
The reviewers currently on the proof gallery page, shown as avatars.
_Avoid_: Online users, active sessions
