#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, LazyLock};
use std::time::Duration;

use gpui::{
    App, Application, Bounds, Context, FocusHandle, Focusable, KeyBinding, MouseButton,
    MouseDownEvent, MouseMoveEvent, MouseUpEvent, ObjectFit, Pixels, Point, RenderImage,
    ScrollWheelEvent, SharedString, TitlebarOptions, Window, WindowBounds, WindowOptions, actions,
    div, img, prelude::*, px, relative, rgb, size,
};
use image::{Frame, RgbaImage};
use puddupic_core::{
    CompressOptions, CompressProgress, CullMark, PhotoId, PhotoIndex, PhotoKind, Raster,
    ViewFilter, compress_many, copy_many, decode_fit, default_compressed_dir,
    default_selects_dir, load_thumb, move_many, read_rating, scan_dir, write_rating,
};
use smallvec::smallvec;

actions!(
    desk,
    [
        Quit,
        OpenFolder,
        NextPhoto,
        PrevPhoto,
        FirstPhoto,
        LastPhoto,
        Rate1,
        Rate2,
        Rate3,
        Rate4,
        Rate5,
        ToggleKeep,
        SelectAll,
        DeselectAll,
        ToggleCompare,
        ExitCompare
    ]
);

const PREVIEW_MAX_EDGE: u32 = 4096;
const PREVIEW_CACHE_CAP: usize = 5;
const THUMB_MAX_EDGE: u32 = 160;
const FILMSTRIP_VISIBLE: usize = 16;
const THUMB_PREFETCH_HALF: usize = 16;
const MAX_THUMBS_IN_FLIGHT: usize = 4;
const THUMB_MEM_CAP: usize = 96;
const THUMB_W: f32 = 96.0;
const THUMB_H: f32 = 72.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mode {
    Review,
    Scrematura,
    Compress,
}

