# Phase 08 — Upload to PudduPic APIs

**Goal:** From Desk, upload a finished folder into an existing gallery via the same contract as the web admin (presigned R2 PUT + register photo). Do **not** open the browser with a preselected folder.

**Depends on:** [`02-review-nav.md`](./02-review-nav.md), preferably [`07-compress.md`](./07-compress.md) · **Charter:** [`00-performance-charter.md`](./00-performance-charter.md)

## Scope

- Thin auth story (token / session — **open in PRODUCT**; design client behind a trait).
- List galleries user can upload to (minimal picker).
- For each local image: obtain presign → PUT object → `sendPhoto`/register with metadata (blur optional).
- Concurrent uploads with backpressure (web uses concurrency 5 — match or tune).
- Progress aggregate; retry policy for transient failures; no silent duplicates strategy documented.

## Out of scope

- Gallery create/rename (web admin).
- Replacing web upload UI.
- Embedding a browser for the whole flow (auth may open system browser once if OAuth — prefer copy-paste token or device flow if simpler).

## Architecture

### Crate `upload`

```text
trait PudduPicClient {
  async fn list_galleries(&self) -> ...
  async fn presign(&self, filename, content_type) -> { upload_url, key }
  async fn register_photo(&self, RegisterPhoto { r2_key, gallery_id, filename, blur? })
}
```

HTTP stack: minimal features (`rustls`, no cookies bloat). Prefer streaming file body from disk (`tokio` + `reqwest` streaming **or** sync `ureq` with read chunking — pick by size audit).

**Do not** depend on `core`’s codecs except optional blur generation: either skip blur, or generate tiny blur on bg with tight budget (web creates blur data URL — match if API expects it).

### Reference (sibling web — contract only)

- `src/features/admin/hooks/use-photo-upload.ts` — flow: presign → PUT → `sendPhotoAction`; concurrency 5.
- `src/features/admin/actions/r2.ts` → `createPhotoUpload`
- `src/features/admin/actions/photos.ts` — register payload
- `src/data/uploads.ts` — server implementation details

Desk should call **stable HTTP endpoints** (may need a small public API or authenticated route set for native clients). If only Server Actions exist today, phase includes defining a thin JSON API or documenting interim approach — **do not** scrape the Next.js UI.

### Pipeline

```text
scan uploadable files (filter extensions)
queue with max_in_flight = 5 (configurable)
each job: open file stream → presign → PUT → register → drop handles
backpressure: don't open hundreds of file handles
```

### Auth (open)

Options to evaluate in order of size/complexity:

1. Long-lived API token pasted once, stored in OS keychain.
2. Device code / system browser OAuth → store refresh token.
3. Temporary “export cookie” — last resort.

PRODUCT remains source of truth once chosen.

## Perf / size analysis

| Risk | Mitigation |
|---|---|
| Buffering entire files for PUT | Multipart/stream from `File` |
| TLS + HTTP stack MiB | Feature-minimal client; one TLS impl |
| Blur gen CPU on UI | Optional, bg, or omit if API allows |
| Unbounded concurrency | Cap 5; tune with bandwidth |
| Linking all of `core` compress into upload path | `upload` crate stays codec-free |

**Key trade-off:** Matching web blur may cost CPU; prefer correct register without blur if field optional, add blur only if product requires identical gallery UX.

## Implementation outline

1. Inventory actual HTTP surface; gap-fill API if Server Actions only.
2. Implement `upload` client + auth storage.
3. Upload mode UI: gallery pick, folder (current), run, progress.
4. Integration test against staging with fixtures (manual OK first).
5. Record auth decision + binary size delta in charter log.

## Done when

- [ ] Folder uploads land in chosen gallery like web uploader.
- [ ] Concurrency capped; streaming PUT; UI responsive.
- [ ] Auth approach documented in PRODUCT.
- [ ] `upload` crate has no image codec dependency.

## Open questions

- Native-friendly auth and API routes.
- Whether blurDataUrl is required.
- HEIC/AVIF support parity with web accept list.
