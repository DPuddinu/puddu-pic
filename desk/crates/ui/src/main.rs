use std::collections::{HashMap, HashSet, VecDeque};
use std::sync::Arc;

use gpui::{
    App, Application, Bounds, Context, FocusHandle, Focusable, KeyBinding, ObjectFit, RenderImage,
    ScrollWheelEvent, SharedString, TitlebarOptions, Window, WindowBounds, WindowOptions, actions,
    div, img, prelude::*, px, rgb, size,
};
use image::{Frame, RgbaImage};
use puddupic_core::{
    CullMark, PhotoId, PhotoIndex, Raster, decode_fit, load_thumb, read_rating, scan_dir,
    write_rating,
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
        ToggleCompare,
        ExitCompare,
        PickA,
        PickB
    ]
);

const PREVIEW_MAX_EDGE: u32 = 1600;
const PREVIEW_CACHE_CAP: usize = 7;
const THUMB_MAX_EDGE: u32 = 160;
const FILMSTRIP_HALF: usize = 12;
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
    Upload,
}

impl Mode {
    fn label(self) -> &'static str {
        match self {
            Self::Review => "Review",
            Self::Scrematura => "Cull",
            Self::Compress => "Compress",
            Self::Upload => "Upload",
        }
    }

    fn all() -> [Mode; 4] {
        [
            Self::Review,
            Self::Scrematura,
            Self::Compress,
            Self::Upload,
        ]
    }
}

struct CompareSession {
    a: PhotoId,
    b: PhotoId,
    preview_a: Option<Arc<RenderImage>>,
    preview_b: Option<Arc<RenderImage>>,
    preview_gen: u64,
}

struct AppState {
    mode: Mode,
    index: PhotoIndex,
    cursor: usize,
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
}

impl AppState {
    fn new() -> Self {
        Self {
            mode: Mode::Review,
            index: PhotoIndex::new(),
            cursor: 0,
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
        }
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
        cx.notify();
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
        self.state.rate_gen.clear();
        self.state.compare = None;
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

    fn select_index(&mut self, index: usize, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        if self.state.index.is_empty() {
            return;
        }
        let max = self.state.index.len() - 1;
        self.state.cursor = index.min(max);
        self.refresh_media(cx);
        cx.notify();
    }

    fn next_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        if self.state.index.is_empty() {
            return;
        }
        let next = (self.state.cursor + 1).min(self.state.index.len() - 1);
        if next != self.state.cursor {
            self.select_index(next, cx);
        }
    }