impl Mode {
    fn label(self) -> &'static str {
        match self {
            Self::Review => "Review",
            Self::Scrematura => "Cull",
            Self::Compress => "Compress",
        }
    }

    fn all() -> [Mode; 3] {
        [
            Self::Review,
            Self::Scrematura,
            Self::Compress,
        ]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CompareSlot {
    A,
    B,
}

struct CompareSession {
    a: PhotoId,
    b: PhotoId,
    locked_a: bool,
    locked_b: bool,
    selected: Option<CompareSlot>,
    preview_a: Option<Arc<RenderImage>>,
    preview_b: Option<Arc<RenderImage>>,
    preview_gen: u64,
}

struct CullRunState {
    is_move: bool,
    done: Arc<AtomicUsize>,
    total: usize,
    cancel: Arc<AtomicBool>,
}

struct CullSession {
    dest_dir: PathBuf,
    pass: u32,
    pool: Option<HashSet<PhotoId>>,
    running: Option<CullRunState>,
}

struct CompressRunState {
    done: Arc<AtomicUsize>,
    total: usize,
    cancel: Arc<AtomicBool>,
}

struct CompressSession {
    quality: u8,
    max_long_edge: u32,
    kept_only: bool,
    dest_dir: PathBuf,
    running: Option<CompressRunState>,
}

struct AppState {
    mode: Mode,
    index: PhotoIndex,
    visible: Vec<usize>,
    cursor: usize,
    strip_offset: usize,
    status: SharedString,
    folder_gen: u64,
    preview: Option<Arc<RenderImage>>,
    preview_gen: u64,
    previews: HashMap<PhotoId, Arc<RenderImage>>,
    preview_order: VecDeque<PhotoId>,
    preview_prefetching: HashSet<PhotoId>,
    thumbs: HashMap<PhotoId, Arc<RenderImage>>,
    thumb_order: VecDeque<PhotoId>,
    thumbs_in_flight: HashSet<PhotoId>,
    thumb_failed: HashSet<PhotoId>,
    pending_drops: Vec<Arc<RenderImage>>,
    folder_label: SharedString,
    rate_gen: HashMap<PhotoId, u64>,
    compare: Option<CompareSession>,
    cull: Option<CullSession>,
    compress: Option<CompressSession>,
    view_filter: ViewFilter,
    pair_sync: bool,
    zoom: f32,
    pan_x: f32,
    pan_y: f32,
    dragging: bool,
    drag_last: Option<Point<Pixels>>,
}

impl AppState {
    fn new() -> Self {
        Self {
            mode: Mode::Review,
            index: PhotoIndex::new(),
            visible: Vec::new(),
            cursor: 0,
            strip_offset: 0,
            status: "No folder open".into(),
            folder_gen: 0,
            preview: None,
            preview_gen: 0,
            previews: HashMap::new(),
            preview_order: VecDeque::new(),
            preview_prefetching: HashSet::new(),
            thumbs: HashMap::new(),
            thumb_order: VecDeque::new(),
            thumbs_in_flight: HashSet::new(),
            thumb_failed: HashSet::new(),
            pending_drops: Vec::new(),
            folder_label: "Open a folder…".into(),
            rate_gen: HashMap::new(),
            compare: None,
            cull: None,
            compress: None,
            view_filter: ViewFilter::Both,
            pair_sync: true,
            zoom: 1.0,
            pan_x: 0.0,
            pan_y: 0.0,
            dragging: false,
            drag_last: None,
        }
    }

    fn reset_zoom(&mut self) {
        self.zoom = 1.0;
        self.pan_x = 0.0;
        self.pan_y = 0.0;
        self.dragging = false;
        self.drag_last = None;
    }

    fn rebuild_visible(&mut self) {
        let pool = self.cull.as_ref().and_then(|c| c.pool.as_ref());
        let filter = self.view_filter;
        self.visible = (0..self.index.len())
            .filter(|&i| {
                self.index.get_index(i).is_some_and(|m| {
                    filter.matches(m.kind) && pool.is_none_or(|set| set.contains(&m.id))
                })
            })
            .collect();
        if self.visible.is_empty() {
            self.cursor = 0;
            self.strip_offset = 0;
        } else {
            self.cursor = self.cursor.min(self.visible.len() - 1);
            let max_off = self.visible.len().saturating_sub(FILMSTRIP_VISIBLE);
            self.strip_offset = self.strip_offset.min(max_off);
        }
    }

    fn visible_meta(&self, vis_pos: usize) -> Option<&puddupic_core::PhotoMeta> {
        let raw_idx = *self.visible.get(vis_pos)?;
        self.index.get_index(raw_idx)
    }

    fn visible_pos_of(&self, id: PhotoId) -> Option<usize> {
        let raw_idx = self.index.position_of(id)?;
        self.visible.binary_search(&raw_idx).ok()
    }

    fn queue_all_drops(&mut self) {
        if let Some(img) = self.preview.take() {
            self.pending_drops.push(img);
        }
        for (_, img) in self.previews.drain() {
            self.pending_drops.push(img);
        }
        self.preview_order.clear();
        self.preview_prefetching.clear();
        for (_, img) in self.thumbs.drain() {
            self.pending_drops.push(img);
        }
        self.thumb_order.clear();
        self.thumbs_in_flight.clear();
        self.thumb_failed.clear();
    }

    fn touch_preview(&mut self, id: PhotoId) -> Option<Arc<RenderImage>> {
        let img = self.previews.get(&id).cloned()?;
        if let Some(pos) = self.preview_order.iter().position(|&x| x == id) {
            self.preview_order.remove(pos);
        }
        self.preview_order.push_back(id);
        Some(img)
    }

    fn insert_preview(&mut self, id: PhotoId, image: Arc<RenderImage>) {
        if let Some(old) = self.previews.insert(id, image) {
            self.pending_drops.push(old);
        }
        if let Some(pos) = self.preview_order.iter().position(|&x| x == id) {
            self.preview_order.remove(pos);
        }
        self.preview_order.push_back(id);
        while self.preview_order.len() > PREVIEW_CACHE_CAP {
            if let Some(old_id) = self.preview_order.pop_front() {
                if let Some(old_img) = self.previews.remove(&old_id) {
                    self.pending_drops.push(old_img);
                }
            }
        }
    }
}

struct DeskRoot {
    state: AppState,
    focus_handle: FocusHandle,
}

impl DeskRoot {
    fn new(cx: &mut Context<Self>) -> Self {
        Self {
            state: AppState::new(),
            focus_handle: cx.focus_handle(),
        }
    }

    fn set_mode(&mut self, mode: Mode, cx: &mut Context<Self>) {
        self.state.mode = mode;
        if mode == Mode::Scrematura {
            self.ensure_cull_session(cx);
        } else if mode == Mode::Compress {
            self.ensure_compress_session();
        }
        cx.notify();
    }

    fn ensure_compress_session(&mut self) {
        if self.state.compress.is_some() {
            return;
        }
        let Some(root) = self.state.index.root() else {
            return;
        };
        let has_kept = self.state.index.kept_count() > 0;
        self.state.compress = Some(CompressSession {
            quality: 85,
            max_long_edge: 2048,
            kept_only: has_kept,
            dest_dir: default_compressed_dir(root),
            running: None,
        });
    }

    fn set_compress_quality(&mut self, quality: u8, cx: &mut Context<Self>) {
        if let Some(s) = self.state.compress.as_mut() {
            if s.running.is_none() {
                s.quality = quality;
                cx.notify();
            }
        }
    }

    fn set_compress_edge(&mut self, max_long_edge: u32, cx: &mut Context<Self>) {
        if let Some(s) = self.state.compress.as_mut() {
            if s.running.is_none() {
                s.max_long_edge = max_long_edge;
                cx.notify();
            }
        }
    }

    fn toggle_compress_kept_only(&mut self, cx: &mut Context<Self>) {
        if let Some(s) = self.state.compress.as_mut() {
            if s.running.is_none() {
                s.kept_only = !s.kept_only;
                cx.notify();
            }
        }
    }

    fn change_compress_dest(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .compress
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        let Some(path) = rfd::FileDialog::new().pick_folder() else {
            return;
        };
        if let Some(s) = self.state.compress.as_mut() {
            s.dest_dir = path;
        }
        cx.notify();
    }

    fn start_compress(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .compress
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        let Some((quality, max_long_edge, kept_only, dest_dir)) = self
            .state
            .compress
            .as_ref()
            .map(|c| (c.quality, c.max_long_edge, c.kept_only, c.dest_dir.clone()))
        else {
            return;
        };

        let use_kept = kept_only && self.state.index.kept_count() > 0;
        let jobs: Vec<PathBuf> = self
            .state
            .visible
            .iter()
            .filter_map(|&raw_idx| self.state.index.get_index(raw_idx))
            .filter(|m| matches!(m.kind, PhotoKind::Jpeg | PhotoKind::Png))
            .filter(|m| !use_kept || m.cull == Some(CullMark::Kept))
            .map(|m| m.path.clone())
            .collect();

        if jobs.is_empty() {
            self.state.status = "No JPEG/PNG files to compress".into();
            cx.notify();
            return;
        }

        let total = jobs.len();
        let done = Arc::new(AtomicUsize::new(0));
        let cancel = Arc::new(AtomicBool::new(false));
        let folder_gen = self.state.folder_gen;

        if let Some(s) = self.state.compress.as_mut() {
            s.running = Some(CompressRunState {
                done: Arc::clone(&done),
                total,
                cancel: Arc::clone(&cancel),
            });
        }
        self.state.status = format!("Compressing 0/{total}…").into();
        cx.notify();

        let done_poll = Arc::clone(&done);
        cx.spawn(async move |this, cx| {
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(60))
                    .await;
                let cont = this
                    .update(cx, |this, cx| {
                        if this.state.folder_gen != folder_gen {
                            return false;
                        }
                        let Some(run) = this
                            .state
                            .compress
                            .as_ref()
                            .and_then(|c| c.running.as_ref())
                        else {
                            return false;
                        };
                        let d = done_poll.load(Ordering::Relaxed);
                        this.state.status = format!("Compressing {d}/{}…", run.total).into();
                        cx.notify();
                        true
                    })
                    .unwrap_or(false);
                if !cont {
                    break;
                }
            }
        })
        .detach();

        cx.spawn(async move |this, cx| {
            let opts = CompressOptions {
                quality,
                max_long_edge,
                dest_dir,
            };
            let result = cx
                .background_spawn(async move {
                    compress_many(jobs, &opts, &cancel, |p: CompressProgress| {
                        done.store(p.done, Ordering::Relaxed);
                    })
                })
                .await;

            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                if let Some(s) = this.state.compress.as_mut() {
                    s.running = None;
                }
                match result {
                    Ok(out) => {
                        let mb_in = out.bytes_in as f64 / (1024.0 * 1024.0);
                        let mb_out = out.bytes_out as f64 / (1024.0 * 1024.0);
                        this.state.status = if out.cancelled {
                            format!("Compressed {} (cancelled)", out.succeeded).into()
                        } else if !out.errors.is_empty() {
                            format!(
                                "Compressed {} ({} errors) · {:.1}→{:.1} MB",
                                out.succeeded,
                                out.errors.len(),
                                mb_in,
                                mb_out
                            )
                            .into()
                        } else {
                            format!(
                                "Compressed {} · {:.1}→{:.1} MB",
                                out.succeeded, mb_in, mb_out
                            )
                            .into()
                        };
                    }
                    Err(err) => {
                        this.state.status = format!("Compress failed: {err}").into();
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn cancel_compress(&mut self, cx: &mut Context<Self>) {
        if let Some(run) = self
            .state
            .compress
            .as_ref()
            .and_then(|c| c.running.as_ref())
        {
            run.cancel.store(true, Ordering::Relaxed);
            self.state.status = "Cancelling…".into();
            cx.notify();
        }
    }

    fn ensure_cull_session(&mut self, cx: &mut Context<Self>) {
        if self.state.cull.is_some() {
            return;
        }
        let Some(root) = self.state.index.root() else {
            return;
        };
        let dest_dir = default_selects_dir(root);
        let dir_to_create = dest_dir.clone();
        cx.background_spawn(async move {
            let _ = std::fs::create_dir_all(&dir_to_create);
        })
        .detach();
        self.state.cull = Some(CullSession {
            dest_dir,
            pass: 1,
            pool: None,
            running: None,
        });
    }

    fn change_cull_dest(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .cull
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        let Some(path) = rfd::FileDialog::new().pick_folder() else {
            return;
        };
        if let Some(session) = self.state.cull.as_mut() {
            session.dest_dir = path;
        }
        cx.notify();
    }

    fn set_view_filter(&mut self, filter: ViewFilter, cx: &mut Context<Self>) {
        if self.state.view_filter == filter || self.state.compare.is_some() {
            return;
        }
        let current_meta = self
            .state
            .visible_meta(self.state.cursor)
            .map(|m| (m.id, m.pair));
        self.state.view_filter = filter;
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

    fn toggle_pair_sync(&mut self, cx: &mut Context<Self>) {
        self.state.pair_sync = !self.state.pair_sync;
        cx.notify();
    }

    fn toggle_keep(&mut self, cx: &mut Context<Self>) {
        let Some((id, pair)) = self
            .state
            .visible_meta(self.state.cursor)
            .map(|m| (m.id, m.pair))
        else {
            return;
        };
        let next = self.state.index.toggle_keep(id);
        if self.state.pair_sync {
            if let Some(sib_id) = pair {
                self.state.index.set_cull(sib_id, next);
            }
        }
        cx.notify();
    }

    fn select_all(&mut self, cx: &mut Context<Self>) {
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
        cx.notify();
    }

    fn deselect_all(&mut self, cx: &mut Context<Self>) {
        let mut targets = Vec::with_capacity(self.state.visible.len());
        for &raw_idx in &self.state.visible {
            if let Some(meta) = self.state.index.get_index(raw_idx) {
                targets.push((meta.id, meta.pair));
            }
        }
        for (id, pair) in targets {
            self.state.index.set_cull(id, None);
            if self.state.pair_sync {
                if let Some(sib_id) = pair {
                    self.state.index.set_cull(sib_id, None);
                }
            }
        }
        cx.notify();
    }

    fn zoom_at(&mut self, zoom_in: bool, cx: &mut Context<Self>) {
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

    fn start_pan(&mut self, pos: Point<Pixels>, cx: &mut Context<Self>) {
        if self.state.zoom > 1.0 {
            self.state.dragging = true;
            self.state.drag_last = Some(pos);
            cx.notify();
        }
    }

    fn move_pan(&mut self, pos: Point<Pixels>, cx: &mut Context<Self>) {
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

    fn end_pan(&mut self, cx: &mut Context<Self>) {
        if self.state.dragging {
            self.state.dragging = false;
            self.state.drag_last = None;
            cx.notify();
        }
    }

    fn refine_cull_pass(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .cull
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        let kept_ids: HashSet<PhotoId> = self
            .state
            .index
            .kept_jobs()
            .into_iter()
            .map(|(id, _)| id)
            .collect();
        self.state.index.clear_cull_marks();
        if let Some(session) = self.state.cull.as_mut() {
            session.pass += 1;
            if !kept_ids.is_empty() {
                session.pool = Some(kept_ids);
            }
        }
        self.state.cursor = 0;
        self.state.strip_offset = 0;
        self.state.rebuild_visible();
        self.state.status = format!(
            "Pass {} · {} photos",
            self.state.cull.as_ref().map_or(1, |c| c.pass),
            self.state.visible.len()
        )
        .into();
        self.refresh_media(cx);
        cx.notify();
    }

    fn reset_cull_pool(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .cull
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        if let Some(session) = self.state.cull.as_mut() {
            session.pool = None;
        }
        self.state.cursor = 0;
        self.state.strip_offset = 0;
        self.state.rebuild_visible();
        self.refresh_media(cx);
        cx.notify();
    }

    fn start_cull_transfer(&mut self, is_move: bool, cx: &mut Context<Self>) {
        if self
            .state
            .cull
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        let Some(dest_dir) = self.state.cull.as_ref().map(|c| c.dest_dir.clone()) else {
            return;
        };
        let jobs = self
            .state
            .index
            .kept_jobs_with_pairs(self.state.pair_sync);
        if jobs.is_empty() {
            self.state.status = "No kept photos (Space to mark)".into();
            cx.notify();
            return;
        }

        let total = jobs.len();
        let done = Arc::new(AtomicUsize::new(0));
        let cancel = Arc::new(AtomicBool::new(false));
        let folder_gen = self.state.folder_gen;

        if let Some(session) = self.state.cull.as_mut() {
            session.running = Some(CullRunState {
                is_move,
                done: Arc::clone(&done),
                total,
                cancel: Arc::clone(&cancel),
            });
        }
        self.state.status = if is_move {
            format!("Moving 0/{total}…").into()
        } else {
            format!("Copying 0/{total}…").into()
        };
        cx.notify();

        let done_poll = Arc::clone(&done);
        cx.spawn(async move |this, cx| {
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(60))
                    .await;
                let cont = this
                    .update(cx, |this, cx| {
                        if this.state.folder_gen != folder_gen {
                            return false;
                        }
                        let Some(run) = this.state.cull.as_ref().and_then(|c| c.running.as_ref())
                        else {
                            return false;
                        };
                        let d = done_poll.load(Ordering::Relaxed);
                        this.state.status = if run.is_move {
                            format!("Moving {d}/{}…", run.total).into()
                        } else {
                            format!("Copying {d}/{}…", run.total).into()
                        };
                        cx.notify();
                        true
                    })
                    .unwrap_or(false);
                if !cont {
                    break;
                }
            }
        })
        .detach();

        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let on_progress = |p: puddupic_core::CullProgress| {
                        done.store(p.done, Ordering::Relaxed);
                    };
                    if is_move {
                        move_many(jobs, &dest_dir, &cancel, on_progress)
                    } else {
                        copy_many(jobs, &dest_dir, &cancel, on_progress)
                    }
                })
                .await;

            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                if let Some(session) = this.state.cull.as_mut() {
                    session.running = None;
                }
                match result {
                    Ok(outcome) => {
                        let count = outcome.succeeded_ids.len();
                        let err_count = outcome.errors.len();
                        if is_move && !outcome.succeeded_ids.is_empty() {
                            for id in &outcome.succeeded_ids {
                                if let Some(img) = this.state.thumbs.remove(id) {
                                    this.state.pending_drops.push(img);
                                }
                                if let Some(img) = this.state.previews.remove(id) {
                                    this.state.pending_drops.push(img);
                                }
                            }
                            if let Some(pool) =
                                this.state.cull.as_mut().and_then(|c| c.pool.as_mut())
                            {
                                for id in &outcome.succeeded_ids {
                                    pool.remove(id);
                                }
                            }
                            this.state.index.remove_ids(&outcome.succeeded_ids);
                            this.state.rebuild_visible();
                            this.refresh_media(cx);
                        }
                        let verb = if is_move { "Moved" } else { "Copied" };
                        this.state.status = if outcome.cancelled {
                            format!("{verb} {count} (cancelled)").into()
                        } else if err_count > 0 {
                            format!("{verb} {count}, {err_count} errors").into()
                        } else {
                            format!("{verb} {count} photos").into()
                        };
                    }
                    Err(err) => {
                        this.state.status = format!("Transfer failed: {err}").into();
                    }
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn cancel_cull_transfer(&mut self, cx: &mut Context<Self>) {
        if let Some(run) = self.state.cull.as_ref().and_then(|c| c.running.as_ref()) {
            run.cancel.store(true, Ordering::Relaxed);
            self.state.status = "Cancelling…".into();
            cx.notify();
        }
    }

    fn open_folder(&mut self, cx: &mut Context<Self>) {
        let Some(path) = rfd::FileDialog::new().pick_folder() else {
            return;
        };
        self.state.folder_gen += 1;
        let folder_gen = self.state.folder_gen;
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
            let scanned = cx
                .background_spawn(async move { scan_dir(&path) })
                .await;
            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                match scanned {
                    Ok(index) => {
                        let count = index.len();
                        let name = index
                            .folder_name()
                            .unwrap_or_else(|| "Folder".to_string());
                        this.state.index = index;
                        this.state.cursor = 0;
                        this.state.strip_offset = 0;
                        this.state.rebuild_visible();
                        if this.state.mode == Mode::Scrematura {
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

    fn ensure_cursor_in_strip(&mut self) {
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

    fn select_index(&mut self, index: usize, reveal_in_strip: bool, cx: &mut Context<Self>) {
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

    fn scroll_strip(&mut self, delta: isize, cx: &mut Context<Self>) {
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

    fn step_compare(&mut self, delta: isize, cx: &mut Context<Self>) {
        let len = self.state.visible.len();
        if len == 0 {
            return;
        }
        let Some((id_a_cur, id_b_cur, locked_a, locked_b)) = self
            .state
            .compare
            .as_ref()
            .map(|s| (s.a, s.b, s.locked_a, s.locked_b))
        else {
            return;
        };
        if locked_a && locked_b {
            return;
        }
        let cur_a = self.state.visible_pos_of(id_a_cur).unwrap_or(0) as isize;
        let cur_b = self.state.visible_pos_of(id_b_cur).unwrap_or(0) as isize;
        let max_idx = (len - 1) as isize;

        let next_a = if locked_a {
            cur_a
        } else {
            (cur_a + delta).clamp(0, max_idx)
        };
        let next_b = if locked_b {
            cur_b
        } else {
            (cur_b + delta).clamp(0, max_idx)
        };

        let Some(id_a) = self.state.visible_meta(next_a as usize).map(|m| m.id) else {
            return;
        };
        let Some(id_b) = self.state.visible_meta(next_b as usize).map(|m| m.id) else {
            return;
        };
        let preview_a = self.state.touch_preview(id_a);
        let preview_b = self.state.touch_preview(id_b);

        if let Some(session) = self.state.compare.as_mut() {
            if session.a == id_a && session.b == id_b {
                return;
            }
            session.a = id_a;
            session.b = id_b;
            session.preview_a = preview_a;
            session.preview_b = preview_b;
        }
        self.state.cursor = if !locked_a {
            next_a as usize
        } else {
            next_b as usize
        };
        self.ensure_cursor_in_strip();
        self.request_compare_previews(cx);
        self.pump_thumbs(cx);
        cx.notify();
    }

    fn next_photo(&mut self, cx: &mut Context<Self>) {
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

    fn prev_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            self.step_compare(-1, cx);
            return;
        }
        if self.state.cursor > 0 {
            self.select_index(self.state.cursor - 1, true, cx);
        }
    }

    fn first_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        self.select_index(0, true, cx);
    }

    fn last_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        if !self.state.visible.is_empty() {
            self.select_index(self.state.visible.len() - 1, true, cx);
        }
    }

    fn refresh_media(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            self.request_compare_previews(cx);
        } else {
            self.request_preview(cx);
            self.request_rating(cx);
        }
        self.pump_thumbs(cx);
    }

    fn toggle_compare(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            self.exit_compare(cx);
            return;
        }
        if self.state.visible.len() < 2 {
            self.state.status = "Need at least 2 photos to compare".into();
            cx.notify();
            return;
        }
        let a = self.state.cursor.min(self.state.visible.len() - 2);
        let b = a + 1;
        self.start_compare(a, b, cx);
    }

    fn exit_compare(&mut self, cx: &mut Context<Self>) {
        if let Some(session) = self.state.compare.take() {
            self.state.cursor = self.state.visible_pos_of(session.a).unwrap_or(0);
        }
        self.state.status = format!("{} photos", self.state.visible.len()).into();
        self.refresh_media(cx);
        cx.notify();
    }

    fn start_compare(&mut self, a: usize, b: usize, cx: &mut Context<Self>) {
        let Some(id_a) = self.state.visible_meta(a).map(|m| m.id) else {
            return;
        };
        let Some(id_b) = self.state.visible_meta(b).map(|m| m.id) else {
            return;
        };
        self.state.cursor = a;
        self.state.reset_zoom();
        self.ensure_cursor_in_strip();
        self.state.compare = Some(CompareSession {
            a: id_a,
            b: id_b,
            locked_a: false,
            locked_b: false,
            selected: None,
            preview_a: self.state.touch_preview(id_a),
            preview_b: self.state.touch_preview(id_b),
            preview_gen: 0,
        });
        self.state.status = "Compare · click pane + thumb · lock · ←/→ · Esc".into();
        self.request_compare_previews(cx);
        self.pump_thumbs(cx);
        cx.notify();
    }

    fn select_compare_slot(&mut self, slot: CompareSlot, cx: &mut Context<Self>) {
        let Some(session) = self.state.compare.as_mut() else {
            return;
        };
        let locked = match slot {
            CompareSlot::A => session.locked_a,
            CompareSlot::B => session.locked_b,
        };
        if locked {
            return;
        }
        session.selected = if session.selected == Some(slot) {
            None
        } else {
            Some(slot)
        };
        cx.notify();
    }

    fn toggle_compare_lock(&mut self, slot: CompareSlot, cx: &mut Context<Self>) {
        let Some(session) = self.state.compare.as_mut() else {
            return;
        };
        match slot {
            CompareSlot::A => {
                session.locked_a = !session.locked_a;
                if session.locked_a && session.selected == Some(CompareSlot::A) {
                    session.selected = None;
                }
            }
            CompareSlot::B => {
                session.locked_b = !session.locked_b;
                if session.locked_b && session.selected == Some(CompareSlot::B) {
                    session.selected = None;
                }
            }
        }
        cx.notify();
    }

    fn request_compare_previews(&mut self, cx: &mut Context<Self>) {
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
                let img_a = decoded_a.and_then(|r| r.ok()).map(raster_to_render_image);
                let img_b = decoded_b.and_then(|r| r.ok()).map(raster_to_render_image);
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

    fn rate_current(&mut self, stars: u8, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        let folder_gen = self.state.folder_gen;
        let Some(&raw_idx) = self.state.visible.get(self.state.cursor) else {
            return;
        };
        let Some((id, path, kind, pair, next)) = self.state.index.get_index_mut(raw_idx).map(|meta| {
            let next = if meta.rating == Some(stars) {
                None
            } else {
                Some(stars)
            };
            meta.rating = next;
            meta.rating_loaded = true;
            (meta.id, meta.path.clone(), meta.kind, meta.pair, next)
        }) else {
            return;
        };

        let mut writes = vec![(id, path, kind)];
        if self.state.pair_sync {
            if let Some(sib_id) = pair {
                if let Some(sib) = self.state.index.get_mut(sib_id) {
                    sib.rating = next;
                    sib.rating_loaded = true;
                    writes.push((sib.id, sib.path.clone(), sib.kind));
                }
            }
        }

        let mut tokens = Vec::with_capacity(writes.len());
        for (wid, wpath, wkind) in writes {
            let gen_entry = self.state.rate_gen.entry(wid).or_insert(0);
            *gen_entry += 1;
            tokens.push((wid, wpath, wkind, *gen_entry));
        }
        cx.notify();

        for (wid, wpath, wkind, generation) in tokens {
            cx.spawn(async move |this, cx| {
                let result = cx
                    .background_spawn(async move { write_rating(&wpath, wkind, next) })
                    .await;
                this.update(cx, |this, cx| {
                    if this.state.folder_gen != folder_gen {
                        return;
                    }
                    if this.state.rate_gen.get(&wid).copied() != Some(generation) {
                        return;
                    }
                    if let Err(err) = result {
                        this.state.status = format!("Rating save failed: {err}").into();
                        cx.notify();
                    }
                })
                .ok();
            })
            .detach();
        }
    }

    fn request_rating(&mut self, cx: &mut Context<Self>) {
        let folder_gen = self.state.folder_gen;
        let Some(meta) = self.state.visible_meta(self.state.cursor) else {
            return;
        };
        if meta.rating_loaded {
            return;
        }
        let id = meta.id;
        let path = meta.path.clone();
        cx.spawn(async move |this, cx| {
            let rating = cx
                .background_spawn(async move { read_rating(&path) })
                .await;
            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                if this.state.index.get(id).is_some_and(|m| m.rating_loaded) {
                    return;
                }
                match rating {
                    Ok(value) => this.state.index.set_rating(id, value),
                    Err(_) => this.state.index.set_rating(id, None),
                }
                cx.notify();
            })
            .ok();
        })
        .detach();
    }

    fn request_preview(&mut self, cx: &mut Context<Self>) {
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
                if let Ok(raster) = decoded {
                    let image = raster_to_render_image(raster);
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

    fn prefetch_neighbors(&mut self, cx: &mut Context<Self>) {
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
            if self.state.previews.contains_key(&id)
                || self.state.preview_prefetching.contains(&id)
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
                    if let Ok(raster) = decoded {
                        this.state.insert_preview(id, raster_to_render_image(raster));
                    }
                    this.prefetch_neighbors(cx);
                })
                .ok();
            })
            .detach();
        }
    }

    fn pump_thumbs(&mut self, cx: &mut Context<Self>) {
        let len = self.state.visible.len();
        if len == 0 {
            return;
        }
        let folder_gen = self.state.folder_gen;
        let cursor = self.state.cursor;
        let strip_start = self.state.strip_offset;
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

        for idx in order {
            if self.state.thumbs_in_flight.len() >= MAX_THUMBS_IN_FLIGHT {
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
            let path = meta.path.clone();
            let mtime = meta.mtime;
            let size = meta.size;
            self.state.thumbs_in_flight.insert(id);

            cx.spawn(async move |this, cx| {
                let decoded = cx
                    .background_spawn(async move { load_thumb(&path, mtime, size, THUMB_MAX_EDGE) })
                    .await;
                this.update(cx, |this, cx| {
                    if this.state.folder_gen != folder_gen {
                        return;
                    }
                    this.state.thumbs_in_flight.remove(&id);
                    match decoded {
                        Ok(raster) => {
                            this.insert_thumb(id, raster_to_render_image(raster));
                            cx.notify();
                        }
                        Err(_) => {
                            this.state.thumb_failed.insert(id);
                        }
                    }
                    this.pump_thumbs(cx);
                })
                .ok();
            })
            .detach();
        }
    }

    fn insert_thumb(&mut self, id: PhotoId, image: Arc<RenderImage>) {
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
                if !vis_pos.is_some_and(|p| in_visible_window(p, self.state.cursor, strip_offset, len)) {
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

impl Focusable for DeskRoot {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus_handle.clone()
    }
}

impl Render for DeskRoot {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        for dropped in self.state.pending_drops.drain(..) {
            let _ = window.drop_image(dropped);
        }

        let mode = self.state.mode;
        let status = self.state.status.clone();
        let photo_count = self.state.visible.len();
        let cursor = self.state.cursor;
        let preview = self.state.preview.clone();
        let folder_label = self.state.folder_label.clone();
        let comparing = self.state.compare.is_some();
        let compare_a = self.state.compare.as_ref().map(|s| s.a);
        let compare_b = self.state.compare.as_ref().map(|s| s.b);
        let locked_a = self.state.compare.as_ref().is_some_and(|s| s.locked_a);
        let locked_b = self.state.compare.as_ref().is_some_and(|s| s.locked_b);
        let compare_selected = self.state.compare.as_ref().and_then(|s| s.selected);
        let preview_a = self
            .state
            .compare
            .as_ref()
            .and_then(|s| s.preview_a.clone());
        let preview_b = self
            .state
            .compare
            .as_ref()
            .and_then(|s| s.preview_b.clone());
        let current_meta = self.state.visible_meta(cursor);
        let current_thumb = current_meta.and_then(|m| self.state.thumbs.get(&m.id).cloned());
        let current_kept = current_meta.is_some_and(|m| m.cull == Some(CullMark::Kept));
        let current_name = current_meta
            .and_then(|m| m.path.file_name().map(|n| n.to_string_lossy().into_owned()))
            .unwrap_or_default();
        let rating = current_meta.and_then(|m| m.rating);
        let thumb_a = compare_a.and_then(|id| self.state.thumbs.get(&id).cloned());
        let thumb_b = compare_b.and_then(|id| self.state.thumbs.get(&id).cloned());
        let (start, end) = visible_range(self.state.strip_offset, photo_count);
        let thumbs: Vec<(usize, PhotoId, Option<Arc<RenderImage>>, Option<CullMark>, bool)> =
            (start..end)
                .filter_map(|vis_idx| {
                    let meta = self.state.visible_meta(vis_idx)?;
                    Some((
                        vis_idx,
                        meta.id,
                        self.state.thumbs.get(&meta.id).cloned(),
                        meta.cull,
                        meta.kind == PhotoKind::Raw,
                    ))
                })
                .collect();
        let pair_count = self.state.index.pair_count();
        let view_filter = self.state.view_filter;
        let pair_sync = self.state.pair_sync;
        let zoom = self.state.zoom;
        let pan_x = self.state.pan_x;
        let pan_y = self.state.pan_y;
        let kept_count = self.state.index.kept_count();
        let cull_ui = self.state.cull.as_ref().map(|c| CullSidebarInfo {
            pass: c.pass,
            kept_count,
            narrowed: c.pool.is_some(),
            dest_label: c
                .dest_dir
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| c.dest_dir.display().to_string()),
            running: c
                .running
                .as_ref()
                .map(|r| (r.is_move, r.done.load(Ordering::Relaxed), r.total)),
        });
        let compress_ui = self.state.compress.as_ref().map(|c| CompressSidebarInfo {
            quality: c.quality,
            max_long_edge: c.max_long_edge,
            kept_only: c.kept_only,
            kept_count,
            dest_label: c
                .dest_dir
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| c.dest_dir.display().to_string()),
            running: c
                .running
                .as_ref()
                .map(|r| (r.done.load(Ordering::Relaxed), r.total)),
        });
        let name_a = compare_a
            .and_then(|id| self.state.index.get(id))
            .and_then(|m| m.path.file_name().map(|n| n.to_string_lossy().into_owned()))
            .unwrap_or_default();
        let name_b = compare_b
            .and_then(|id| self.state.index.get(id))
            .and_then(|m| m.path.file_name().map(|n| n.to_string_lossy().into_owned()))
            .unwrap_or_default();

        div()
            .track_focus(&self.focus_handle)
            .size_full()
            .flex()
            .flex_col()
            .bg(rgb(0x1e1e1e))
            .text_color(rgb(0xf0f0f0))
            .text_sm()
            .key_context(if comparing { "Compare" } else { "Desk" })
            .on_action(cx.listener(|this, _: &OpenFolder, _, cx| this.open_folder(cx)))
            .on_action(cx.listener(|this, _: &NextPhoto, _, cx| this.next_photo(cx)))
            .on_action(cx.listener(|this, _: &PrevPhoto, _, cx| this.prev_photo(cx)))
            .on_action(cx.listener(|this, _: &FirstPhoto, _, cx| this.first_photo(cx)))
            .on_action(cx.listener(|this, _: &LastPhoto, _, cx| this.last_photo(cx)))
            .on_action(cx.listener(|this, _: &Rate1, _, cx| this.rate_current(1, cx)))
            .on_action(cx.listener(|this, _: &Rate2, _, cx| this.rate_current(2, cx)))
            .on_action(cx.listener(|this, _: &Rate3, _, cx| this.rate_current(3, cx)))
            .on_action(cx.listener(|this, _: &Rate4, _, cx| this.rate_current(4, cx)))
            .on_action(cx.listener(|this, _: &Rate5, _, cx| this.rate_current(5, cx)))
            .on_action(cx.listener(|this, _: &ToggleKeep, _, cx| this.toggle_keep(cx)))
            .on_action(cx.listener(|this, _: &SelectAll, _, cx| this.select_all(cx)))
            .on_action(cx.listener(|this, _: &DeselectAll, _, cx| this.deselect_all(cx)))
            .on_action(cx.listener(|this, _: &ToggleCompare, _, cx| this.toggle_compare(cx)))
            .on_action(cx.listener(|this, _: &ExitCompare, _, cx| this.exit_compare(cx)))
            .child(header(mode, photo_count, cursor, &current_name, status, cx))
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .flex()
                    .flex_row()
                    .child(sidebar(
                        folder_label,
                        mode,
                        comparing,
                        view_filter,
                        pair_sync,
                        pair_count,
                        cull_ui,
                        compress_ui,
                        cx,
                    ))
                    .child(if comparing {
                        compare_stage(
                            preview_a,
                            thumb_a,
                            preview_b,
                            thumb_b,
                            name_a,
                            name_b,
                            locked_a,
                            locked_b,
                            compare_selected,
                            cx,
                        )
                        .into_any_element()
                    } else {
                        stage(
                            preview,
                            current_thumb,
                            current_name,
                            rating,
                            current_kept,
                            zoom,
                            pan_x,
                            pan_y,
                            cx,
                        )
                        .into_any_element()
                    }),
            )
            .child(filmstrip(thumbs, cursor, compare_a, compare_b, cx))
    }
}

fn desk_logo(edge: f32) -> impl IntoElement {
    static LOGO: LazyLock<Arc<gpui::Image>> = LazyLock::new(|| {
        Arc::new(gpui::Image::from_bytes(
            gpui::ImageFormat::Png,
            include_bytes!("../assets/desk.png").to_vec(),
        ))
    });
    img(LOGO.clone()).size(px(edge)).flex_shrink_0()
}

fn header(
    active: Mode,
    photo_count: usize,
    cursor: usize,
    current_name: &str,
    status: SharedString,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let tabs = Mode::all().into_iter().map(|mode| {
        let is_on = mode == active;
        div()
            .id(SharedString::from(mode.label()))
            .px_3()
            .py_2()
            .rounded_sm()
            .cursor_pointer()
            .when(is_on, |el| {
                el.bg(rgb(0xe67e22))
                    .text_color(rgb(0x111111))
                    .font_weight(gpui::FontWeight::SEMIBOLD)
            })
            .when(!is_on, |el| el.text_color(rgb(0xaaaaaa)))
            .child(mode.label())
            .on_click(cx.listener(move |this, _, _, cx| {
                this.set_mode(mode, cx);
            }))
    });

    let meta_label = if photo_count > 0 && !current_name.is_empty() {
        format!("{} / {} · {} · {}", cursor + 1, photo_count, current_name, status)
    } else {
        format!("{photo_count} photos · {status}")
    };

    div()
        .flex()
        .items_center()
        .gap_2()
        .h(px(48.))
        .px_3()
        .bg(rgb(0x2a2a2a))
        .border_b_1()
        .border_color(rgb(0x333333))
        
        .children(tabs)
        .child(
            div()
                .ml_auto()
                .text_color(rgb(0x888888))
                .child(meta_label),
        )
}

struct CullSidebarInfo {
    pass: u32,
    kept_count: usize,
    narrowed: bool,
    dest_label: String,
    running: Option<(bool, usize, usize)>,
}

struct CompressSidebarInfo {
    quality: u8,
    max_long_edge: u32,
    kept_only: bool,
    kept_count: usize,
    dest_label: String,
    running: Option<(usize, usize)>,
}

#[allow(clippy::too_many_arguments)]
fn sidebar(
    folder_label: SharedString,
    mode: Mode,
    comparing: bool,
    view_filter: ViewFilter,
    pair_sync: bool,
    pair_count: usize,
    cull: Option<CullSidebarInfo>,
    compress: Option<CompressSidebarInfo>,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let filter_buttons = [ViewFilter::Both, ViewFilter::JpegOnly, ViewFilter::RawOnly]
        .into_iter()
        .map(|f| {
            let active = f == view_filter;
            div()
                .id(SharedString::from(format!("filter-{}", f.label())))
                .flex_1()
                .py_1()
                .rounded_sm()
                .text_xs()
                .flex()
                .items_center()
                .justify_center()
                .when(!comparing, |el| el.cursor_pointer())
                .when(active, |el| {
                    el.bg(rgb(0xe67e22))
                        .text_color(rgb(0x111111))
                        .font_weight(gpui::FontWeight::SEMIBOLD)
                })
                .when(!active, |el| {
                    el.bg(rgb(0x2f2f2f))
                        .text_color(rgb(0xaaaaaa))
                        .hover(|h| h.bg(rgb(0x383838)))
                })
                .child(f.label())
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.set_view_filter(f, cx);
                }))
        });

    div()
        .w(px(220.))
        .h_full()
        .flex()
        .flex_col()
        .bg(rgb(0x252525))
        .border_r_1()
        .border_color(rgb(0x333333))
        .p_3()
        .child(
            div()
                .mb_2()
                .text_xs()
                .text_color(rgb(0x888888))
                .child("FOLDER"),
        )
        .child(
            div()
                .id("open-folder")
                .px_2()
                .py_2()
                .rounded_sm()
                .bg(rgb(0x333333))
                .cursor_pointer()
                .hover(|el| el.bg(rgb(0x3a3a3a)))
                .child(folder_label)
                .on_click(cx.listener(|this, _, _, cx| this.open_folder(cx))),
        )
        .child(
            div()
                .mt_4()
                .mb_1()
                .text_xs()
                .text_color(rgb(0x888888))
                .child("VIEW"),
        )
        .child(div().flex().gap_1().children(filter_buttons))
        .child(
            div()
                .id("pair-sync-toggle")
                .mt_2()
                .px_2()
                .py_1()
                .rounded_sm()
                .bg(rgb(0x2f2f2f))
                .border_1()
                .border_color(if pair_sync {
                    rgb(0xe67e22)
                } else {
                    rgb(0x3a3a3a)
                })
                .cursor_pointer()
                .hover(|el| el.bg(rgb(0x383838)))
                .text_xs()
                .text_color(if pair_sync {
                    rgb(0xf0f0f0)
                } else {
                    rgb(0x888888)
                })
                .child(if pair_count > 0 {
                    format!(
                        "Pair sync: {} ({pair_count})",
                        if pair_sync { "ON" } else { "OFF" }
                    )
                } else {
                    format!("Pair sync: {}", if pair_sync { "ON" } else { "OFF" })
                })
                .on_click(cx.listener(|this, _, _, cx| this.toggle_pair_sync(cx))),
        )
        .when(mode == Mode::Scrematura, |el| {
            let Some(cull) = cull else {
                return el;
            };
            let is_running = cull.running.is_some();
            el.child(
                div()
                    .mt_5()
                    .flex()
                    .flex_col()
                    .gap_2()
                    .child(
                        div()
                            .text_xs()
                            .text_color(rgb(0x888888))
                            .child(format!("PASS {} · {} KEPT", cull.pass, cull.kept_count)),
                    )
                    .child(
                        div()
                            .text_xs()
                            .text_color(rgb(0x888888))
                            .child("DESTINATION"),
                    )
                    .child(
                        div()
                            .id("cull-dest")
                            .px_2()
                            .py_2()
                            .rounded_sm()
                            .bg(rgb(0x2f2f2f))
                            .border_1()
                            .border_color(rgb(0x3a3a3a))
                            .cursor_pointer()
                            .hover(|el| el.bg(rgb(0x383838)))
                            .text_xs()
                            .child(format!("📁 {}", cull.dest_label))
                            .on_click(cx.listener(|this, _, _, cx| this.change_cull_dest(cx))),
                    )
                    .child(
                        div()
                            .mt_2()
                            .text_xs()
                            .text_color(rgb(0x888888))
                            .child("END CULLING"),
                    )
                    .child(
                        div()
                            .id("cull-refine")
                            .px_2()
                            .py_2()
                            .rounded_sm()
                            .bg(rgb(0x333333))
                            .when(!is_running, |b| b.cursor_pointer().hover(|h| h.bg(rgb(0x3d3d3d))))
                            .child("New pass")
                            .on_click(cx.listener(|this, _, _, cx| this.refine_cull_pass(cx))),
                    )
                    .when(cull.narrowed, |p| {
                        p.child(
                            div()
                                .id("cull-show-all")
                                .px_2()
                                .py_1()
                                .rounded_sm()
                                .bg(rgb(0x2c2c2c))
                                .cursor_pointer()
                                .hover(|h| h.bg(rgb(0x363636)))
                                .text_xs()
                                .text_color(rgb(0xaaaaaa))
                                .child("Show all photos")
                                .on_click(cx.listener(|this, _, _, cx| this.reset_cull_pool(cx))),
                        )
                    })
                    .child(
                        div()
                            .id("cull-copy")
                            .px_2()
                            .py_2()
                            .rounded_sm()
                            .bg(rgb(0x2d4a3e))
                            .when(!is_running, |b| b.cursor_pointer().hover(|h| h.bg(rgb(0x365b4c))))
                            .child("Copy selected")
                            .on_click(cx.listener(|this, _, _, cx| this.start_cull_transfer(false, cx))),
                    )
                    .child(
                        div()
                            .id("cull-move")
                            .px_2()
                            .py_2()
                            .rounded_sm()
                            .bg(rgb(0xe67e22))
                            .text_color(rgb(0x111111))
                            .font_weight(gpui::FontWeight::SEMIBOLD)
                            .when(!is_running, |b| b.cursor_pointer().hover(|h| h.bg(rgb(0xf39c12))))
                            .child("Move selected")
                            .on_click(cx.listener(|this, _, _, cx| this.start_cull_transfer(true, cx))),
                    )
                    .when_some(cull.running, |el, (is_move, done, total)| {
                        el.child(
                            div()
                                .mt_2()
                                .p_2()
                                .rounded_sm()
                                .bg(rgb(0x1e1e1e))
                                .flex()
                                .flex_col()
                                .gap_1()
                                .child(div().text_xs().child(format!(
                                    "{} {done}/{total}",
                                    if is_move { "Moving" } else { "Copying" }
                                )))
                                .child(
                                    div()
                                        .id("cull-cancel")
                                        .px_2()
                                        .py_1()
                                        .rounded_sm()
                                        .bg(rgb(0x5a2a2a))
                                        .cursor_pointer()
                                        .text_xs()
                                        .child("Cancel")
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            this.cancel_cull_transfer(cx)
                                        })),
                                ),
                        )
                    }),
            )
        })
        .when(mode == Mode::Compress, |el| {
            let Some(comp) = compress else {
                return el;
            };
            let is_running = comp.running.is_some();
            let q_buttons = [75u8, 85, 92].into_iter().map(|q| {
                let on = comp.quality == q;
                div()
                    .id(SharedString::from(format!("q-{q}")))
                    .flex_1()
                    .py_1()
                    .rounded_sm()
                    .text_xs()
                    .flex()
                    .items_center()
                    .justify_center()
                    .when(!is_running, |b| b.cursor_pointer())
                    .when(on, |b| {
                        b.bg(rgb(0xe67e22))
                            .text_color(rgb(0x111111))
                            .font_weight(gpui::FontWeight::SEMIBOLD)
                    })
                    .when(!on, |b| {
                        b.bg(rgb(0x2f2f2f))
                            .text_color(rgb(0xaaaaaa))
                            .hover(|h| h.bg(rgb(0x383838)))
                    })
                    .child(format!("Q{q}"))
                    .on_click(cx.listener(move |this, _, _, cx| this.set_compress_quality(q, cx)))
            });
            let edge_buttons = [(1600u32, "1600"), (2048, "2048"), (3000, "3000"), (0, "Orig")]
                .into_iter()
                .map(|(edge, label)| {
                    let on = comp.max_long_edge == edge;
                    div()
                        .id(SharedString::from(format!("edge-{edge}")))
                        .flex_1()
                        .py_1()
                        .rounded_sm()
                        .text_xs()
                        .flex()
                        .items_center()
                        .justify_center()
                        .when(!is_running, |b| b.cursor_pointer())
                        .when(on, |b| {
                            b.bg(rgb(0xe67e22))
                                .text_color(rgb(0x111111))
                                .font_weight(gpui::FontWeight::SEMIBOLD)
                        })
                        .when(!on, |b| {
                            b.bg(rgb(0x2f2f2f))
                                .text_color(rgb(0xaaaaaa))
                                .hover(|h| h.bg(rgb(0x383838)))
                        })
                        .child(label)
                        .on_click(cx.listener(move |this, _, _, cx| this.set_compress_edge(edge, cx)))
                });
            el.child(
                div()
                    .mt_5()
                    .flex()
                    .flex_col()
                    .gap_2()
                    .child(
                        div()
                            .text_xs()
                            .text_color(rgb(0x888888))
                            .child("JPEG QUALITY"),
                    )
                    .child(div().flex().gap_1().children(q_buttons))
                    .child(
                        div()
                            .mt_1()
                            .text_xs()
                            .text_color(rgb(0x888888))
                            .child("MAX LONG EDGE"),
                    )
                    .child(div().flex().gap_1().children(edge_buttons))
                    .when(comp.kept_count > 0, |p| {
                        p.child(
                            div()
                                .id("compress-scope")
                                .mt_1()
                                .px_2()
                                .py_1()
                                .rounded_sm()
                                .bg(rgb(0x2f2f2f))
                                .border_1()
                                .border_color(if comp.kept_only {
                                    rgb(0xe67e22)
                                } else {
                                    rgb(0x3a3a3a)
                                })
                                .when(!is_running, |b| b.cursor_pointer().hover(|h| h.bg(rgb(0x383838))))
                                .text_xs()
                                .child(if comp.kept_only {
                                    format!("Scope: Selected ({})", comp.kept_count)
                                } else {
                                    "Scope: Visible strip".to_string()
                                })
                                .on_click(cx.listener(|this, _, _, cx| {
                                    this.toggle_compress_kept_only(cx)
                                })),
                        )
                    })
                    .child(
                        div()
                            .mt_1()
                            .text_xs()
                            .text_color(rgb(0x888888))
                            .child("DESTINATION"),
                    )
                    .child(
                        div()
                            .id("compress-dest")
                            .px_2()
                            .py_2()
                            .rounded_sm()
                            .bg(rgb(0x2f2f2f))
                            .border_1()
                            .border_color(rgb(0x3a3a3a))
                            .when(!is_running, |b| b.cursor_pointer().hover(|h| h.bg(rgb(0x383838))))
                            .text_xs()
                            .child(format!("📁 {}", comp.dest_label))
                            .on_click(cx.listener(|this, _, _, cx| this.change_compress_dest(cx))),
                    )
                    .child(
                        div()
                            .id("compress-run")
                            .mt_1()
                            .px_2()
                            .py_2()
                            .rounded_sm()
                            .bg(rgb(0xe67e22))
                            .text_color(rgb(0x111111))
                            .font_weight(gpui::FontWeight::SEMIBOLD)
                            .when(!is_running, |b| b.cursor_pointer().hover(|h| h.bg(rgb(0xf39c12))))
                            .child("Compress")
                            .on_click(cx.listener(|this, _, _, cx| this.start_compress(cx))),
                    )
                    .when_some(comp.running, |p, (done, total)| {
                        p.child(
                            div()
                                .mt_1()
                                .p_2()
                                .rounded_sm()
                                .bg(rgb(0x1e1e1e))
                                .flex()
                                .flex_col()
                                .gap_1()
                                .child(div().text_xs().child(format!("Compressing {done}/{total}")))
                                .child(
                                    div()
                                        .id("compress-cancel")
                                        .px_2()
                                        .py_1()
                                        .rounded_sm()
                                        .bg(rgb(0x5a2a2a))
                                        .cursor_pointer()
                                        .text_xs()
                                        .child("Cancel")
                                        .on_click(cx.listener(|this, _, _, cx| {
                                            this.cancel_compress(cx)
                                        })),
                                ),
                        )
                    }),
            )
        })
        .child(
            div()
                .mt_auto()
                .text_xs()
                .text_color(rgb(0x666666))
                .child(if comparing {
                    "Click pane + thumb · 🔒 lock · ←/→ or Q/E · Esc"
                } else {
                    "Ctrl+O · ←/→ or Q/E · Space keep · 1–5 · C compare"
                }),
        )
}

