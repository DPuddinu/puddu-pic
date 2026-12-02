# Phase 06 — JPEG/RAW filter · pair sync

**Goal:** View filter JPG only / RAW only / both. Optional pair sync: rating, selection, and related cull actions on one file apply to its sibling.

**Depends on:** [`03-rating.md`](./03-rating.md), [`05-scrematura.md`](./05-scrematura.md) · **Charter:** [`00-performance-charter.md`](./00-performance-charter.md)

## Scope

- Extension lists for JPEG vs RAW (document final set).
- Pairing algorithm (decide + document).
- Filter as a view over `PhotoIndex` (no duplicate arrays of pixels).
- Pair sync toggle: rate / keep / A/B outcomes / cull ops affect sibling when enabled.
- RAW **display**: prefer embedded JPEG preview; full demosaic only if embedded missing and user opens it (budgeted).

## Out of scope

- Editing RAW develops.
- Uploading RAW to PudduPic unless product later says so (web upload list is raster-oriented).

## Architecture

### Pairing (decision to lock)

**Proposal A (default):** same basename, different extension, same directory (`IMG_001.jpg` ↔ `IMG_001.cr2`).

**Proposal B:** camera variant rules (`IMG_001.JPG` ↔ `IMG_001.CR3`, `_IMG` prefixes, etc.).

Start with A; add B only with tests for known cameras. Store `pair: Option<PhotoId>` at scan time (O(n) hash by stem).

### Filter

```text
ViewFilter = JpegOnly | RawOnly | Both
visible_ids() -> iterator over index filtered; cursor remaps into visible list
```

Filmstrip and next/prev use **visible** sequence. Index retains all files.

### Pair sync

When sync on and action on `id`:

- Resolve `sibling = meta.pair`.
- Apply same logical op (rating value, keep bit, reject bit).
- Enqueue metadata writes for both if rating; FS ops for both if move/copy kept set includes policy “operate on pairs”.

**Cull policy proposal:** if either of a pair is kept and sync is on, both copy/move; if filter hides one, still operate on sibling when sync on. Confirm in UX when implementing.

### RAW decode path

```text
try embedded preview JPEG → decode as JPEG thumb/preview
else queue expensive demosaic (feature-gated crate) with strict memory budget
```

Never demosaic all RAW at folder open.

## Perf / size analysis

| Risk | Mitigation |
|---|---|
| LibRaw / huge native dep | Embedded JPEG first; optional feature for demosaic |
| Pair sync doubles FS writes | Still coalesced queues; batch |
| Filter reallocations | Cursor into filtered id vec rebuilt only on filter/scan change |
| RAW full-res RAM spikes | Hard max edge + single demosaic slot |

**Key trade-off:** Slightly weaker RAW fidelity in Review beats a 100+ MiB native stack and multi-second demosaics during cull.

## Implementation outline

1. Classify extensions; build pairs at scan.
2. Filter UI + visible navigation.
3. Sync toggle; fan-out rate/keep.
4. Embedded RAW preview extraction.
5. Document pairing + RAW extension list in PRODUCT or charter log.

## Done when

- [x] Three filters work; counts match.
- [x] Sync rates/keeps sibling.
- [x] RAW opens via embedded preview in typical samples without demosaic.
- [x] Pairing rule written down (Proposal A: same lowercase basename, same directory; RAW extensions: `cr2, cr3, nef, nrw, arw, srf, sr2, dng, raf, orf, rw2, pef, srw, 3fr, fff, iiq, rwl, x3f`; RAW ratings stored in `.xmp` sidecar).

## Open questions

- Exact RAW extension list (cr2/cr3/nef/arw/dng/…).
- Whether upload mode excludes RAW always.