    fn prev_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        if self.state.cursor > 0 {
            self.select_index(self.state.cursor - 1, cx);
        }
    }

    fn first_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        self.select_index(0, cx);
    }

    fn last_photo(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        if !self.state.index.is_empty() {
            self.select_index(self.state.index.len() - 1, cx);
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
        if self.state.index.len() < 2 {
            self.state.status = "Need at least 2 photos to compare".into();
            cx.notify();
            return;
        }
        let a = self.state.cursor.min(self.state.index.len() - 2);
        let b = a + 1;
        self.start_compare(a, b, cx);
    }

    fn exit_compare(&mut self, cx: &mut Context<Self>) {
        if let Some(session) = self.state.compare.take() {
            self.state.cursor = session.a.0 as usize;
        }
        self.state.status = format!("{} photos", self.state.index.len()).into();
        self.refresh_media(cx);
        cx.notify();
    }

    fn start_compare(&mut self, a: usize, b: usize, cx: &mut Context<Self>) {
        let Some(meta_a) = self.state.index.get_index(a) else {
            return;
        };
        let Some(meta_b) = self.state.index.get_index(b) else {
            return;
        };
        let id_a = meta_a.id;
        let id_b = meta_b.id;
        self.state.cursor = a;
        self.state.compare = Some(CompareSession {
            a: id_a,
            b: id_b,
            preview_a: self.state.touch_preview(id_a),
            preview_b: self.state.touch_preview(id_b),
            preview_gen: 0,
        });
        self.state.status = "Compare · A/← or B/→ pick · Esc exit".into();
        self.request_compare_previews(cx);
        self.pump_thumbs(cx);
        cx.notify();
    }

    fn pick_compare(&mut self, choose_a: bool, cx: &mut Context<Self>) {
        let Some(session) = self.state.compare.as_ref() else {
            return;
        };
        let winner = if choose_a { session.a } else { session.b };
        let loser = if choose_a { session.b } else { session.a };
        let after = winner.0.max(loser.0) as usize + 1;
        self.state.index.set_cull(winner, Some(CullMark::Kept));
        self.state.index.set_cull(loser, Some(CullMark::Rejected));

        if let Some((a, b)) = self.state.index.next_unmarked_pair(after) {
            self.start_compare(a, b, cx);
            return;
        }
        if let Some((a, b)) = self.state.index.next_unmarked_pair(0) {
            self.start_compare(a, b, cx);
            return;
        }
        self.state.compare = None;
        self.state.cursor = winner.0 as usize;
        self.state.status = "Compare done".into();
        self.refresh_media(cx);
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
        let Some(meta) = self.state.index.get_index_mut(self.state.cursor) else {
            return;
        };
        let id = meta.id;
        let path = meta.path.clone();
        let kind = meta.kind;
        let next = if meta.rating == Some(stars) {
            None
        } else {
            Some(stars)
        };
        meta.rating = next;
        meta.rating_loaded = true;
        let generation = self.state.rate_gen.entry(id).or_insert(0);
        *generation += 1;
        let generation = *generation;
        cx.notify();

        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move { write_rating(&path, kind, next) })
                .await;
            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                if this.state.rate_gen.get(&id).copied() != Some(generation) {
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

    fn request_rating(&mut self, cx: &mut Context<Self>) {
        let folder_gen = self.state.folder_gen;
        let Some(meta) = self.state.index.get_index(self.state.cursor) else {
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
            let Some(meta) = self.state.index.get_index(self.state.cursor) else {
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
        if self.state.index.is_empty() || self.state.preview_prefetching.len() >= 2 {
            return;
        }
        let len = self.state.index.len();
        let cursor = self.state.cursor;
        let candidates = [cursor + 1, cursor.saturating_sub(1), cursor + 2];
        let folder_gen = self.state.folder_gen;

        for idx in candidates {
            if self.state.preview_prefetching.len() >= 2 {
                break;
            }
            if idx >= len || idx == cursor {
                continue;
            }
            let Some(meta) = self.state.index.get_index(idx) else {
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
        let len = self.state.index.len();
        if len == 0 {
            return;
        }
        let folder_gen = self.state.folder_gen;
        let cursor = self.state.cursor;

        // Prioritize center-outward from the active cursor within prefetch window.
        let mut order = Vec::with_capacity(THUMB_PREFETCH_HALF * 2 + 1);
        order.push(cursor);
        for d in 1..=THUMB_PREFETCH_HALF {
            if cursor + d < len {
                order.push(cursor + d);
            }
            if let Some(prev) = cursor.checked_sub(d) {
                order.push(prev);
            }
        }

        for idx in order {
            if self.state.thumbs_in_flight.len() >= MAX_THUMBS_IN_FLIGHT {
                break;
            }
            let Some(meta) = self.state.index.get_index(idx) else {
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
        let len = self.state.index.len();
        let mut checked = 0;
        let total = self.state.thumb_order.len();
        while self.state.thumb_order.len() > THUMB_MEM_CAP && checked < total {
            checked += 1;
            if let Some(old) = self.state.thumb_order.pop_front() {
                if !in_visible_window(old, self.state.cursor, len) {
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
        let photo_count = self.state.index.len();
        let cursor = self.state.cursor;
        let preview = self.state.preview.clone();
        let folder_label = self.state.folder_label.clone();
        let comparing = self.state.compare.is_some();
        let compare_a = self.state.compare.as_ref().map(|s| s.a);
        let compare_b = self.state.compare.as_ref().map(|s| s.b);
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
        let current_thumb = self
            .state
            .index
            .get_index(cursor)
            .and_then(|m| self.state.thumbs.get(&m.id).cloned());
        let thumb_a = compare_a.and_then(|id| self.state.thumbs.get(&id).cloned());
        let thumb_b = compare_b.and_then(|id| self.state.thumbs.get(&id).cloned());
        let (start, end) = visible_range(cursor, photo_count);
        let thumbs: Vec<(usize, PhotoId, Option<Arc<RenderImage>>, Option<CullMark>)> =
            (start..end)
                .filter_map(|idx| {
                    let meta = self.state.index.get_index(idx)?;
                    Some((
                        idx,
                        meta.id,
                        self.state.thumbs.get(&meta.id).cloned(),
                        meta.cull,
                    ))
                })
                .collect();
        let current_name = self
            .state
            .index
            .get_index(cursor)
            .and_then(|m| m.path.file_name().map(|n| n.to_string_lossy().into_owned()))
            .unwrap_or_default();
        let rating = self.state.index.get_index(cursor).and_then(|m| m.rating);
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
            .on_action(cx.listener(|this, _: &ToggleCompare, _, cx| this.toggle_compare(cx)))
            .on_action(cx.listener(|this, _: &ExitCompare, _, cx| this.exit_compare(cx)))
            .on_action(cx.listener(|this, _: &PickA, _, cx| this.pick_compare(true, cx)))
            .on_action(cx.listener(|this, _: &PickB, _, cx| this.pick_compare(false, cx)))
            .child(header(mode, photo_count, cursor, &current_name, status, cx))
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .flex()
                    .flex_row()
                    .child(sidebar(folder_label, comparing, cx))
                    .child(if comparing {
                        compare_stage(preview_a, thumb_a, preview_b, thumb_b, name_a, name_b)
                            .into_any_element()
                    } else {
                        stage(preview, current_thumb, current_name, rating).into_any_element()
                    }),
            )
            .child(filmstrip(thumbs, cursor, compare_a, compare_b, cx))
    }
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
        .child(
            div()
                .pr_4()
                .font_weight(gpui::FontWeight::SEMIBOLD)
                .child("PudduPic Desk"),
        )
        .children(tabs)
        .child(
            div()
                .ml_auto()
                .text_color(rgb(0x888888))
                .child(meta_label),
        )
}

fn sidebar(
    folder_label: SharedString,
    comparing: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .w(px(220.))
        .h_full()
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
                .mt_3()
                .text_xs()
                .text_color(rgb(0x666666))
                .child(if comparing {
                    "A/← · B/→ pick · Esc"
                } else {
                    "Ctrl+O · ←/→ or Q/E · 1–5 · C compare"
                }),
        )
}

fn stage(
    preview: Option<Arc<RenderImage>>,
    fallback_thumb: Option<Arc<RenderImage>>,
    current_name: String,
    rating: Option<u8>,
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
        .child(preview_frame(preview, fallback_thumb, current_name))
        .child(
            div()
                .flex_shrink_0()
                .text_color(rgb(0xe67e22))
                .child(stars_label(rating)),
        )
}

fn compare_stage(
    preview_a: Option<Arc<RenderImage>>,
    thumb_a: Option<Arc<RenderImage>>,
    preview_b: Option<Arc<RenderImage>>,
    thumb_b: Option<Arc<RenderImage>>,
    name_a: String,
    name_b: String,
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
        .child(
            div()
                .flex_1()
                .h_full()
                .min_w_0()
                .min_h_0()
                .flex()
                .flex_col()
                .gap_2()
                .items_center()
                .child(preview_frame(preview_a, thumb_a, name_a))
                .child(
                    div()
                        .flex_shrink_0()
                        .text_color(rgb(0xe67e22))
                        .font_weight(gpui::FontWeight::SEMIBOLD)
                        .child("A"),
                ),
        )
        .child(
            div()
                .flex_1()
                .h_full()
                .min_w_0()
                .min_h_0()
                .flex()
                .flex_col()
                .gap_2()
                .items_center()
                .child(preview_frame(preview_b, thumb_b, name_b))
                .child(
                    div()
                        .flex_shrink_0()
                        .text_color(rgb(0x5dade2))
                        .font_weight(gpui::FontWeight::SEMIBOLD)
                        .child("B"),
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
            (None, None) => div()
                .text_color(rgb(0x666666))
                .child(if current_name.is_empty() {
                    "Preview".into()
                } else {
                    format!("Loading {current_name}…")
                })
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
    thumbs: Vec<(usize, PhotoId, Option<Arc<RenderImage>>, Option<CullMark>)>,
    cursor: usize,
    compare_a: Option<PhotoId>,
    compare_b: Option<PhotoId>,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .id("filmstrip")
        .flex()
        .items_center()
        .justify_center()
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
                this.next_photo(cx);
            } else if delta.y > px(0.) || delta.x > px(0.) {
                this.prev_photo(cx);
            }
        }))
        .children(thumbs.into_iter().map(|(idx, id, image, cull)| {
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
                    this.select_index(idx, cx);
                }))
        }))
}

fn visible_range(cursor: usize, len: usize) -> (usize, usize) {
    if len == 0 {
        return (0, 0);
    }
    let start = cursor.saturating_sub(FILMSTRIP_HALF);
    let end = (cursor + FILMSTRIP_HALF + 1).min(len);
    (start, end)
}

fn in_visible_window(id: PhotoId, cursor: usize, len: usize) -> bool {
    if len == 0 {
        return false;
    }
    let start = cursor.saturating_sub(THUMB_PREFETCH_HALF);
    let end = (cursor + THUMB_PREFETCH_HALF + 1).min(len);
    let idx = id.0 as usize;
    idx >= start && idx < end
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
            KeyBinding::new("c", ToggleCompare, Some("Desk")),
            KeyBinding::new("c", ToggleCompare, Some("Compare")),
            KeyBinding::new("escape", ExitCompare, Some("Compare")),
            KeyBinding::new("a", PickA, Some("Compare")),
            KeyBinding::new("b", PickB, Some("Compare")),
            KeyBinding::new("left", PickA, Some("Compare")),
            KeyBinding::new("right", PickB, Some("Compare")),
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