#[allow(clippy::too_many_arguments)]
fn stage(
    preview: Option<Arc<RenderImage>>,
    fallback_thumb: Option<Arc<RenderImage>>,
    current_name: String,
    rating: Option<u8>,
    kept: bool,
    zoom: f32,
    pan_x: f32,
    pan_y: f32,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .flex_1()
        .min_w_0()
        .min_h_0()
        .h_full()
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap_3()
        .p_4()
        .bg(rgb(0x181818))
        .child(
            div()
                .id("stage-viewport")
                .flex_1()
                .w_full()
                .min_w_0()
                .min_h_0()
                .flex()
                .items_center()
                .justify_center()
                .bg(rgb(0x141414))
                .overflow_hidden()
                .relative()
                .when(zoom > 1.0, |el| el.cursor_pointer())
                .on_scroll_wheel(cx.listener(|this, event: &ScrollWheelEvent, _, cx| {
                    let delta = event.delta.pixel_delta(px(20.));
                    if delta.y > px(0.) {
                        this.zoom_at(true, cx);
                    } else if delta.y < px(0.) {
                        this.zoom_at(false, cx);
                    }
                }))
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, event: &MouseDownEvent, _, cx| {
                        this.start_pan(event.position, cx);
                    }),
                )
                .on_mouse_move(cx.listener(|this, event: &MouseMoveEvent, _, cx| {
                    this.move_pan(event.position, cx);
                }))
                .on_mouse_up(
                    MouseButton::Left,
                    cx.listener(|this, _: &MouseUpEvent, _, cx| {
                        this.end_pan(cx);
                    }),
                )
                .child(zoomed_preview_content(
                    preview,
                    fallback_thumb,
                    current_name,
                    zoom,
                    pan_x,
                    pan_y,
                ))
                .when(zoom > 1.0, |el| {
                    el.child(
                        div()
                            .absolute()
                            .top_2()
                            .right_2()
                            .px_2()
                            .py_1()
                            .rounded_sm()
                            .bg(rgb(0x222222))
                            .text_xs()
                            .text_color(rgb(0xcccccc))
                            .child(format!("{zoom:.1}×")),
                    )
                }),
        )
        .child(
            div()
                .flex_shrink_0()
                .flex()
                .items_center()
                .gap_3()
                .child(div().text_color(rgb(0xe67e22)).child(stars_label(rating)))
                .when(kept, |el| {
                    el.child(
                        div()
                            .px_2()
                            .py_1()
                            .rounded_sm()
                            .bg(rgb(0xe67e22))
                            .text_color(rgb(0x111111))
                            .text_xs()
                            .font_weight(gpui::FontWeight::SEMIBOLD)
                            .child("✓ Kept"),
                    )
                }),
        )
}

