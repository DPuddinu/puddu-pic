# Phase 07 — Compress / resize pipeline

**Goal:** Standalone Compress mode on any open folder: quality + real resize; write outputs to a chosen destination without melting RAM or the UI thread.

**Depends on:** [`02-review-nav.md`](./02-review-nav.md) · **Charter:** [`00-performance-charter.md`](./00-performance-charter.md)

## Scope

- Mode chrome: quality (JPEG q), max long edge (or fit box), destination folder, run / cancel.
- Process current folder (or kept subset if invoked after scrematura — optional switch).
- Real decode → resize → encode (not only “re-save”).
- Progress, errors, throughput stats.

## Out of scope

- GPU encode requirement (CPU OK if fast).
- RAW develop-to-JPEG (optional later: skip RAW or use embedded only).
- Upload (phase 08 consumes output folder).

## Architecture

### Pipeline (`core::compress`)

```text
for each job in queue (bounded):
  decode (downscale-on-decode if API allows)
  resize to max_edge (lanczos/triangle — pick one quality/speed default)
  encode JPEG at quality
  write temp → rename into dest
  drop all buffers before next
```

**Memory:** at most `W` in-flight images; each capped by output dimensions (e.g. 2048 long edge → small buffers). Reject “decode full 40MP then resize” when decoder can scale.

### API shape

```rust
pub struct CompressOptions { quality: u8, max_long_edge: u32, dest: PathBuf }
pub struct CompressProgress { done: u32, total: u32, bps: u64, current: PathBuf }
pub fn compress_folder(..., on_progress: impl Fn(CompressProgress), cancel: &AtomicBool)
```

### UI

- Does not hold output bitmaps.
- Shows progress list / bar; cancel sets flag checked between jobs.

### Codecs

- Prefer fast JPEG encode (`zune-jpeg` encode if available, or `image` jpeg / `mozjpeg` feature-gated with size audit).
- Measure encode speed vs size before locking.

## Perf / size analysis

| Risk | Mitigation |
|---|---|
| 40MP full decode | Decode-to-size / subsample |
| Rayon + gpui pool oversubscribe | One compress pool; configure thread count |
| Mozjpeg / native bloat | Benchmark pure Rust first |
| Writing into source folder | Default dest beside source (`_compressed`); never clobber masters |

**Key trade-off:** Slightly larger JPEG encoder binary is OK if it doubles throughput; otherwise stay lean. Charter wins if encoder adds tens of MiB for marginal gain.

## Implementation outline

1. Options struct + CLI-less library API with tests on fixture JPEGs.
2. Bounded worker pool + cancel.
3. Compress mode UI wired to open folder / dest picker.
4. Bench: 500 JPEG resize-to-2048 on release build; record items/s and peak RSS.

## Done when

- [ ] Quality + max edge produce correctly sized JPEGs.
- [ ] Cancel stops between jobs promptly.
- [ ] Peak RSS stays flat across long runs (no leak / no accumulate).
- [ ] Encoder choice + size impact noted in charter log.

## Open questions

- Process all vs kept-only default.
- Preserve EXIF on recompress (copy orientation/rating into output — desirable).
- sRGB / color profile handling minimum.
