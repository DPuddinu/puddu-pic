# Phase 01 — Scaffold gpui workspace

**Goal:** Runnable Windows desktop shell (empty Review chrome) with release profile, crate layout, and perf tooling hooks. No folder I/O yet beyond stubs.

**Depends on:** none · **Charter:** [`00-performance-charter.md`](./00-performance-charter.md)

## Scope

- Cargo workspace under `desk/`: `crates/core`, `crates/upload` (stub), `crates/ui` (binary).
- gpui app window: dark shell matching canon layout skeleton (header / stage / filmstrip placeholders).
- Platform: Windows first (dev machine); macOS/Linux feature gates documented, not blocking.
- Release profile + `cargo bloat` baseline committed as a note in this file’s Done when.

## Out of scope

- Folder picker, image decode, rating, upload logic.
- Formal Impeccable DESIGN.md (implement to canon + PRODUCT unless a surface build starts).

## Architecture

```
desk/
  Cargo.toml          # workspace
  crates/
    core/             # lib, no gpui; empty modules: index, scan, decode, rate, cull, compress
    upload/           # lib, no image codecs; empty client trait
    ui/               # bin: gpui Application, AppState Entity, root view
```

**Dependency graph:** `ui → core`, `ui → upload` (optional later; prefer `ui → core` only in early phases). `core` and `upload` never depend on `ui` or gpui.

**gpui choice:** Pin crates.io `gpui` / `gpui_platform` when API-sufficient; document if git Zed pin is required. On Windows, `gpui_platform` with **no** Linux features (`font-kit` unused).

**AppState (foreground):** mode enum, empty `PhotoIndex` handle, status string. All future heavy work: `cx.background_executor()` / `cx.spawn`.

**Size controls from commit 1:**

```toml
[profile.release]
lto = "thin"
codegen-units = 1
strip = true
panic = "abort"
```

Workspace `default-members = ["crates/ui"]`. Every dep: `default-features = false` + explicit features.

## Perf / size analysis

| Risk | Mitigation |
|---|---|
| gpui pulls large transitive tree | Accept base cost (~5 MiB reported for mini-app); own code stays tiny; audit with `cargo bloat` |
| Accidental default features | Deny via review; checklist in PR |
| Debug habits in release | Profile section + strip/LTO from day one |
| Dual TLS / dual HTTP later | Defer HTTP crates until phase 08 |

**Key trade-off:** gpui is heavier than iced/egui for hello-world, but GPU path + Zed-grade input matches the Lightroom-class UX bar. Size budget spends on gpui + codecs later; not on duplicate frameworks or webviews.

## Implementation outline

1. Create workspace + three crates; `core`/`upload` `#![forbid(unsafe_code)]` where practical.
2. Minimal `ui` window: title “PudduPics Desk”, dark bg, three-region layout stubs.
3. Wire keyboard quit; no image work.
4. Document `cargo run -p puddupic-desk` (final binary name TBD) and `cargo build --release -p …`.
5. Record stripped release size baseline in Decision log of charter.

## Done when

- [x] `cargo run` opens a window on Windows.
- [x] Workspace matches suggested layout; `core` has zero gpui deps.
- [x] Release profile set; baseline binary size noted in charter decision log (**4.82 MiB**).
- [x] README or handoff points to run commands (short).

## Open questions

- Final binary / package display name (working: `puddupic-desk`).
- crates.io gpui pin vs git if APIs for images/textures need newer main — **staying on crates.io 0.2.2 for now**.
- `GPUI_FXC_PATH` SDK version may need updating when Windows Kits bump.