fn zoomed_preview_content(
    preview: Option<Arc<RenderImage>>,
    fallback_thumb: Option<Arc<RenderImage>>,
    current_name: String,
    zoom: f32,
    pan_x: f32,
    pan_y: f32,
) -> impl IntoElement {
    if zoom > 1.0 {
        return div()
            .w(relative(zoom))
            .h(relative(zoom))
            .flex_shrink_0()
            .relative()
            .left(px(pan_x))
            .top(px(pan_y))
            .flex()
            .items_center()
            .justify_center()
            .child(match (preview, fallback_thumb) {
                (Some(image), _) => img(image)
                    .object_fit(ObjectFit::Contain)
                    .size_full()
                    .into_any_element(),
                (None, Some(thumb)) => img(thumb)
                    .object_fit(ObjectFit::Contain)
                    .size_full()
                    .into_any_element(),
                (None, None) => div().into_any_element(),
            })
            .into_any_element();
    }
    preview_frame(preview, fallback_thumb, current_name).into_any_element()
}

fn compare_stage(
    preview_a: Option<Arc<RenderImage>>,
    thumb_a: Option<Arc<RenderImage>>,
    preview_b: Option<Arc<RenderImage>>,
    thumb_b: Option<Arc<RenderImage>>,
    name_a: String,
    name_b: String,
    locked_a: bool,
    locked_b: bool,
    selected: Option<CompareSlot>,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .flex_1()
        .min_w_0()
        .min_h_0()
        .h_full()
        .flex()
        .flex_row()
        .justify_center()
        .gap_4()
        .p_4()
        .bg(rgb(0x181818))
        .child(compare_pane(
            "compare-pane-a",
            "compare-lock-a",
            CompareSlot::A,
            "A",
            rgb(0xe67e22),
            preview_a,
            thumb_a,
            name_a,
            locked_a,
            selected == Some(CompareSlot::A),
            cx,
        ))
        .child(compare_pane(
            "compare-pane-b",
            "compare-lock-b",
            CompareSlot::B,
            "B",
            rgb(0x5dade2),
            preview_b,
            thumb_b,
            name_b,
            locked_b,
            selected == Some(CompareSlot::B),
            cx,
        ))
}

