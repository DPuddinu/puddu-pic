use std::fs;
use std::path::Path;

use super::*;
use crate::state::PickerOutcome;
use puddupic_core::Raster;

    #[test]
    fn ui_never_uses_blocking_native_file_dialogs() {
        let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
        let cargo_toml = fs::read_to_string(manifest_dir.join("Cargo.toml")).unwrap();
        assert!(
            !cargo_toml.lines().any(|line| {
                let trimmed = line.trim_start();
                trimmed.starts_with("rfd ") || trimmed.starts_with("rfd=")
            }),
            "desk ui must not depend on rfd; use gpui cx.prompt_for_paths"
        );

        let src_dir = manifest_dir.join("src");
        let mut saw_gpui_prompt = false;
        let forbidden = [
            concat!("rfd", "::"),
            concat!("FileDialog", "::new"),
            concat!(".pick_", "folder("),
            concat!(".pick_", "files("),
            concat!(".save_", "file("),
        ];

        for entry in fs::read_dir(&src_dir).unwrap() {
            let path = entry.unwrap().path();
            if path.extension().and_then(|e| e.to_str()) != Some("rs")
                || path.file_name().and_then(|n| n.to_str()) == Some("ui_harness.rs")
            {
                continue;
            }
            let content = fs::read_to_string(&path).unwrap().replace("\r\n", "\n");
            let prod = content
                .split("#[cfg(test)]\nmod tests")
                .next()
                .unwrap_or(&content);
            if prod.contains("prompt_for_paths(") {
                saw_gpui_prompt = true;
            }
            for pattern in forbidden {
                assert!(
                    !prod.contains(pattern),
                    "found forbidden blocking dialog call `{pattern}` in {}",
                    path.display()
                );
            }
        }

        assert!(saw_gpui_prompt);
    }

    #[test]
    fn raster_to_render_image_handles_invalid_and_valid_buffers() {
        assert!(
            raster_to_render_image(Raster {
                width: 0,
                height: 0,
                bgra: Vec::new(),
            })
            .is_none()
        );
        assert!(
            raster_to_render_image(Raster {
                width: 0,
                height: 4,
                bgra: Vec::new(),
            })
            .is_none()
        );
        assert!(
            raster_to_render_image(Raster {
                width: 2,
                height: 2,
                bgra: vec![0u8; 4],
            })
            .is_none()
        );
        assert!(
            raster_to_render_image(Raster {
                width: 2,
                height: 2,
                bgra: vec![0u8; 16],
            })
            .is_some()
        );
    }

    #[test]
    fn picker_gate_deduplicates_resets_and_allows_concurrent_updates() {
        let mut state = AppState::new();
        assert!(!state.picker_open);
        assert!(state.begin_picker());
        assert!(state.picker_open);
        assert!(!state.begin_picker());

        state.selection_save_gen = state.selection_save_gen.wrapping_add(1);
        assert!(state.picker_open);

        let picked = state.finish_picker::<(), &str>(Ok(Ok(Some(vec![PathBuf::from("shoot")]))));
        assert_eq!(picked, PickerOutcome::Picked(vec![PathBuf::from("shoot")]));
        assert!(!state.picker_open);

        assert!(state.begin_picker());
        let cancelled = state.finish_picker::<(), &str>(Ok(Ok(None)));
        assert_eq!(cancelled, PickerOutcome::Cancelled);
        assert!(!state.picker_open);

        assert!(state.begin_picker());
        let empty = state.finish_picker::<(), &str>(Ok(Ok(Some(Vec::new()))));
        assert_eq!(empty, PickerOutcome::Cancelled);
        assert!(!state.picker_open);

        assert!(state.begin_picker());
        let errored = state.finish_picker::<(), &str>(Ok(Err("portal unavailable")));
        assert_eq!(
            errored,
            PickerOutcome::Error("Could not open picker: portal unavailable".to_string())
        );
        assert!(!state.picker_open);

        assert!(state.begin_picker());
        let dropped = state.finish_picker::<(), &str>(Err(()));
        assert_eq!(dropped, PickerOutcome::Cancelled);
        assert!(!state.picker_open);
    }

    #[test]
    fn crash_log_writes_and_appends_panic_reports() {
        let dir = std::env::temp_dir().join("puddupic-desk-crash-log-test");
        let _ = fs::remove_dir_all(&dir);
        let log_path = dir.join("crash.log");

        let first = format_panic_report(100, "first boom", Some(("src/main.rs", 12, 3)), "bt1");
        let second = format_panic_report(200, "second boom", None, "bt2");
        write_crash_log_to(&log_path, &first);
        write_crash_log_to(&log_path, &second);

        let contents = fs::read_to_string(&log_path).unwrap();
        assert!(contents.contains("ts=100"));
        assert!(contents.contains("location: src/main.rs:12:3"));
        assert!(contents.contains("message: first boom"));
        assert!(contents.contains("ts=200"));
        assert!(contents.contains("location: unknown"));
        assert!(contents.contains("message: second boom"));
        let _ = fs::remove_dir_all(&dir);
    }
