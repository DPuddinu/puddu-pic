# PudduPics Desk

Native desktop companion (Rust + gpui). See `AGENT_HANDOFF.md` and `plans/`.

## Prerequisites (Windows)

1. Rust **MSVC** toolchain (this folder should use `stable-x86_64-pc-windows-msvc`):

```bash
rustup toolchain install stable-x86_64-pc-windows-msvc
rustup override set stable-x86_64-pc-windows-msvc
```

2. Windows SDK with `fxc.exe` (DirectX shader compiler). gpui’s build script looks for a fixed SDK path; this repo sets `GPUI_FXC_PATH` in `.cargo/config.toml`. If your SDK version differs:

```powershell
$fxc = Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\bin\*\x64\fxc.exe' |
  Sort-Object FullName -Descending |
  Select-Object -First 1 -ExpandProperty FullName
# then set GPUI_FXC_PATH in desk/.cargo/config.toml [env] to that path
```

## Run

```bash
cd desk
cargo run -p puddupic-desk
```

Release:

```bash
cargo build --release -p puddupic-desk
```

Binary (with this workspace’s target triple):  
`target/x86_64-pc-windows-msvc/release/puddupic-desk.exe`

Keys: `Ctrl+O` open · `←`/`→` or `j`/`k` · `Home`/`End` · `1`–`5` rate (same key clears) · `C` compare (`A`/`B` or `←`/`→` pick, `Esc` exit) · `Ctrl+Q` quit.

## Crates

| Crate | Role |
|---|---|
| `puddupic-core` | Scan / decode / rate / cull / compress (no gpui) |
| `puddupic-upload` | HTTP upload client stub (no codecs) |
| `puddupic-desk` | gpui UI binary |