#[allow(clippy::too_many_arguments)]
fn compare_pane(
    pane_id: &'static str,
    lock_id: &'static str,
    slot: CompareSlot,
    label: &'static str,
    accent: gpui::Rgba,
    preview: Option<Arc<RenderImage>>,
    thumb: Option<Arc<RenderImage>>,
    name: String,
    locked: bool,
    is_selected: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .flex_1()
        .h_full()
        .min_w_0()
        .min_h_0()
        .flex()
        .flex_col()
        .gap_2()
        .items_center()
        .child(
            div()
                .id(pane_id)
                .flex_1()
                .w_full()
                .min_w_0()
                .min_h_0()
                .flex()
                .when(!locked, |el| el.cursor_pointer())
                .when(is_selected, |el| el.border_2().border_color(accent))
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.select_compare_slot(slot, cx);
                }))
                .child(preview_frame(preview, thumb, name)),
        )
        .child(
            div()
                .flex_shrink_0()
                .flex()
                .items_center()
                .gap_2()
                .child(
                    div()
                        .text_color(accent)
                        .font_weight(gpui::FontWeight::SEMIBOLD)
                        .child(label),
                )
                .child(
                    div()
                        .id(lock_id)
                        .px_2()
                        .py_1()
                        .rounded_sm()
                        .cursor_pointer()
                        .bg(if locked { rgb(0x3a3a3a) } else { rgb(0x262626) })
                        .border_1()
                        .border_color(if locked { accent } else { rgb(0x3a3a3a) })
                        .text_xs()
                        .text_color(if locked { rgb(0xf0f0f0) } else { rgb(0x888888) })
                        .hover(|el| el.bg(rgb(0x333333)))
                        .child(if locked { "🔒" } else { "🔓" })
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.toggle_compare_lock(slot, cx);
                        })),
                ),
        )
}

