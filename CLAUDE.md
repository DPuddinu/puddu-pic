PudduPics is a photographer gallery. Domain words live in `CONTEXT.md`. Read that file before naming galleries, links, reviewers, picks, comments, or delivery.

When implementing a planned feature, read `docs/plans/00-implementation-order.md` and the matching file in `docs/plans/` and `docs/features/`. Designs live in `docs/design/`.

The database is Drizzle on libsql. Schema is `src/db/schema.ts`. Do not run `bun run db:push`, `drizzle-kit push`, `DROP TABLE`, or `scripts/apply-proofing-schema.ts` against a live database unless the photographer confirms.

Quality gate: `bun run check`. After a series of code changes, run it. Fix failures before declaring the work done.

Desk app (`desk/`, Rust + GPUI): never invoke blocking native OS dialogs (`rfd`, `IFileDialog`, `MessageBox`, or any modal message loop) synchronously inside GPUI callbacks — always use GPUI's async `cx.prompt_for_paths(...)` / `cx.prompt_for_new_path(...)`. Do not use `.unwrap()`, `.expect()`, or `panic!()` in non-test `desk/` code (denied via `desk/Cargo.toml` Clippy lints). In GPUI, `img()` sets `style.aspect_ratio`, so every `ObjectFit::Contain` preview container must set definite width and height (`.size_full()`), never `.w_full()` alone inside a flex container. Verify GPUI layout and interaction changes with the headless `DeskHarness` (`desk/crates/ui/src/ui_harness.rs`). After `desk/` changes, run `cargo clippy --workspace --all-targets` and `cargo test --workspace` in `desk/`.
