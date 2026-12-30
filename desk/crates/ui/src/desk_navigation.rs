mod compare;

use std::path::PathBuf;
use std::sync::atomic::Ordering;

use gpui::{Context, PathPromptOptions, prelude::*};
use puddupic_core::scan_dir;

use crate::DeskRoot;
use crate::selection_store;
use crate::state::{CompareSlot, FILMSTRIP_VISIBLE, Mode};

impl DeskRoot {
    pub(crate) fn open_folder(&mut self, cx: &mut Context<Self>) {
        self.persist_selection(cx);
        self.prompt_paths(
            PathPromptOptions {
                files: false,
                directories: true,
                multiple: false,
                prompt: Some("Open Folder".into()),
            },
            cx,
            |this, paths, cx| {
                if let Some(path) = paths.into_iter().next() {
                    this.load_folder(path, cx);
                }
            },
        );
    }

    pub(crate) fn load_folder(&mut self, path: PathBuf, cx: &mut Context<Self>) {
        self.persist_selection(cx);
        self.state.folder_gen += 1;
        let folder_gen = self.state.folder_gen;
        self.state.rating_cancel.store(true, Ordering::Relaxed);
        self.state.ratings_gen = self.state.ratings_gen.wrapping_add(1);
        self.state.status = "Scanning…".into();
        self.state.folder_label = path
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| path.display().to_string())
            .into();
        self.state.queue_all_drops();
        self.state.reset_zoom();
        self.state.rate_gen.clear();
        self.state.compare = None;
        self.state.cull = None;
        self.state.compress = None;
        self.state.visible.clear();
        cx.notify();

        cx.spawn(async move |this, cx| {
            let scanned = cx.background_spawn(async move { scan_dir(&path) }).await;
            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                match scanned {
                    Ok(index) => {
                        let count = index.len();
                        let name = index.folder_name().unwrap_or_else(|| "Folder".to_string());
                        this.state.index = index;
                        selection_store::apply(&mut this.state.index);
                        this.state.cursor = 0;
                        this.state.strip_offset = 0;
                        this.state.rebuild_visible();
                        if this.state.mode == Mode::Review {
                            this.ensure_cull_session(cx);
                        } else if this.state.mode == Mode::Compress {
                            this.ensure_compress_session();
                        }
                        this.state.folder_label = name.into();
                        this.state.status = if count == 0 {
                            "No JPEG/PNG files".into()
                        } else {
                            format!("{count} photos").into()
                        };
                        this.prefetch_all_ratings(cx);
                        this.refresh_media(cx);
                    }
                    Err(err) => {
                        this.state.status = format!("Scan failed: {err}").into();
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub(crate) fn ensure_cursor_in_strip(&mut self) {
        let len = self.state.visible.len();
        if len == 0 {
            self.state.strip_offset = 0;
            return;
        }
        let max_offset = len.saturating_sub(FILMSTRIP_VISIBLE);
        if self.state.cursor < self.state.strip_offset {
            self.state.strip_offset = self.state.cursor;
        } else if self.state.cursor >= self.state.strip_offset + FILMSTRIP_VISIBLE {
            self.state.strip_offset = (self.state.cursor + 1).saturating_sub(FILMSTRIP_VISIBLE);
        }
        self.state.strip_offset = self.state.strip_offset.min(max_offset);
    }

    pub(crate) fn select_index(
        &mut self,
        index: usize,
        reveal_in_strip: bool,
        cx: &mut Context<Self>,
    ) {
        if self.state.visible.is_empty() {
            return;
        }
        let max = self.state.visible.len() - 1;
        let clamped = index.min(max);
        if let Some(session) = self.state.compare.as_ref() {
            let slot = match session.selected {
                Some(CompareSlot::A) if !session.locked_a => CompareSlot::A,
                Some(CompareSlot::B) if !session.locked_b => CompareSlot::B,
                _ => return,
            };
            let Some(new_id) = self.state.visible_meta(clamped).map(|m| m.id) else {
                return;
            };
            let cached = self.state.touch_preview(new_id);
            if let Some(session) = self.state.compare.as_mut() {
                match slot {
                    CompareSlot::A => {
                        session.a = new_id;
                        session.preview_a = cached;
                    }
                    CompareSlot::B => {
                        session.b = new_id;
                        session.preview_b = cached;
                    }
                }
            }
            self.state.cursor = clamped;
            if reveal_in_strip {
                self.ensure_cursor_in_strip();
            }
            self.request_compare_previews(cx);
            self.pump_thumbs(cx);
            cx.notify();
            return;
        }
        self.state.cursor = clamped;
        self.state.reset_zoom();
        if reveal_in_strip {
            self.ensure_cursor_in_strip();
        }
        self.refresh_media(cx);
        cx.notify();
    }

    pub(crate) fn scroll_strip(&mut self, delta: isize, cx: &mut Context<Self>) {
        let len = self.state.visible.len();
        let max_offset = len.saturating_sub(FILMSTRIP_VISIBLE);
        let next = if delta >= 0 {
            (self.state.strip_offset + delta as usize).min(max_offset)
        } else {
            self.state.strip_offset.saturating_sub((-delta) as usize)
        };
        if next != self.state.strip_offset {
            self.state.strip_offset = next;
            self.pump_thumbs(cx);
            cx.notify();
        }
    }

    pub(crate) fn next_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            self.step_compare(1, cx);
            return;
        }
        if self.state.visible.is_empty() {
            return;
        }
        let next = (self.state.cursor + 1).min(self.state.visible.len() - 1);
        if next != self.state.cursor {
            self.select_index(next, true, cx);
        }
    }

    pub(crate) fn prev_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            self.step_compare(-1, cx);
            return;
        }
        if self.state.cursor > 0 {
            self.select_index(self.state.cursor - 1, true, cx);
        }
    }

    pub(crate) fn first_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        self.select_index(0, true, cx);
    }

    pub(crate) fn last_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        if !self.state.visible.is_empty() {
            self.select_index(self.state.visible.len() - 1, true, cx);
        }
    }

    pub(crate) fn refresh_media(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            self.request_compare_previews(cx);
        } else {
            self.request_preview(cx);
            self.request_rating(cx);
        }
        self.pump_thumbs(cx);
    }
}