fn preview_frame(
    preview: Option<Arc<RenderImage>>,
    fallback_thumb: Option<Arc<RenderImage>>,
    current_name: String,
) -> impl IntoElement {
    div()
        .flex_1()
        .w_full()
        .min_w_0()
        .min_h_0()
        .flex()
        .items_center()
        .justify_center()
        .bg(rgb(0x141414))
        .overflow_hidden()
        .relative()
        .child(match (preview, fallback_thumb) {
            (Some(image), _) => img(image)
                .object_fit(ObjectFit::Contain)
                .size_full()
                .into_any_element(),
            (None, Some(thumb)) => div()
                .size_full()
                .flex()
                .items_center()
                .justify_center()
                .relative()
                .child(img(thumb).object_fit(ObjectFit::Contain).size_full())
                .child(
                    div()
                        .absolute()
                        .bottom_2()
                        .right_2()
                        .px_2()
                        .py_1()
                        .rounded_sm()
                        .bg(rgb(0x222222))
                        .text_xs()
                        .text_color(rgb(0xaaaaaa))
                        .child("Loading…"),
                )
                .into_any_element(),
            (None, None) if current_name.is_empty() => desk_logo(80.).into_any_element(),
            (None, None) => div()
                .text_color(rgb(0x666666))
                .child(format!("Loading {current_name}…"))
                .into_any_element(),
        })
}

