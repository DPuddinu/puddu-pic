# Phase 05 — Culling (keep) · termina (move / copy)

**Goal:** Mark keepers (e.g. Space), then **End culling** with three outcomes: new refinement pass · **Move** · **Copy** (distinct). Default destination folder created beside source at culling start; user can pick another.

**Depends on:** [`02-review-nav.md`](./02-review-nav.md), [`04-ab-compare.md`](./04-ab-compare.md) for shared flags · **Charter:** [`00-performance-charter.md`](./00-performance-charter.md)

## Scope

- culling mode: toggle keep on current photo; filmstrip badges.
- On mode enter: ensure default dest dir exists (`{source}_selects` or similar — exact name TBD).
- Termina dialog/actions: refine · move selected · copy selected.
- Move vs copy are separate code paths and buttons (no combined “export”).
- Progress for bulk FS ops with cancel; UI stays responsive.

## Out of scope

- Compress (phase 07).
- Pair-aware cull (phase 06 may extend).
- Delete originals (unless explicitly added later).

## Architecture

### State

```text
cullingSession {
  source_root,
  dest_root,          # default created at start; overridable
  kept: BitVec or Roaring-ish flags by PhotoId,
  pass: u32,
}
```

Space toggles `kept[id]`. A/B loser/winner writes the same flags.

### Termina actions

| Action | Behavior |
|---|---|
| New refinement pass | Clear or narrow set per UX; stay in folder; bump `pass` |
| Copy selected | Parallel copy kept files → `dest_root` (preserve names; collision policy) |
| Move selected | Parallel move/rename; update index paths or drop moved entries |

### FS pipeline (`core::cull`)

- Job queue of `(op, path, dest)` with **bounded workers** and **byte/file backpressure**.
- Prefer `std::fs::copy` / rename; on cross-volume move → copy + delete with verification.
- Stream large files; do not mmap entire shoot.
- Progress events: `done/total`, current path, errors vec.
- After move: patch `PhotoIndex` in one UI message (rebuild paths), don’t rescan whole disk unless needed.

### Collision policy (lock in impl)

Proposal: if dest exists, suffix `_1`, `_2`, … rather than overwrite. Never silent overwrite.

## Perf / size analysis

| Risk | Mitigation |
|---|---|
| UI freeze on 500 copies | Bg pool + progress; foreground only counters |
| Unbounded parallel copy → disk thrash | Cap workers (e.g. 2–4 on HDD, more on SSD; or fixed 4) |
| Holding file contents in RAM | OS copy / chunked copy API |
| Index invalid after move | Batch path updates; optional cheap rescan of dest only |

**Key trade-off:** Slightly fewer parallel copies can finish wall-clock faster on HDDs; detect media type later if needed — start with a conservative cap.

## Implementation outline

1. Keep toggle + filmstrip indicator.
2. Default dest creation at culling start.
3. Termina UI: three actions.
4. `core::cull::{copy_many, move_many}` with progress + cancel.
5. Tests on temp dirs with fake files.

## Done when

- [x] Space toggles keep; badges visible.
- [x] Move and Copy are distinct and both work to chosen dest.
- [x] Bulk op progress without UI hang on hundreds of files.
- [x] Collision policy documented (`_1`, `_2`, … suffix; never overwrite).

## Open questions

- Exact default folder naming.
- Whether “refinement pass” clears rejects only or resets all keeps.
- Undo expectations (probably none for move — warn).
