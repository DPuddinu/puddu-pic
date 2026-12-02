# Phase 02 — Open folder · Review · filmstrip · nav

**Goal:** Open a local folder, build a lightweight index, show fullscreen Review on first photo, bottom filmstrip, keyboard next/prev — without thrashing RAM or hitching the UI.

**Depends on:** [`01-scaffold.md`](./01-scaffold.md) · **Charter:** [`00-performance-charter.md`](./00-performance-charter.md)

## Scope

- Native folder picker (platform dialog).
- Scan directory (non-recursive first; document if recurse later) for image extensions.
- `PhotoIndex` + selection cursor.
- Main preview (fit-to-stage) + virtualized filmstrip.
- Keys: Left/Right (or `j`/`k`) next/prev; Home/End optional.
- Placeholder while decoding; cancel stale jobs.

## Out of scope

- Rating writes, scrematura, RAW demosaic, compress, upload.
- Grid as primary (filmstrip secondary only; grid can wait).

## Architecture

### Data model (`core`)

```text
PhotoId(u32)                    # dense index into arena
PhotoMeta { path, kind, mtime, size, rating: Option<u8>, pair: Option<PhotoId>, flags }
PhotoIndex { photos: Vec<PhotoMeta>, by_path: HashMap<…> }  # or sort+binary search to save RAM
```

Scan returns paths + filesystem metadata only. No pixels.

### Pipeline

1. **Scan (bg):** walk dir → filter extensions → build `PhotoIndex` → message UI.
2. **Thumb jobs (bg, bounded):** for visible filmstrip range + small overscan; write disk cache; send RGBA thumb (e.g. 96–128 px long edge) or GPU-ready bytes.
3. **Preview job (bg):** decode current (+ prefetch ±1) to stage-sized max dimension (decode downscale in decoder when possible); drop full intermediate buffers ASAP.
4. **UI:** retains current preview texture/image + visible thumb handles only.

### Caching

- **Disk:** `%LOCALAPPDATA%/…/thumbs/` (or XDG on Unix), key = hash(path)+mtime+size+thumb_spec.
- **Memory:** LRU of thumbs (cap count + bytes); single (or dual) preview slots.
- **Decode pool:** max concurrent decodes (e.g. 2–4) + max in-flight decoded bytes.

### UI (`ui`)

- Root view: mode chrome (Review active), stage, filmstrip list virtualized by scroll offset / item width.
- Keyboard bound on window focus.
- Never decode on key handler path — only bump cursor + request jobs.

## Perf / size analysis

| Risk | Mitigation |
|---|---|
| 3k full JPEG decode at open | Index-only open; thumbs lazy |
| Filmstrip scroll hitch | Virtualize; overscan small; cancel offscreen |
| Preview latency | Prefetch neighbors; show last frame or checker until ready |
| `image` crate bloat | JPEG-only feature / `zune-jpeg` first |
| Path strings ×3k | Intern or store `OsString` once; ids everywhere else |
| UI thread FS | All FS on bg executor |

**Key trade-off:** Slightly delayed thumbs beat a multi-second frozen open. Perceived speed > completing the whole strip first.

## Implementation outline

1. `core::scan` + extension set (jpeg/jpg first; png optional).
2. Folder open command → bg scan → replace index → select 0.
3. Decode service trait: `decode_preview(path, max_edge)`, `decode_thumb(path, max_edge)`.
4. Wire filmstrip + stage; keyboard nav.
5. Disk thumb cache + memory LRU.
6. Bench: scan 3k empty stubs; thumb 100 JPEGs under memory budget.

## Done when

- [x] Open folder with hundreds of JPEGs: first preview usable quickly; UI never freezes on open.
- [x] Left/Right navigates; filmstrip selection tracks.
- [x] Peak RAM stays bounded while scrubbing a large folder (qualitative + rough measurement).
- [x] No whole-folder decode.

## Shipped notes

- Flat scan only (`jpg`/`jpeg`/`png`).
- Preview max edge 2048; thumb max edge 128; filmstrip window ±12 around cursor.
- Disk thumbs: `%LOCALAPPDATA%/PudduPicDesk/thumbs/*.bin` (RGBA + header).
- UI builds `gpui::RenderImage` from core `Raster` (BGRA swap) on the foreground after bg decode.
- Keys: `Ctrl+O` open, `←`/`→` or `j`/`k`, `Home`/`End`.

## Open questions

- Recursive scan (still flat).
- Full overflow-scroll virtualization vs cursor-centered window (shipped: cursor-centered).