fn stars_label(rating: Option<u8>) -> String {
    let filled = rating.unwrap_or(0).min(5);
    let mut out = String::with_capacity(9);
    for i in 1..=5 {
        if i > 1 {
            out.push(' ');
        }
        out.push(if i <= filled { '★' } else { '☆' });
    }
    out
}

fn filmstrip(
    thumbs: Vec<(usize, PhotoId, Option<Arc<RenderImage>>, Option<CullMark>, bool)>,
    cursor: usize,
    compare_a: Option<PhotoId>,
    compare_b: Option<PhotoId>,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .id("filmstrip")
        .flex()
        .items_center()
        .justify_start()
        .gap_1()
        .h(px(110.))
        .px_2()
        .bg(rgb(0x2a2a2a))
        .border_t_1()
        .border_color(rgb(0x333333))
        .overflow_hidden()
        .on_scroll_wheel(cx.listener(|this, event: &ScrollWheelEvent, _, cx| {
            let delta = event.delta.pixel_delta(px(20.));
            if delta.y < px(0.) || delta.x < px(0.) {
                this.scroll_strip(2, cx);
            } else if delta.y > px(0.) || delta.x > px(0.) {
                this.scroll_strip(-2, cx);
            }
        }))
        .children(thumbs.into_iter().map(|(idx, id, image, cull, is_raw)| {
            let is_a = compare_a == Some(id);
            let is_b = compare_b == Some(id);
            let selected = compare_a.is_none() && idx == cursor;
            div()
                .id(SharedString::from(format!("thumb-{}", id.0)))
                .w(px(THUMB_W))
                .h(px(THUMB_H))
                .flex_shrink_0()
                .bg(rgb(0x333333))
                .overflow_hidden()
                .cursor_pointer()
                .relative()
                .when(selected || is_a, |el| el.border_2().border_color(rgb(0xe67e22)))
                .when(is_b, |el| el.border_2().border_color(rgb(0x5dade2)))
                .when(cull == Some(CullMark::Rejected), |el| el.opacity(0.35))
                .child(match image {
                    Some(image) => img(image)
                        .object_fit(ObjectFit::Cover)
                        .size_full()
                        .into_any_element(),
                    None => div().size_full().bg(rgb(0x2f2f2f)).into_any_element(),
                })
                .when(is_raw, |el| {
                    el.child(
                        div()
                            .absolute()
                            .bottom_0()
                            .left_0()
                            .px_1()
                            .bg(rgb(0x111111))
                            .text_color(rgb(0xcccccc))
                            .text_xs()
                            .child("RAW"),
                    )
                })
                .when(cull == Some(CullMark::Kept), |el| {
                    el.child(
                        div()
                            .absolute()
                            .top_0()
                            .right_0()
                            .px_1()
                            .bg(rgb(0xe67e22))
                            .text_color(rgb(0x111111))
                            .text_xs()
                            .child("✓"),
                    )
                })
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.select_index(idx, false, cx);
                }))
        }))
}

