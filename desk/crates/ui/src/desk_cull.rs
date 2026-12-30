mod transfer;

use std::sync::Arc;
use std::time::Duration;

use gpui::{Context, PathPromptOptions, Pixels, Point, prelude::*};
use puddupic_core::{CullMark, default_selects_dir};

use crate::DeskRoot;
use crate::desk_media::{index_from_selection_snapshot, snapshot_selection};
use crate::selection_store;
use crate::state::{CullSession, HeaderFilter, Mode};

impl DeskRoot {
    pub(crate) fn ensure_cull_session(&mut self, cx: &mut Context<Self>) {
        if self.state.cull.is_some() {
            return;
        }
        let Some(root) = self.state.index.root() else {
            return;
        };
        let dest_dir = default_selects_dir(root);
        let dir_to_create = dest_dir.clone();
        std::thread::spawn(move || {
            let _ = std::fs::create_dir_all(&dir_to_create);
        });
        let _ = cx;
        self.state.cull = Some(CullSession {
            dest_dir,
            pass: 1,
            pool: None,
            running: None,
        });
    }

    pub(crate) fn change_cull_dest(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .cull
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        self.prompt_paths(
            PathPromptOptions {
                files: false,
                directories: true,
                multiple: false,
                prompt: Some("Select Folder".into()),
            },
            cx,
            |this, paths, cx| {
                if this
                    .state
                    .cull
                    .as_ref()
                    .is_some_and(|c| c.running.is_some())
                {
                    return;
                }
                if let Some(path) = paths.into_iter().next()
                    && let Some(session) = this.state.cull.as_mut()
                {
                    session.dest_dir = path;
                    cx.notify();
                }
            },
        );
    }

    pub(crate) fn set_header_filter(&mut self, filter: HeaderFilter, cx: &mut Context<Self>) {
        if self.state.header_filter == filter || self.state.compare.is_some() {
            return;
        }
        let current_meta = self
            .state
            .visible_meta(self.state.cursor)
            .map(|m| (m.id, m.pair));
        self.state.header_filter = filter;
        self.persist_header_filter(filter, cx);
        self.state.rebuild_visible();
        if let Some((cur_id, pair_id)) = current_meta {
            if let Some(pos) = self.state.visible_pos_of(cur_id) {
                self.state.cursor = pos;
            } else if let Some(sib_id) = pair_id {
                if let Some(pos) = self.state.visible_pos_of(sib_id) {
                    self.state.cursor = pos;
                }
            }
        }
        self.ensure_cursor_in_strip();
        self.refresh_media(cx);
        cx.notify();
    }

    pub(crate) fn toggle_pair_sync(&mut self, cx: &mut Context<Self>) {
        self.state.pair_sync = !self.state.pair_sync;
        cx.notify();
    }

    pub(crate) fn toggle_keep(&mut self, cx: &mut Context<Self>) {
        self.set_cull_mark(CullMark::Kept, cx);
    }

    pub(crate) fn set_cull_mark(&mut self, mark: CullMark, cx: &mut Context<Self>) {
        let Some((id, pair, current)) = self
            .state
            .visible_meta(self.state.cursor)
            .map(|m| (m.id, m.pair, m.cull))
        else {
            return;
        };
        let next = if current == Some(mark) {
            None
        } else {
            Some(mark)
        };
        self.state.index.set_cull(id, next);
        if self.state.pair_sync
            && let Some(sib_id) = pair
        {
            let preserve_kept_sibling = mark == CullMark::Rejected
                && next.is_none()
                && self
                    .state
                    .index
                    .get(sib_id)
                    .is_some_and(|sib| sib.cull == Some(CullMark::Kept));
            if !preserve_kept_sibling {
                self.state.index.set_cull(sib_id, next);
            }
        }
        self.refilter_strip(cx);
        self.persist_selection(cx);
        cx.notify();
    }

