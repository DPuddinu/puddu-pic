# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Stack

Rust + gpui (native desktop). Image pipeline and I/O in Rust with multithreading / rayon-style parallelism. Uploads against PudduPic HTTP APIs (presigned R2 + photo registration). Sibling of the existing Next.js gallery app; not embedded in it.

## Users

Primary user: photographer / gallery admin. Situation: sitting at a workstation with a local folder of shoot photos, before or instead of publishing. Job: cull, rate, optionally compress, then push keepers into a PudduPic gallery quickly.

Not the public gallery visitor.

## Product Purpose

A desktop companion for PudduPic that owns the local photo workflow: open a folder, review fullscreen, rate 1–5 into file metadata, run scrematura (selection) with move/copy into a destination folder, compress/resize with chosen quality, then upload the result folder into an existing gallery.

Success: fewer round-trips through the browser for heavy local work; keepers land in the right gallery with less time and less memory thrash than a web-only path.

## Positioning

Local-first cull and encode on the machine, with direct multicore disk and CPU access, then a short upload into the shared PudduPic gallery system. Neighboring web galleries cannot truthfully claim the same native folder, EXIF, and compression pipeline.

## Operating Context

- Runs as a separate native app on Windows, macOS, and Linux (gpui).
- Typical materials: local folders of JPEG/RAW/other images from a shoot; keyboard-driven review; destination folders created beside the source during scrematura.
- Pairs with the existing PudduPic web app for gallery management, public browsing, and online rating/filter/download.
- Upload handoff is from this app into PudduPic APIs, not “open the browser with a preselected folder.”

## Capabilities and Constraints

Confirmed / planned capabilities:

- Open a local photo folder; fullscreen review; rate 1–5 via keyboard writing into file metadata (re-press same rating clears it).
- A/B comparison: show two photos side by side and pick one (the other is rejected for that comparison / cull step — exact keep vs discard semantics follow scrematura selection unless refined later).
- When a folder mixes JPEG and RAW: filter view to JPEG only, RAW only, or both; optional sync so rating, selection, and related cull actions applied to one file of a pair apply to its sibling.
- Scrematura mode: mark keepers; “termina scrematura” then: new refinement pass, move selected, or copy selected (distinct actions) into a chosen or default destination folder (default created next to the source at scrematura start).
- Compress/resize mode over the selected folder: quality and real resize controls (standalone on any open folder).
- Fast upload of a finished folder into a PudduPic gallery.
- Performance: multithreading and memory-conscious pipelines wherever practical.

Constraints:

- Gallery CRUD and public gallery UX stay in the Next.js app.
- This PRODUCT.md covers the desk app only (not the web product record).
- Impeccable’s platform field has no dedicated `desktop` value; shipping targets are Windows + macOS + Linux. Design should follow desktop OS conventions, not iOS/Android mobile HIG.
- Auth and exact API contract with PudduPic for presign/register are open until implemented.
- Pairing rule for JPEG↔RAW (same basename vs camera naming variants) and exact RAW extensions supported are open until decided.

## Brand Commitments

Product family name: PudduPic / PudduPics (existing web brand). Desk app display name undecided (working folder: `desk/`).

Visual standing preference (shape, confirmed): category-standard photo desk — dark shell, toolbar/modes, large preview, filmstrip, restrained accent. Quality bar peers: **Lightroom**, **Capture One** (craft level to match; no ironic or smuggled quirk). Seed reference for the direction round: `seed:092fc444a470a1ae`.

## Evidence on Hand

- Sibling web app in repo root: Next.js gallery with admin upload, ratings, filters, downloads (Turso + R2).
- Do not fabricate screenshots, testimonials, or benchmarks for the desk app.

## Product Principles

1. Local work stays local until upload is intentional.
2. Keyboard and fullscreen review beat pointer-heavy gallery UIs for cull speed.
3. Destructive or relocating actions (move vs copy) stay explicit and distinct.
4. Throughput and memory discipline are product features, not later polish.
5. The desk app finishes the shoot workflow; the web app owns sharing and gallery life after upload.