fn visible_range(strip_offset: usize, len: usize) -> (usize, usize) {
    if len == 0 {
        return (0, 0);
    }
    let start = strip_offset.min(len.saturating_sub(1));
    let end = (start + FILMSTRIP_VISIBLE).min(len);
    (start, end)
}

fn in_visible_window(vis_pos: usize, cursor: usize, strip_offset: usize, len: usize) -> bool {
    if len == 0 {
        return false;
    }
    let cursor_start = cursor.saturating_sub(THUMB_PREFETCH_HALF);
    let cursor_end = (cursor + THUMB_PREFETCH_HALF + 1).min(len);
    let strip_start = strip_offset.min(len.saturating_sub(1));
    let strip_end = (strip_start + FILMSTRIP_VISIBLE).min(len);
    (vis_pos >= cursor_start && vis_pos < cursor_end)
        || (vis_pos >= strip_start && vis_pos < strip_end)
}

fn raster_to_render_image(raster: Raster) -> Arc<RenderImage> {
    let bgra = RgbaImage::from_raw(raster.width, raster.height, raster.bgra)
        .expect("bgra buffer matches dimensions");
    Arc::new(RenderImage::new(smallvec![Frame::new(bgra)]))
}

fn main() {
    Application::new().run(|cx: &mut App| {
        cx.on_action(|_: &Quit, cx| cx.quit());
        cx.bind_keys([
            KeyBinding::new("ctrl-q", Quit, None),
            KeyBinding::new("cmd-q", Quit, None),
            KeyBinding::new("ctrl-o", OpenFolder, Some("Desk")),
            KeyBinding::new("cmd-o", OpenFolder, Some("Desk")),
            KeyBinding::new("right", NextPhoto, Some("Desk")),
            KeyBinding::new("left", PrevPhoto, Some("Desk")),
            KeyBinding::new("e", NextPhoto, Some("Desk")),
            KeyBinding::new("q", PrevPhoto, Some("Desk")),
            KeyBinding::new("home", FirstPhoto, Some("Desk")),
            KeyBinding::new("end", LastPhoto, Some("Desk")),
            KeyBinding::new("1", Rate1, Some("Desk")),
            KeyBinding::new("2", Rate2, Some("Desk")),
            KeyBinding::new("3", Rate3, Some("Desk")),
            KeyBinding::new("4", Rate4, Some("Desk")),
            KeyBinding::new("5", Rate5, Some("Desk")),
            KeyBinding::new("space", ToggleKeep, Some("Desk")),
            KeyBinding::new("ctrl-a", SelectAll, Some("Desk")),
            KeyBinding::new("cmd-a", SelectAll, Some("Desk")),
            KeyBinding::new("ctrl-d", DeselectAll, Some("Desk")),
            KeyBinding::new("cmd-d", DeselectAll, Some("Desk")),
            KeyBinding::new("c", ToggleCompare, Some("Desk")),
            KeyBinding::new("c", ToggleCompare, Some("Compare")),
            KeyBinding::new("escape", ExitCompare, Some("Compare")),
            KeyBinding::new("right", NextPhoto, Some("Compare")),
            KeyBinding::new("left", PrevPhoto, Some("Compare")),
            KeyBinding::new("e", NextPhoto, Some("Compare")),
            KeyBinding::new("q", PrevPhoto, Some("Compare")),
        ]);

        let bounds = Bounds::centered(None, size(px(1440.), px(900.)), cx);
        cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                titlebar: Some(TitlebarOptions {
                    title: Some("PudduPic Desk".into()),
                    ..Default::default()
                }),
                window_min_size: Some(size(px(960.), px(640.))),
                focus: true,
                ..Default::default()
            },
            |window, cx| {
                let root = cx.new(|cx| DeskRoot::new(cx));
                window.focus(&root.focus_handle(cx));
                root
            },
        )
        .expect("open main window");

        cx.activate(true);
    });
}
