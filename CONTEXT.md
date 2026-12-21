# PudduPics

PudduPics is a photographer’s gallery system: PudduPics Desk prepares and uploads a shoot, and the web app shares the gallery through role-specific links.

## Language

**Photographer**:
The person who owns the galleries, uploads the shoot, creates share links, and edits chosen photos.
_Avoid_: Admin, user

**Viewer**:
A person who opens a viewer link. A viewer can see photos and nothing else.
_Avoid_: Guest, visitor, client

**Reviewer**:
A person who opens a reviewer link, unlocks it with the reviewer password, and identifies with a name and email. A reviewer can rate photos, build a selection, and comment. The same email continues that reviewer’s work on another device.
_Avoid_: Client, voter, collaborator

**Viewer link**:
A share link that grants viewer access to one proof gallery. The link alone is enough.
_Avoid_: Public link, guest link

**Reviewer link**:
A share link that grants reviewer access to one proof gallery after the reviewer password is entered.
_Avoid_: Client link, proofing link

**Delivery link**:
A share link that opens one delivery gallery. Anyone with the link can look. Nobody can rate, pick, comment, or download from it.
_Avoid_: Final link, public gallery link

**Reviewer password**:
The secret required to use a reviewer link. A viewer link and a delivery link do not use this password.
_Avoid_: Gallery password, PIN, login

**Reviewer color**:
The color assigned to one reviewer in a gallery, used to show that person’s picks and presence.
_Avoid_: Color tag, label

**Gallery**:
A named set of photos from one shoot.
_Avoid_: Album, collection

**Rating**:
A reviewer’s personal 1–5 star vote on a photo. Ratings may be averaged. A rating is not a selection.
_Avoid_: Score, vote, favorite

**Color tag**:
A photographer’s mark on a photo. Viewers and reviewers do not set color tags.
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
A gallery in the choosing stage. Downloads are off. A watermark is optional and photographer-controlled.
_Avoid_: Preview, draft, unpublished

**Delivery gallery**:
A separate gallery, with its own delivery link, that holds the edited photos. People who open it can only look.
_Avoid_: Final, published, public gallery

**Pick limit**:
An optional maximum number of picks the photographer sets for each reviewer. Empty means no maximum.
_Avoid_: Quota, required count

**Presence**:
The reviewers currently on the proof gallery page, shown as avatars.
_Avoid_: Online users, active sessions