    pub(crate) fn refilter_strip(&mut self, cx: &mut Context<Self>) {
        if !matches!(
            self.state.header_filter,
            HeaderFilter::Kept | HeaderFilter::Unrated
        ) {
            return;
        }
        let current = self.state.visible_meta(self.state.cursor).map(|m| m.id);
        self.state.rebuild_visible();
        if let Some(id) = current {
            if let Some(pos) = self.state.visible_pos_of(id) {
                self.state.cursor = pos;
            } else {
                self.state.cursor = self
                    .state
                    .cursor
                    .min(self.state.visible.len().saturating_sub(1));
            }
        }
        self.ensure_cursor_in_strip();
        self.refresh_media(cx);
    }

    pub(crate) fn select_all(&mut self, cx: &mut Context<Self>) {
        if self.state.mode == Mode::Galleries {
            if let Some(open) = self.state.galleries.open.as_ref() {
                self.state.galleries.selected =
                    Arc::new(open.photos.iter().map(|photo| photo.id.clone()).collect());
                cx.notify();
            }
            return;
        }
        let mut targets = Vec::with_capacity(self.state.visible.len());
        for &raw_idx in &self.state.visible {
            if let Some(meta) = self.state.index.get_index(raw_idx) {
                targets.push((meta.id, meta.pair));
            }
        }
        for (id, pair) in targets {
            self.state.index.set_cull(id, Some(CullMark::Kept));
            if self.state.pair_sync {
                if let Some(sib_id) = pair {
                    self.state.index.set_cull(sib_id, Some(CullMark::Kept));
                }
            }
        }
        self.refilter_strip(cx);
        self.persist_selection(cx);
        cx.notify();
    }

    pub(crate) fn deselect_all(&mut self, cx: &mut Context<Self>) {
        if self.state.mode == Mode::Galleries {
            self.state.galleries.selected_mut().clear();
            cx.notify();
        }
    }

    pub(crate) fn zoom_at(&mut self, zoom_in: bool, cx: &mut Context<Self>) {
        let next = if zoom_in {
            (self.state.zoom * 1.2).min(8.0)
        } else {
            (self.state.zoom / 1.2).max(1.0)
        };
        if next <= 1.02 {
            self.state.reset_zoom();
        } else {
            let ratio = next / self.state.zoom;
            self.state.zoom = next;
            self.state.pan_x *= ratio;
            self.state.pan_y *= ratio;
        }
        cx.notify();
    }

    pub(crate) fn start_pan(&mut self, pos: Point<Pixels>, cx: &mut Context<Self>) {
        if self.state.zoom > 1.0 {
            self.state.dragging = true;
            self.state.drag_last = Some(pos);
            cx.notify();
        }
    }

    pub(crate) fn move_pan(&mut self, pos: Point<Pixels>, cx: &mut Context<Self>) {
        if !self.state.dragging || self.state.zoom <= 1.0 {
            return;
        }
        if let Some(last) = self.state.drag_last {
            self.state.pan_x += f32::from(pos.x - last.x);
            self.state.pan_y += f32::from(pos.y - last.y);
            self.state.drag_last = Some(pos);
            cx.notify();
        }
    }

    pub(crate) fn end_pan(&mut self, cx: &mut Context<Self>) {
        if self.state.dragging {
            self.state.dragging = false;
            self.state.drag_last = None;
            cx.notify();
        }
    }

    pub(crate) fn persist_selection(&mut self, cx: &mut Context<Self>) {
        self.state.selection_save_gen = self.state.selection_save_gen.wrapping_add(1);
        let save_gen = self.state.selection_save_gen;
        let snapshot = snapshot_selection(&self.state.index);
        cx.spawn(async move |this, cx| {
            cx.background_executor()
                .timer(Duration::from_millis(200))
                .await;
            let still_current = this
                .update(cx, |this, _| this.state.selection_save_gen == save_gen)
                .unwrap_or(false);
            if still_current {
                let index = index_from_selection_snapshot(snapshot);
                let _ = cx
                    .background_spawn(async move { selection_store::save_index(&index) })
                    .await;
            }
        })
        .detach();
    }
}
