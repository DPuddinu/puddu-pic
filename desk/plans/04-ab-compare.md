# Phase 04 — A/B side-by-side compare

**Goal:** Compare two photos side by side; user picks a winner. Loser maps into scrematura keep semantics (exact edge cases confirmed during build).

**Depends on:** [`02-review-nav.md`](./02-review-nav.md), rating optional · **Charter:** [`00-performance-charter.md`](./00-performance-charter.md) · **Pairs with:** [`05-scrematura.md`](./05-scrematura.md)

## Scope

- Enter A/B from Review (shortcut TBD, e.g. `C` or dedicated mode chrome).
- Two preview panes; assign left/right from current + next, or explicit pick.
- Keys to choose A or B; loser marked rejected / deselected per agreed semantics.
- Exit back to single Review.

## Out of scope

- Full scrematura termina (move/copy) — phase 05.
- Multi-way compare (>2).

## Architecture

### State machine

```text
Review { cursor }
  → Compare { a: PhotoId, b: PhotoId, focus_pane }
      → pick(A|B) → update keep/reject flags → maybe advance pair → Review | next Compare
```

Keep/reject flags live on `PhotoMeta` (or a parallel `CullState` map) shared with scrematura so A/B isn’t a second selection model.

### Decode

- Two preview slots in memory (already charter: dual preview).
- Prefetch next candidate for the losing side’s replacement if “advance pair” UX is chosen.
- Same cancel/budget rules as phase 02; do **not** keep four full-res masters.

### Semantics to lock while building

Document the chosen rules in PRODUCT or charter decision log:

1. Does pick-winner auto-advance to next uncompared?
2. Is loser “rejected for scrematura” or only “not preferred in this duel”?
3. Can a previously rejected photo re-enter compare?

Default proposal (challenge in impl if wrong): pick marks winner kept / loser unkept for current cull pass; advance to next two unmarked; Esc exits without changing the last undecided pair.

## Perf / size analysis

| Risk | Mitigation |
|---|---|
| 2× decode memory | Stage-sized downsamped previews only; shared decode pool |
| Layout thrash | Fixed split panes; no animated layout that rebuilds textures every frame |
| Extra mode complexity in UI thread | Compare state is tiny ids + flags |

**Key trade-off:** Reuse Review’s decode service rather than a separate pipeline — less code, less RAM variance.

## Implementation outline

1. Add `CullState` / flags on index.
2. Compare view: two stages, shared filmstrip or dual highlight.
3. Wire pick keys + exit.
4. Confirm semantics with a short note in handoff/PRODUCT if they diverge from proposal.
5. Ensure decode budget still holds with two visible previews.

## Done when

- [x] Side-by-side previews for two indexed photos.
- [x] Pick updates shared keep/reject state.
- [x] Memory stays within dual-preview budget while comparing.
- [x] Edge-case semantics written down.

## Shipped semantics

1. Compare is a **Review submode** (`C` enter/toggle, `Esc` exit). Not a top-level tab.
2. Enter uses `cursor` + `cursor+1` (clamped).
3. Pick (`A`/`←` or `B`/`→`): winner → `CullMark::Kept`, loser → `CullMark::Rejected`.
4. Auto-advance to next unmarked pair (scan forward from after the duel, then wrap from 0). If none left → exit compare, status “Compare done”.
5. `Esc` exits without changing the current undecided pair.
6. Rejected thumbs dim; kept get a ✓ badge. Rejected can re-enter only if user starts `C` on them (manual pair), not via auto-advance.
7. Dual stage-sized previews only (shared decode path, generation cancel).

## Open questions

- Whether Cull mode UI should filter to Kept-only before termina (phase 05).
