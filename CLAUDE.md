PudduPics is a photographer gallery. Domain words live in `CONTEXT.md`. Read that file before naming galleries, links, reviewers, picks, comments, or delivery.

When implementing a planned feature, read `docs/plans/00-implementation-order.md` and the matching file in `docs/plans/` and `docs/features/`. Designs live in `docs/design/`.

The database is Drizzle on libsql. Schema is `src/db/schema.ts`. Do not run `bun run db:push`, `drizzle-kit push`, `DROP TABLE`, or `scripts/apply-proofing-schema.ts` against a live database unless the photographer confirms.

Quality gate: `bun run check`. After a series of code changes, run it. Fix failures before declaring the work done.

Desk app (`desk/`, Rust + GPUI): never invoke blocking native OS dialogs (`rfd`, `IFileDialog`, `MessageBox`, or any modal message loop) synchronously inside GPUI callbacks — always use GPUI's async `cx.prompt_for_paths(...)` / `cx.prompt_for_new_path(...)`. Do not use `.unwrap()`, `.expect()`, or `panic!()` in non-test `desk/` code (denied via `desk/Cargo.toml` Clippy lints). After `desk/` changes, run `cargo clippy --workspace --all-targets` and `cargo test --workspace` in `desk/`.
