# Agent handoff — PudduPics Desk

Start here. Do not need prior chat history. Product truth: `PRODUCT.md` in this folder.

## What this is

Native **desktop** companion to the Next.js gallery app in the repo root (`puddu-pic`).  
Stack: **Rust + gpui**, Windows + macOS + Linux.  
Web app keeps gallery CRUD / public browse. This app owns local cull → rate → compress → upload.

## Priority zero — small & fast

Throughput, low RAM, and a lean binary beat feature completeness. Do not ship a phase that decodes whole folders, blocks the UI thread on FS/CPU work, or pulls kitchen-sink deps.

Full rules and acceptance bars: [`plans/00-performance-charter.md`](./plans/00-performance-charter.md).

## Confirmed UX (shape locked)

- **Modes (independent, same open folder):** Review · Scrematura · Compress · Upload. Happy path recommended, not forced.
- **Volume:** ~500 typical, ~3000 max — design filmstrip + indexing for that.
- **Open folder →** Review **fullscreen** on first photo; filmstrip/grid secondary.
- **A/B comparison:** two photos **side by side**; user picks one (loser drops from that comparison / maps into scrematura keep semantics — confirm edge cases when building).
- **Rating:** keys `1`–`5` write metadata; **press same rating again → clear**. Keep/selection is **separate** (e.g. Space) in scrematura.
- **Termina scrematura →** new refinement pass · **Move** · **Copy** (two distinct buttons). Default destination folder created beside source at scrematura start; user can pick another.
- **Compress:** standalone mode on any open folder; quality + real resize.
- **JPEG/RAW:** view filter JPG only / RAW only / both. Optional **pair sync**: rating, selection, and related cull actions on one file apply to its sibling. Pairing rule (basename vs camera variants) and RAW extension list still open — decide and document when implementing.
- **Upload:** from this app to PudduPic APIs (presigned R2 + register photo). Do **not** open the browser with a preselected folder.

## Visual direction (canon)

- Category-standard photo desk: dark shell, mode chrome, large preview, bottom filmstrip, restrained accent (orange-ish is fine).
- Quality bar: **Lightroom**, **Capture One** — execute conventions cleanly, no ironic quirk.
- Seed reference: `seed:092fc444a470a1ae`.
- Composition sketch (first viewport thumbnail only): `.impeccable/mocks/decision/canon.html`.
- Operate mode: world may lend type, palette, density, one signature move — **not** custom navigation/controls. Prefer platform-native controls.

## Suggested crate layout

```
desk/
  PRODUCT.md
  AGENT_HANDOFF.md
  plans/          # phase plans + perf charter (see below)
  crates/
    core/         # scan folder, pair JPG/RAW, EXIF rate, cull move/copy, compress/resize
    upload/       # HTTP client: auth + presign + PUT R2 + register photo
    ui/           # gpui app
```

Sibling web upload reference (do not copy blindly; match API contract):

- `src/features/admin/hooks/use-photo-upload.ts`
- `src/features/admin/actions/r2.ts` / `src/data/uploads.ts`
- `src/features/admin/actions/photos.ts`

## Build phases (plans)

Execute in order unless a later plan is explicitly pulled forward. Each plan includes scope, architecture, and a perf/size analysis.

| # | Phase | Plan |
|---|---|---|
| 0 | Performance charter (all phases) | [`plans/00-performance-charter.md`](./plans/00-performance-charter.md) |
| 1 | Scaffold gpui workspace (Windows) | [`plans/01-scaffold.md`](./plans/01-scaffold.md) |
| 2 | Open folder · Review · filmstrip · nav | [`plans/02-review-nav.md`](./plans/02-review-nav.md) |
| 3 | Rating write/clear to metadata | [`plans/03-rating.md`](./plans/03-rating.md) |
| 4 | A/B side-by-side compare | [`plans/04-ab-compare.md`](./plans/04-ab-compare.md) |
| 5 | Scrematura keep · termina move/copy | [`plans/05-scrematura.md`](./plans/05-scrematura.md) |
| 6 | JPEG/RAW filter · pair sync | [`plans/06-jpg-raw-pairs.md`](./plans/06-jpg-raw-pairs.md) |
| 7 | Compress / resize pipeline | [`plans/07-compress.md`](./plans/07-compress.md) |
| 8 | Upload API · thin auth | [`plans/08-upload.md`](./plans/08-upload.md) |

**Next to implement:** phase 5 ([`plans/05-scrematura.md`](./plans/05-scrematura.md)).

Phases 1–4 are in place: open folder, Review, filmstrip, nav, rating, A/B compare (`C`). Run from `desk/`:

```bash
cargo run -p puddupic-desk
```

Windows notes: MSVC toolchain + Windows SDK `fxc.exe` (see `desk/README.md` and `.cargo/config.toml`).

## Performance bar (summary)

Multithread scan, decode, encode, copy/move, upload with backpressure. Avoid loading whole folders into RAM; stream/batch. Index + lazy thumbs + disk cache. Feature-gated codecs. Release LTO/strip from day one. Details and metrics live in the charter.

## Out of scope for Desk

- Public gallery UI, online rating/filter/download, gallery create/rename in web admin (unless explicitly asked later).

## Impeccable notes

- PRODUCT is under `desk/` — run impeccable with `--target` on `desk` if used.
- Shape is done; next visual persistence (surface brief / DESIGN.md) only if you start a formal impeccable build of a surface. Otherwise implement to canon + PRODUCT.
