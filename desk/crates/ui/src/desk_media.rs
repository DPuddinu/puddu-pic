mod helpers;
mod ratings;

use std::sync::Arc;

use gpui::{Context, RenderImage, prelude::*};
use puddupic_core::{PhotoId, decode_fit, load_thumbs_parallel};

use crate::DeskRoot;
use crate::state::{
    FILMSTRIP_VISIBLE, MAX_THUMBS_IN_FLIGHT, PREVIEW_MAX_EDGE, THUMB_MAX_EDGE, THUMB_MEM_CAP,
    THUMB_PREFETCH_HALF,
};

pub(crate) use helpers::{
    decode_remote_thumb, in_visible_window, index_from_selection_snapshot, raster_to_render_image,
    snapshot_selection, visible_range,
};

type ThumbJob = (PhotoId, std::path::PathBuf, Option<std::time::SystemTime>, u64);

impl DeskRoot {
    pub(crate) fn request_compare_previews(&mut self, cx: &mut Context<Self>) {
        let folder_gen = self.state.folder_gen;
        let Some(session) = self.state.compare.as_mut() else {
            return;
        };
        session.preview_gen += 1;
        let generation = session.preview_gen;
        let id_a = session.a;
        let id_b = session.b;
        let need_a = session.preview_a.is_none();
        let need_b = session.preview_b.is_none();
        if !need_a && !need_b {
            return;
        }
        let Some(meta_a) = self.state.index.get(id_a) else {
            return;
        };
        let Some(meta_b) = self.state.index.get(id_b) else {
            return;
        };
        let path_a = need_a.then(|| meta_a.path.clone());
        let path_b = need_b.then(|| meta_b.path.clone());

        cx.spawn(async move |this, cx| {
            let (decoded_a, decoded_b) = cx
                .background_spawn(async move {
                    rayon::join(
                        || path_a.map(|p| decode_fit(&p, PREVIEW_MAX_EDGE)),
                        || path_b.map(|p| decode_fit(&p, PREVIEW_MAX_EDGE)),
                    )
                })
                .await;
            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                let img_a = decoded_a
                    .and_then(|r| r.ok())
                    .and_then(raster_to_render_image);
                let img_b = decoded_b
                    .and_then(|r| r.ok())
                    .and_then(raster_to_render_image);
                if let Some(ref img) = img_a {
                    this.state.insert_preview(id_a, img.clone());
                }
                if let Some(ref img) = img_b {
                    this.state.insert_preview(id_b, img.clone());
                }
                let Some(session) = this.state.compare.as_mut() else {
                    return;
                };
                if session.preview_gen != generation {
                    return;
                }
                if img_a.is_some() {
                    session.preview_a = img_a;
                }
                if img_b.is_some() {
                    session.preview_b = img_b;
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub(crate) fn request_preview(&mut self, cx: &mut Context<Self>) {
        let (id, path) = {
            let Some(meta) = self.state.visible_meta(self.state.cursor) else {
                self.state.preview = None;
                return;
            };
            (meta.id, meta.path.clone())
        };
        if let Some(cached) = self.state.touch_preview(id) {
            self.state.preview_gen += 1;
            self.state.preview = Some(cached);
            self.prefetch_neighbors(cx);
            return;
        }

        self.state.preview = None;
        self.state.preview_gen += 1;
        let generation = self.state.preview_gen;
        let folder_gen = self.state.folder_gen;

        cx.spawn(async move |this, cx| {
            let decoded = cx
                .background_spawn(async move { decode_fit(&path, PREVIEW_MAX_EDGE) })
                .await;
            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                if let Some(image) = decoded.ok().and_then(raster_to_render_image) {
                    this.state.insert_preview(id, image.clone());
                    if this.state.preview_gen == generation {
                        this.state.preview = Some(image);
                        this.prefetch_neighbors(cx);
                    }
                } else if this.state.preview_gen == generation {
                    this.state.preview = None;
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    pub(crate) fn prefetch_neighbors(&mut self, cx: &mut Context<Self>) {
        if self.state.visible.is_empty() || self.state.preview_prefetching.len() >= 2 {
            return;
        }
        let len = self.state.visible.len();
        let cursor = self.state.cursor;
        let candidates = [cursor + 1, cursor.saturating_sub(1)];
        let folder_gen = self.state.folder_gen;

        for idx in candidates {
            if self.state.preview_prefetching.len() >= 2 {
                break;
            }
            if idx >= len || idx == cursor {
                continue;
            }
            let Some(meta) = self.state.visible_meta(idx) else {
                continue;
            };
            let id = meta.id;
            if self.state.previews.contains_key(&id) || self.state.preview_prefetching.contains(&id)
            {
                continue;
            }
            let path = meta.path.clone();
            self.state.preview_prefetching.insert(id);

            cx.spawn(async move |this, cx| {
                let decoded = cx
                    .background_spawn(async move { decode_fit(&path, PREVIEW_MAX_EDGE) })
                    .await;
                this.update(cx, |this, cx| {
                    if this.state.folder_gen != folder_gen {
                        return;
                    }
                    this.state.preview_prefetching.remove(&id);
                    if let Some(image) = decoded.ok().and_then(raster_to_render_image) {
                        this.state.insert_preview(id, image);
                    }
                    this.prefetch_neighbors(cx);
                })
                .ok();
            })
            .detach();
        }
    }

    pub(crate) fn pump_thumbs(&mut self, cx: &mut Context<Self>) {
        if self.state.visible.is_empty() {
            return;
        }
        let folder_gen = self.state.folder_gen;
        let jobs = self.collect_thumb_jobs();
        if jobs.is_empty() {
            return;
        }

        cx.spawn(async move |this, cx| {
            let decoded = cx
                .background_spawn(async move { load_thumbs_parallel(jobs, THUMB_MAX_EDGE) })
                .await;
            this.update(cx, |this, cx| {
                this.apply_decoded_thumbs(folder_gen, decoded, cx);
            })
            .ok();
        })
        .detach();
    }

    fn collect_thumb_jobs(&mut self) -> Vec<ThumbJob> {
        let order = build_thumb_prefetch_order(
            self.state.cursor,
            self.state.strip_offset,
            self.state.visible.len(),
        );
        let batch_limit = thumb_batch_limit();
        let mut jobs = Vec::new();
        for idx in order {
            if self.state.thumbs_in_flight.len() + jobs.len() >= batch_limit {
                break;
            }
            let Some(meta) = self.state.visible_meta(idx) else {
                continue;
            };
            let id = meta.id;
            if self.state.thumbs.contains_key(&id)
                || self.state.thumbs_in_flight.contains(&id)
                || self.state.thumb_failed.contains(&id)
            {
                continue;
            }
            jobs.push((id, meta.path.clone(), meta.mtime, meta.size));
            self.state.thumbs_in_flight.insert(id);
        }
        jobs
    }

    fn apply_decoded_thumbs(
        &mut self,
        folder_gen: u64,
        decoded: Vec<(PhotoId, std::io::Result<puddupic_core::Raster>)>,
        cx: &mut Context<Self>,
    ) {
        if self.state.folder_gen != folder_gen {
            return;
        }
        let mut inserted = false;
        for (id, result) in decoded {
            self.state.thumbs_in_flight.remove(&id);
            match result.ok().and_then(raster_to_render_image) {
                Some(image) => {
                    self.insert_thumb(id, image);
                    inserted = true;
                }
                None => {
                    self.state.thumb_failed.insert(id);
                }
            }
        }
        if inserted {
            cx.notify();
        }
        self.pump_thumbs(cx);
    }

    pub(crate) fn insert_thumb(&mut self, id: PhotoId, image: Arc<RenderImage>) {
        if let Some(old) = self.state.thumbs.insert(id, image) {
            self.state.pending_drops.push(old);
            return;
        }
        self.state.thumb_order.push_back(id);
        let len = self.state.visible.len();
        let strip_offset = self.state.strip_offset;
        let mut checked = 0;
        let total = self.state.thumb_order.len();
        while self.state.thumb_order.len() > THUMB_MEM_CAP && checked < total {
            checked += 1;
            if let Some(old) = self.state.thumb_order.pop_front() {
                let vis_pos = self.state.visible_pos_of(old);
                if !vis_pos
                    .is_some_and(|p| in_visible_window(p, self.state.cursor, strip_offset, len))
                {
                    if let Some(old_img) = self.state.thumbs.remove(&old) {
                        self.state.pending_drops.push(old_img);
                    }
                } else {
                    self.state.thumb_order.push_back(old);
                }
            }
        }
    }
}

pub(crate) fn thumb_batch_limit() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get().max(MAX_THUMBS_IN_FLIGHT))
        .unwrap_or(MAX_THUMBS_IN_FLIGHT)
}

fn build_thumb_prefetch_order(cursor: usize, strip_start: usize, len: usize) -> Vec<usize> {
    let strip_end = (strip_start + FILMSTRIP_VISIBLE).min(len);
    // Prioritize center-outward from cursor, then any remaining visible strip items.
    let mut order = Vec::with_capacity(THUMB_PREFETCH_HALF * 2 + FILMSTRIP_VISIBLE + 1);
    order.push(cursor);
    for d in 1..=THUMB_PREFETCH_HALF {
        if cursor + d < len {
            order.push(cursor + d);
        }
        if let Some(prev) = cursor.checked_sub(d) {
            order.push(prev);
        }
    }
    for idx in strip_start..strip_end {
        if !order.contains(&idx) {
            order.push(idx);
        }
    }
    order
}
