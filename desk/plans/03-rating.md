# Phase 03 — Rating write / clear (metadata)

**Goal:** Keys `1`–`5` write star rating into file metadata; pressing the same rating again clears it. UI reflects rating instantly; disk write is async and durable.

**Depends on:** [`02-review-nav.md`](./02-review-nav.md) · **Charter:** [`00-performance-charter.md`](./00-performance-charter.md)

## Scope

- Read existing rating when indexing or on first focus (lazy read OK).
- Write XMP/EXIF rating (decide standard below) without rewriting entire large files when avoidable.
- Optimistic UI update; reconcile on write failure.
- Same-key toggle clears rating.

## Out of scope

- Scrematura selection (Space) — separate.
- Pair sync (phase 06).
- Online/web ratings.

## Architecture

### Metadata policy (decide in impl; document here when locked)

**Preferred path for speed/size:**

1. **JPEG:** update EXIF `Rating` / Windows `XPRating` / XMP `xmp:Rating` via a small EXIF/XMP library (`kamadak-exif` ± minimal XMP writer). Prefer in-place or APP1 rewrite over full re-encode.
2. **Never** re-encode JPEG pixels to set a rating.
3. If a format can’t be updated safely: store sidecar `.xmp` next to file (opt-in or fallback) — document UX.

### State

- `PhotoMeta.rating: Option<u8>` (1–5) is the source of truth for UI.
- Write queue: `(PhotoId, Option<u8>, generation)` so rapid re-rates coalesce (last write wins).
- Bg worker serializes writes **per path** (avoid concurrent writers on same file).

### UI

- Stars under preview (canon); update on key without waiting for disk.
- Failure toast/status; revert or mark dirty.

## Perf / size analysis

| Risk | Mitigation |
|---|---|
| Full file rewrite on rate | In-place metadata update; no pixel encode |
| Reading EXIF for all 3k at scan | Lazy: read on select or batch limited workers after index |
| Blocking UI on write | Coalesced bg queue |
| Heavy Exiv2 link | Prefer pure-Rust EXIF/XMP; measure before native deps |

**Key trade-off:** Optimistic UI + coalesced writes feels instant; rare crash mid-write is acceptable if we fsync carefully and keep generation tokens.

## Implementation outline

1. `core::rate::{read_rating, write_rating}` with format dispatch.
2. Integrate lazy rating fill into index/select path.
3. Key handlers 1–5 with toggle-clear.
4. Write coalescer + per-path lock.
5. Test: rate/clear round-trip on sample JPEGs; verify Lightroom/Explorer still see stars if practical.

## Done when

- [x] 1–5 sets rating; same key clears.
- [x] No JPEG pixel re-encode on rate.
- [x] UI updates within 1–2 frames; disk catch-up async.
- [x] Metadata approach documented in charter decision log.

## Shipped notes

- Write/read EXIF tag `0x4746` (Microsoft/Windows Rating) via `little_exif` APP1/container splice (JPEG + PNG). No pixel re-encode; atomic temp+rename.
- Also reads `xmp:Rating` if present (read-only for now).
- Lazy rating load on select; optimistic UI; generation-tokenled async writes.
- Unit test: `jpeg_rating_round_trip` in `core::rate`.

## Open questions

- Also write XMP `xmp:Rating` for LR/C1 parity.
- Sidecar policy for RAW (phase 06).
