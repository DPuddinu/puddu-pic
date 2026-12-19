# Performance charter — PudduPics Desk

**Non-negotiable product priority:** small binary, low RAM, high throughput. Every phase plan inherits this. If a feature and a perf/size constraint conflict, prefer the constraint and cut scope.

## Targets (acceptance bars)

| Metric | Target | Measure |
|---|---|---|
| Release binary (Windows, stripped, LTO) | ≤ ~15–25 MiB first cut; fight every MiB after | `cargo bloat` / binary size CI |
| Idle RAM (folder open, 1 preview) | ≤ ~150–250 MiB typical | Task Manager / `tracy` |
| Open folder (≤3000 entries, names only) | ≤ 100 ms to first interactive frame | Scoped timer |
| First full preview (JPEG, SSD) | ≤ 1 frame feel + decode; ≤ ~100–200 ms decode budget | Background decode + placeholder |
| Filmstrip scroll (visible thumbs only) | Steady 60–120 Hz; no hitch from offscreen decode | Virtualized strip |
| Cull / rate keystroke | ≤ 1–2 frames; never blocks UI thread | Foreground yield |
| Parallel workers | Bounded pool; global **memory budget** for decode/encode | Semaphore + byte budget |
| Peak folder RAM | Never load whole shoot decoded; stream/batch | Budget violation = fail/test |

Rough volume: **~500 typical, ~3000 max**. Design indexes and caches for 3k, not for “infinite gallery.”

## Architecture rules

1. **UI thread is sacred.** gpui foreground stays cooperative. Decode, EXIF, compress, copy, hash, upload live on background executors (gpui bg +/or dedicated rayon pool). UI only receives small messages (`PhotoId`, paths, tiny RGBA buffers or GPU textures).
2. **Index, don’t materialize.** Folder open builds a compact `PhotoIndex` (id, path, kind, pair link, rating cache, flags). No `Vec<DynamicImage>`.
3. **Decode on demand + prefetch.** Current + neighbors (±1–2). Cancel superseded jobs. Prefer embedded JPEG for RAW previews before demosaic.
4. **Disk thumbnail cache.** Content-addressed or mtime+size keyed; LRU with size cap. Filmstrip never re-decodes full masters for thumbs.
5. **Bounded parallelism.** Worker count = `min(cpus, N)` with **byte budget** (e.g. max in-flight decoded bytes). Backpressure on compress/copy/upload queues.
6. **Stream I/O.** Copy/move/upload read in chunks; no whole-file `read_to_end` for large masters except when an API forces it (then document + mitigate).
7. **Feature-gated codecs.** Start JPEG (+ maybe PNG/WebP later). RAW via embedded preview first; full demosaic only if required and behind a feature.
8. **Lean deps.** Prefer small crates (`zune-jpeg` / `image` with features off, `kamadak-exif`, `reqwest` rustls minimal or `ureq` if sync+size wins). Ban “kitchen sink” features (`default-features = false` everywhere).
9. **Release profile from day one.** `lto = "thin"` (or fat for final ship), `codegen-units = 1`, `strip = true`, `panic = "abort"` on the binary crate. Profile before guessing.
10. **Crate boundaries serve compile + clarity**, not magic binary size (one binary still links used code). Keep `core` free of gpui; keep `upload` free of image codecs; `ui` depends on both thinly.

## Anti-patterns (reject in review)

- Decoding every image at folder open.
- Holding full-res bitmaps for the whole filmstrip.
- Unbounded `rayon::join` / unbounded upload concurrency.
- Pulling `tokio` full + `reqwest` default + giant image feature sets “for convenience.”
- Sync filesystem work on the gpui foreground.
- Shipping unstripped debug-shaped release builds.

## Tooling each phase should leave behind

- Criterion or simple bench harness for scan / thumb / preview hot paths as they appear.
- `cargo bloat --release` snapshot note in the phase plan “Done when”.
- Optional Tracy/`miniprofiler` hooks once UI exists (phase 1–2).

## Dependency bias (default yes / no)

| Need | Prefer | Avoid initially |
|---|---|---|
| JPEG decode/encode | `zune-jpeg` or `image` jpeg-only | Full `image` defaults, `magick` |
| EXIF | `kamadak-exif` | Linking Exiv2 |
| RAW | Embedded JPEG extract; `rawloader` only if needed | Full LibRaw unless proven |
| Parallelism | gpui bg executor + small rayon pool | Nested thread pools |
| HTTP | Minimal TLS stack, streaming body | Browser automation |
| UI | `gpui` + `gpui_platform` (Windows: no extra features) | Embedding a webview |

## Decision log (fill as phases ship)

| Date | Decision | Why |
|---|---|---|
| 2026-12-02 | Pin `gpui = "=0.2.2"` from crates.io (`default-features = false`, `windows-manifest` only on the desk binary). No `gpui_platform` crate (not published; 0.2.2 ships `Application` in `gpui`). | Lean Windows feature set; avoid git Zed pin until APIs force it. |
| 2026-12-02 | Phase 01 release baseline: `puddupic-desk.exe` **4.82 MiB** (5 057 536 bytes), Windows MSVC, `lto=thin` / `strip` / `panic=abort`. | Under 15–25 MiB first-cut bar; gpui dominates size. |
| 2026-12-02 | Desk workspace forces `x86_64-pc-windows-msvc` + `GPUI_FXC_PATH` to local Windows SDK `fxc.exe` (SDK `10.0.28000.0`). | GNU host lacks gpui Windows shaders; gpui hardcodes older SDK path. |
| 2026-12-02 | Phase 02: index-only scan; preview/thumbs decode on gpui bg executor with generation cancel; disk thumb cache; cursor-centered filmstrip (±12), memory LRU cap 64. JPEG/PNG via `image` (no default features). | Avoid whole-folder decode; keep UI thread free. |
| 2026-12-02 | Phase 03: ratings via `little_exif` EXIF `0x4746` container splice (no JPEG re-encode); lazy read on select; optimistic UI + generation-cancelled writes. | Instant keys; durable metadata without quality loss. |
| 2026-12-02 | Phase 04: A/B compare as Review submode; shared `CullMark` on index; dual downscaled previews only; auto-advance unmarked pairs. | Keeps RAM to two stage buffers; cull state ready for scrematura. |
| 2026-12-02 | Phase 05: Bounded 4-worker `core::cull` copy/move with `_1`/`_2` collision suffixing; `{source}_selects` default destination; monotonic `PhotoId` lookup. | Keeps disk I/O bounded and preserves cached thumbs/previews after move. |
| 2026-12-02 | Phase 06: Proposal A pairing (same stem, same dir); embedded JPEG extraction from RAW (first 16 MiB scan) without demosaic; `.xmp` sidecar ratings for RAW. | Zero native LibRaw bloat; instant RAW previews and non-destructive RAW ratings. |
| 2026-12-02 | Phase 07: `core::compress` uses 3-channel RGB8 decode (`zune-jpeg` `ColorSpace::RGB`) + 2×2 box pre-halve + integer bilinear downscale + `image::codecs::jpeg::JpegEncoder` (4-worker pool, atomic temp+rename, zero native encoder bloat). | Avoids 25% alpha bandwidth & BGRA swaps; zero extra dependencies. |
