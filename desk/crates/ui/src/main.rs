#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::backtrace::Backtrace;
use std::collections::{HashMap, HashSet, VecDeque};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, LazyLock, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use gpui::{
    App, Application, Bounds, Context, CursorStyle, FocusHandle, Focusable, KeyBinding,
    KeyDownEvent, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, ObjectFit,
    PathPromptOptions, Pixels, Point, RenderImage, ScrollStrategy, ScrollWheelEvent, SharedString,
    TitlebarOptions, UniformListScrollHandle, Window, WindowBounds, WindowOptions, actions, div,
    img, prelude::*, px, relative, rgb, rgba, size, uniform_list,
};
use image::{Frame, RgbaImage};
use puddupic_core::{
    CompressOptions, CompressProgress, CullMark, PhotoId, PhotoIndex, PhotoKind, PhotoMeta, Raster,
    ViewFilter, classify, compress_many, copy_many, decode_fit, decode_jpeg_bytes,
    default_compressed_dir, default_selects_dir, load_thumbs_parallel, move_many, read_rating,
    scan_dir, write_rating,
};
use smallvec::smallvec;

mod api;
mod galleries;
mod gallery_data_cache;
mod gallery_name;
mod prefs;
mod selection_store;
mod text_field;
mod toast;
mod upload;

use api::{ApiClient, GalleryMode, login_with_env};
use galleries::{
    CardRect, ClipboardMode, ConfirmDelete, GALLERY_GRID_MARGIN_ROWS, GALLERY_IMAGE_MEM_CAP,
    GalleryBrowser, GalleryClipboard, GalleryColor, GalleryMarquee, GallerySort,
    MAX_GALLERY_IMAGE_FETCHES, append_unique_photos, drag_exceeds_threshold,
    evict_gallery_image_map, gallery_grid_columns, gallery_list_image_keep_ids,
    gallery_open_image_keep_ids, gallery_preview_image_key, gallery_row_count,
    gallery_row_photo_range, gallery_visible_photo_range, photo_id_at, photo_ids_in_marquee,
    prune_selection, should_load_more,
};
use gallery_name::{
    DUPLICATE_GALLERY_NAME_ERROR, NOTHING_TO_UPLOAD_ERROR, is_duplicate_gallery_name,
    validate_gallery_name,
};
use text_field::{FieldKeyAction, TextFieldState, apply_field_key};
use toast::{TOAST_ENTER_MS, TOAST_EXIT_MS, ToastHost, ToastRequest, toast_overlay};
use upload::{KeptPhoto, UploadProgress, append_photos_to_gallery, publish_kept_photos};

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
        ExitCompare,
        CopyGalleryPhotos,
        CutGalleryPhotos,
        PasteGalleryPhotos,
        DeleteGalleryPhotos,
        ClearGallerySelection
    ]
);

const PREVIEW_MAX_EDGE: u32 = 2560;
const PREVIEW_CACHE_CAP: usize = 5;
const THUMB_MAX_EDGE: u32 = 160;
const GALLERY_THUMB_MAX_EDGE: u32 = 512;
const FILMSTRIP_VISIBLE: usize = 16;
const THUMB_PREFETCH_HALF: usize = 16;
const MAX_THUMBS_IN_FLIGHT: usize = 4;
const MAX_RATING_WORKERS: usize = 4;
const THUMB_MEM_CAP: usize = 96;
const THUMB_W: f32 = 96.0;
const THUMB_H: f32 = 72.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Mode {
    Review,
    Compress,
    Upload,
    Galleries,
}

impl Mode {
    fn label(self) -> &'static str {
        match self {
            Self::Review => "Review",
            Self::Compress => "Compress",
            Self::Upload => "Upload",
            Self::Galleries => "Galleries",
        }
    }

    fn all() -> [Mode; 4] {
        [Self::Review, Self::Compress, Self::Upload, Self::Galleries]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HeaderFilter {
    All,
    Jpeg,
    Raw,
    Kept,
    Unrated,
}

impl HeaderFilter {
    fn label(self) -> &'static str {
        match self {
            Self::All => "All",
            Self::Jpeg => "JPEG",
            Self::Raw => "RAW",
            Self::Kept => "Kept",
            Self::Unrated => "Unrated",
        }
    }

    fn all() -> [HeaderFilter; 5] {
        [Self::All, Self::Jpeg, Self::Raw, Self::Kept, Self::Unrated]
    }

    fn key(self) -> &'static str {
        match self {
            Self::All => "all",
            Self::Jpeg => "jpeg",
            Self::Raw => "raw",
            Self::Kept => "kept",
            Self::Unrated => "unrated",
        }
    }

    fn from_key(key: &str) -> Option<Self> {
        match key {
            "all" => Some(Self::All),
            "jpeg" => Some(Self::Jpeg),
            "raw" => Some(Self::Raw),
            "kept" => Some(Self::Kept),
            "unrated" => Some(Self::Unrated),
            _ => None,
        }
    }

    fn matches(self, meta: &PhotoMeta) -> bool {
        match self {
            Self::All => true,
            Self::Jpeg => ViewFilter::JpegOnly.matches(meta.kind),
            Self::Raw => ViewFilter::RawOnly.matches(meta.kind),
            Self::Kept => meta.cull == Some(CullMark::Kept),
            Self::Unrated => meta.rating.is_none(),
        }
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

#[derive(Clone, PartialEq, Eq)]
enum GalleryImageWindow {
    Open {
        gallery_id: String,
        start: usize,
        end: usize,
        photos_len: usize,
    },
    List {
        gallery_ids: Vec<String>,
        preview_urls: Vec<Option<String>>,
    },
}

#[derive(Debug, PartialEq, Eq)]
enum PickerOutcome {
    Picked(Vec<PathBuf>),
    Cancelled,
    Error(String),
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
    header_filter: HeaderFilter,
    pair_sync: bool,
    zoom: f32,
    pan_x: f32,
    pan_y: f32,
    dragging: bool,
    drag_last: Option<Point<Pixels>>,
    gallery_name: TextFieldState,
    upload_gallery_mode: Option<GalleryMode>,
    gallery_create_mode: Option<GalleryMode>,
    toast: ToastHost,
    api_token: Option<String>,
    api_client: Option<ApiClient>,
    upload_running: bool,
    upload_progress: Option<Arc<Mutex<UploadProgress>>>,
    upload_message: Option<String>,
    galleries: GalleryBrowser,
    gallery_image_queue: VecDeque<(String, String, Option<String>)>,
    gallery_image_window: Option<GalleryImageWindow>,
    selection_save_gen: u64,
    ratings_gen: u64,
    rating_cancel: Arc<AtomicBool>,
    picker_open: bool,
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
            header_filter: HeaderFilter::All,
            pair_sync: true,
            zoom: 1.0,
            pan_x: 0.0,
            pan_y: 0.0,
            dragging: false,
            drag_last: None,
            gallery_name: TextFieldState::new(),
            upload_gallery_mode: None,
            gallery_create_mode: None,
            toast: ToastHost::new(),
            api_token: None,
            api_client: None,
            upload_running: false,
            upload_progress: None,
            upload_message: None,
            galleries: GalleryBrowser::new(),
            gallery_image_queue: VecDeque::new(),
            gallery_image_window: None,
            selection_save_gen: 0,
            ratings_gen: 0,
            rating_cancel: Arc::new(AtomicBool::new(false)),
            picker_open: false,
        }
    }

    fn cloned_api_client(&mut self) -> Result<ApiClient, api::ApiError> {
        if self.api_client.is_none() {
            self.api_client = Some(ApiClient::from_env()?);
        }
        let token = self.api_token.clone();
        let client = self
            .api_client
            .as_mut()
            .ok_or_else(|| api::ApiError::new("API client unavailable"))?;
        if client.token() != token.as_deref() {
            client.set_token(token);
        }
        Ok(client.clone())
    }

    fn remember_api_token(&mut self, token: Option<String>) {
        let Some(token) = token else {
            return;
        };
        self.api_token = Some(token.clone());
        if let Some(client) = self.api_client.as_mut() {
            client.set_token(Some(token));
        }
    }

    fn begin_picker(&mut self) -> bool {
        if self.picker_open {
            return false;
        }
        self.picker_open = true;
        true
    }

    fn finish_picker<C, E>(
        &mut self,
        result: Result<Result<Option<Vec<PathBuf>>, E>, C>,
    ) -> PickerOutcome
    where
        E: std::fmt::Display,
    {
        self.picker_open = false;
        match result {
            Ok(Ok(Some(paths))) if !paths.is_empty() => PickerOutcome::Picked(paths),
            Ok(Err(err)) => PickerOutcome::Error(format!("Could not open picker: {err}")),
            _ => PickerOutcome::Cancelled,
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
        let filter = self.header_filter;
        self.visible = (0..self.index.len())
            .filter(|&i| {
                self.index.get_index(i).is_some_and(|m| {
                    filter.matches(m) && pool.is_none_or(|set| set.contains(&m.id))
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
    prefs_path: Option<PathBuf>,
    prefs_save_gen: Arc<AtomicU64>,
    prefs_write_lock: Arc<Mutex<()>>,
    focus_handle: FocusHandle,
    gallery_name_focus: FocusHandle,
    gallery_search_focus: FocusHandle,
    gallery_rename_focus: FocusHandle,
    gallery_create_focus: FocusHandle,
}

impl DeskRoot {
    #[cfg(test)]
    fn new(cx: &mut Context<Self>) -> Self {
        Self::with_prefs(None, HeaderFilter::All, cx)
    }

    fn with_prefs(
        prefs_path: Option<PathBuf>,
        initial_filter: HeaderFilter,
        cx: &mut Context<Self>,
    ) -> Self {
        let mut state = AppState::new();
        state.header_filter = initial_filter;
        Self {
            state,
            prefs_path,
            prefs_save_gen: Arc::new(AtomicU64::new(0)),
            prefs_write_lock: Arc::new(Mutex::new(())),
            focus_handle: cx.focus_handle(),
            gallery_name_focus: cx.focus_handle(),
            gallery_search_focus: cx.focus_handle(),
            gallery_rename_focus: cx.focus_handle(),
            gallery_create_focus: cx.focus_handle(),
        }
    }

    #[cfg(test)]
    fn from_prefs_path(prefs_path: Option<PathBuf>, cx: &mut Context<Self>) -> Self {
        let initial_filter = prefs_path
            .as_deref()
            .and_then(prefs::load_filter_key)
            .and_then(|key| HeaderFilter::from_key(&key))
            .unwrap_or(HeaderFilter::All);
        Self::with_prefs(prefs_path, initial_filter, cx)
    }

    fn persist_header_filter(&self, filter: HeaderFilter, cx: &mut Context<Self>) {
        let Some(path) = self.prefs_path.clone() else {
            return;
        };
        let save_gen = self.prefs_save_gen.fetch_add(1, Ordering::AcqRel) + 1;
        let latest = Arc::clone(&self.prefs_save_gen);
        let lock = Arc::clone(&self.prefs_write_lock);
        let key = filter.key();
        Self::spawn_disk_io(cx, move || {
            let _guard = lock.lock().unwrap_or_else(|err| err.into_inner());
            if latest.load(Ordering::Acquire) != save_gen {
                return;
            }
            let _ = prefs::save_filter_key(&path, key);
        });
    }

    fn spawn_disk_io(cx: &mut Context<Self>, work: impl FnOnce() + Send + 'static) {
        cx.spawn(async move |_, cx| {
            cx.background_spawn(async move {
                work();
            })
            .await;
        })
        .detach();
    }

    fn set_mode(&mut self, mode: Mode, cx: &mut Context<Self>) {
        self.state.mode = mode;
        if mode == Mode::Review {
            self.ensure_cull_session(cx);
        } else if mode == Mode::Compress {
            self.ensure_compress_session();
        } else if mode == Mode::Galleries {
            self.load_galleries(cx, false);
        }
        cx.notify();
    }

    fn show_toast(&mut self, request: ToastRequest, cx: &mut Context<Self>) {
        let generation = self.state.toast.show(request);
        let duration = self.state.toast.style.duration;
        cx.notify();
        cx.spawn(async move |this, cx| {
            cx.background_executor()
                .timer(Duration::from_millis(TOAST_ENTER_MS))
                .await;
            let still = this
                .update(cx, |this, cx| {
                    this.state.toast.finish_enter(generation);
                    cx.notify();
                    this.state.toast.generation == generation
                })
                .unwrap_or(false);
            if !still {
                return;
            }
            cx.background_executor().timer(duration).await;
            let still = this
                .update(cx, |this, cx| {
                    this.state.toast.begin_exit(generation);
                    cx.notify();
                    this.state.toast.generation == generation
                        && this.state.toast.phase == toast::ToastPhase::Exiting
                })
                .unwrap_or(false);
            if !still {
                return;
            }
            cx.background_executor()
                .timer(Duration::from_millis(TOAST_EXIT_MS))
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.toast.finish_exit(generation);
                cx.notify();
            });
        })
        .detach();
    }

    fn handle_gallery_name_key(
        &mut self,
        event: &KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if event.keystroke.modifiers.control
            || event.keystroke.modifiers.platform
            || event.keystroke.modifiers.alt
        {
            return;
        }
        let action = apply_field_key(
            &mut self.state.gallery_name,
            &event.keystroke.key,
            event.keystroke.key_char.as_deref(),
        );
        cx.stop_propagation();
        match action {
            FieldKeyAction::Submit => self.start_upload(cx),
            FieldKeyAction::Blur => window.focus(&self.focus_handle),
            FieldKeyAction::Consumed => {}
        }
        cx.notify();
    }

    fn start_upload(&mut self, cx: &mut Context<Self>) {
        if self.state.upload_running {
            return;
        }
        self.state.gallery_name.clear_error();
        self.state.upload_message = None;
        let name = match validate_gallery_name(&self.state.gallery_name.value) {
            Ok(name) => name,
            Err(err) => {
                self.state.gallery_name.set_error(err.message());
                cx.notify();
                return;
            }
        };
        let jobs = self.state.index.kept_jobs();
        if jobs.is_empty() {
            self.state.gallery_name.set_error(NOTHING_TO_UPLOAD_ERROR);
            cx.notify();
            return;
        }
        let photos: Vec<KeptPhoto> = jobs
            .into_iter()
            .filter_map(|(id, path)| {
                let meta = self.state.index.get(id)?;
                Some(KeptPhoto {
                    path,
                    kind: meta.kind,
                    rating: meta.rating,
                })
            })
            .collect();
        if photos.is_empty() {
            self.state.gallery_name.set_error(NOTHING_TO_UPLOAD_ERROR);
            cx.notify();
            return;
        }
        let Some(mode) = self.state.upload_gallery_mode else {
            self.state.gallery_name.set_error("Choose Easy or Pro");
            cx.notify();
            return;
        };

        let progress = Arc::new(Mutex::new(UploadProgress::new(photos.len(), name.clone())));
        let preview_warning = Arc::new(Mutex::new(None::<String>));
        let cancel = Arc::new(AtomicBool::new(false));
        self.state.upload_running = true;
        self.state.gallery_name.disabled = true;
        self.state.upload_progress = Some(Arc::clone(&progress));
        self.state.status = format!("Uploading 0/{}…", photos.len()).into();
        cx.notify();

        let progress_poll = Arc::clone(&progress);
        let warning_poll = Arc::clone(&preview_warning);
        cx.spawn(async move |this, cx| {
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(80))
                    .await;
                let cont = this
                    .update(cx, |this, cx| {
                        if !this.state.upload_running {
                            return false;
                        }
                        if let Ok(guard) = progress_poll.lock() {
                            this.state.status =
                                format!("Uploading {}/{}…", guard.done, guard.total).into();
                        }
                        if let Ok(mut guard) = warning_poll.lock() {
                            if let Some(message) = guard.take() {
                                this.show_toast(ToastRequest::error(message), cx);
                            }
                        }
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

        let client = self.state.cloned_api_client();
        cx.spawn(async move |this, cx| {
            let progress_bg = Arc::clone(&progress);
            let warning_bg = Arc::clone(&preview_warning);
            let cancel_bg = Arc::clone(&cancel);
            let name_bg = name.clone();
            let result = cx
                .background_spawn(async move {
                    let mut client = match client {
                        Ok(client) => client,
                        Err(err) => {
                            return (None, upload::UploadOutcome::Failed(err.message));
                        }
                    };
                    let outcome = publish_kept_photos(
                        &mut client,
                        &name_bg,
                        mode,
                        &photos,
                        &progress_bg,
                        &cancel_bg,
                        &warning_bg,
                    );
                    (client.token().map(|value| value.to_string()), outcome)
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.upload_running = false;
                this.state.gallery_name.disabled = false;
                this.state.remember_api_token(result.0);
                match result.1 {
                    upload::UploadOutcome::DuplicateName => {
                        this.state
                            .gallery_name
                            .set_error(gallery_name::DUPLICATE_GALLERY_NAME_ERROR);
                        this.state.status = "Gallery name already exists".into();
                    }
                    upload::UploadOutcome::Failed(message) => {
                        this.show_toast(ToastRequest::error(message.clone()), cx);
                        this.state.status = message.into();
                    }
                    upload::UploadOutcome::PreviewWarning(message) => {
                        this.show_toast(ToastRequest::error(message), cx);
                        let uploaded = this
                            .state
                            .upload_progress
                            .as_ref()
                            .and_then(|progress| progress.lock().ok().map(|guard| guard.done))
                            .unwrap_or(0);
                        this.state.upload_message =
                            Some(format!("Uploaded {uploaded} photos to {name}"));
                        this.state.status = format!("Uploaded {uploaded} photos").into();
                        Self::spawn_disk_io(cx, gallery_data_cache::invalidate_list);
                    }
                    upload::UploadOutcome::Succeeded {
                        uploaded,
                        gallery_name,
                    } => {
                        this.state.upload_message =
                            Some(format!("Uploaded {uploaded} photos to {gallery_name}"));
                        this.state.status = format!("Uploaded {uploaded} photos").into();
                        this.show_toast(
                            ToastRequest::success(format!(
                                "Uploaded {uploaded} photos to {gallery_name}"
                            )),
                            cx,
                        );
                        Self::spawn_disk_io(cx, gallery_data_cache::invalidate_list);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn prompt_paths(
        &mut self,
        options: PathPromptOptions,
        cx: &mut Context<Self>,
        on_pick: impl FnOnce(&mut Self, Vec<PathBuf>, &mut Context<Self>) + 'static,
    ) {
        if !self.state.begin_picker() {
            return;
        }
        let receiver = cx.prompt_for_paths(options);
        cx.spawn(async move |this, cx| {
            let result = receiver.await;
            let _ = this.update(cx, |this, cx| match this.state.finish_picker(result) {
                PickerOutcome::Picked(paths) => on_pick(this, paths, cx),
                PickerOutcome::Error(message) => {
                    this.state.status = message.clone().into();
                    this.show_toast(ToastRequest::error(message), cx);
                    cx.notify();
                }
                PickerOutcome::Cancelled => {}
            });
        })
        .detach();
    }

    fn start_gallery_upload(&mut self, cx: &mut Context<Self>) {
        if self.state.upload_running {
            return;
        }
        if self.state.galleries.open.is_none() {
            self.show_toast(ToastRequest::error("Open a gallery first"), cx);
            return;
        }
        self.prompt_paths(
            PathPromptOptions {
                files: true,
                directories: false,
                multiple: true,
                prompt: Some("Upload".into()),
            },
            cx,
            |this, paths, cx| {
                this.upload_selected_gallery_paths(paths, cx);
            },
        );
    }

    fn upload_selected_gallery_paths(&mut self, paths: Vec<PathBuf>, cx: &mut Context<Self>) {
        if self.state.upload_running {
            return;
        }
        let Some(open) = self.state.galleries.open.clone() else {
            self.show_toast(ToastRequest::error("Open a gallery first"), cx);
            return;
        };
        let photos: Vec<KeptPhoto> = paths
            .into_iter()
            .filter_map(|path| {
                let kind = classify(&path)?;
                Some(KeptPhoto {
                    path,
                    kind,
                    rating: None,
                })
            })
            .collect();
        if photos.is_empty() {
            self.show_toast(ToastRequest::error("No photos selected"), cx);
            return;
        }

        let gallery_id = open.id.clone();
        let gallery_name = open.name.clone();
        let progress = Arc::new(Mutex::new(UploadProgress::new(
            photos.len(),
            gallery_name.clone(),
        )));
        let preview_warning = Arc::new(Mutex::new(None::<String>));
        let cancel = Arc::new(AtomicBool::new(false));
        self.state.upload_running = true;
        self.state.upload_message = None;
        self.state.upload_progress = Some(Arc::clone(&progress));
        self.state.status = format!("Uploading 0/{}…", photos.len()).into();
        cx.notify();

        let progress_poll = Arc::clone(&progress);
        let warning_poll = Arc::clone(&preview_warning);
        cx.spawn(async move |this, cx| {
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(80))
                    .await;
                let cont = this
                    .update(cx, |this, cx| {
                        if !this.state.upload_running {
                            return false;
                        }
                        if let Ok(guard) = progress_poll.lock() {
                            this.state.status =
                                format!("Uploading {}/{}…", guard.done, guard.total).into();
                        }
                        if let Ok(mut guard) = warning_poll.lock() {
                            if let Some(message) = guard.take() {
                                this.show_toast(ToastRequest::error(message), cx);
                            }
                        }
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

        let client = self.state.cloned_api_client();
        cx.spawn(async move |this, cx| {
            let progress_bg = Arc::clone(&progress);
            let warning_bg = Arc::clone(&preview_warning);
            let cancel_bg = Arc::clone(&cancel);
            let gallery_id_bg = gallery_id.clone();
            let gallery_name_bg = gallery_name.clone();
            let result = cx
                .background_spawn(async move {
                    let mut client = match client {
                        Ok(client) => client,
                        Err(err) => {
                            return (None, upload::UploadOutcome::Failed(err.message));
                        }
                    };
                    let outcome = append_photos_to_gallery(
                        &mut client,
                        &gallery_id_bg,
                        &gallery_name_bg,
                        &photos,
                        &progress_bg,
                        &cancel_bg,
                        &warning_bg,
                    );
                    (client.token().map(|value| value.to_string()), outcome)
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.upload_running = false;
                this.state.remember_api_token(result.0);
                match result.1 {
                    upload::UploadOutcome::DuplicateName => {
                        this.state.status = "Gallery name already exists".into();
                    }
                    upload::UploadOutcome::Failed(message) => {
                        this.show_toast(ToastRequest::error(message.clone()), cx);
                        this.state.status = message.into();
                    }
                    upload::UploadOutcome::PreviewWarning(message) => {
                        this.show_toast(ToastRequest::error(message), cx);
                        let uploaded = this
                            .state
                            .upload_progress
                            .as_ref()
                            .and_then(|progress| progress.lock().ok().map(|guard| guard.done))
                            .unwrap_or(0);
                        this.state.upload_message =
                            Some(format!("Uploaded {uploaded} photos to {gallery_name}"));
                        this.state.status = format!("Uploaded {uploaded} photos").into();
                        let gallery_id = gallery_id.clone();
                        Self::spawn_disk_io(cx, move || {
                            gallery_data_cache::invalidate_list();
                            gallery_data_cache::invalidate_gallery_photos(&gallery_id);
                        });
                        this.reload_open_gallery(cx, true);
                    }
                    upload::UploadOutcome::Succeeded {
                        uploaded,
                        gallery_name,
                    } => {
                        this.state.upload_message =
                            Some(format!("Uploaded {uploaded} photos to {gallery_name}"));
                        this.state.status = format!("Uploaded {uploaded} photos").into();
                        this.show_toast(
                            ToastRequest::success(format!(
                                "Uploaded {uploaded} photos to {gallery_name}"
                            )),
                            cx,
                        );
                        let gallery_id = gallery_id.clone();
                        Self::spawn_disk_io(cx, move || {
                            gallery_data_cache::invalidate_list();
                            gallery_data_cache::invalidate_gallery_photos(&gallery_id);
                        });
                        this.reload_open_gallery(cx, true);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn load_galleries(&mut self, cx: &mut Context<Self>, force: bool) {
        if self.state.galleries.galleries.is_empty() {
            self.state.galleries.loading = true;
            self.state.galleries.error = None;
        }
        self.state.galleries.request_gen = self.state.galleries.request_gen.wrapping_add(1);
        let request_gen = self.state.galleries.request_gen;
        let client = self.state.cloned_api_client();
        cx.notify();
        cx.spawn(async move |this, cx| {
            if !force {
                let cached = cx
                    .background_spawn(async { gallery_data_cache::read_list() })
                    .await;
                if let Some(galleries) = cached {
                    let _ = this.update(cx, |this, cx| {
                        if this.state.galleries.request_gen != request_gen {
                            return;
                        }
                        this.state.galleries.loading = false;
                        this.state.galleries.error = None;
                        this.state.galleries.galleries = Arc::new(galleries);
                        this.prefetch_gallery_images(cx);
                        this.evict_gallery_images();
                        cx.notify();
                    });
                }
            }
            let result = cx
                .background_spawn(async move {
                    let mut client = client?;
                    login_with_env(&mut client)?;
                    let galleries = client.list_galleries()?;
                    Ok::<_, api::ApiError>((client.token().map(str::to_string), galleries))
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                if this.state.galleries.request_gen != request_gen {
                    return;
                }
                this.state.galleries.loading = false;
                match result {
                    Ok((token, galleries)) => {
                        this.state.remember_api_token(token);
                        let galleries_for_cache = galleries.clone();
                        this.state.galleries.galleries = Arc::new(galleries);
                        this.prefetch_gallery_images(cx);
                        this.evict_gallery_images();
                        cx.spawn(async move |_, cx| {
                            cx.background_spawn(async move {
                                gallery_data_cache::prune_missing_galleries(&galleries_for_cache);
                                gallery_data_cache::write_list(&galleries_for_cache);
                            })
                            .await;
                        })
                        .detach();
                    }
                    Err(err) => {
                        if this.state.galleries.galleries.is_empty() {
                            this.state.galleries.error = Some(err.message.clone());
                        }
                        this.show_toast(ToastRequest::error(err.message), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn gallery_grid_width(&self) -> f32 {
        if self.state.galleries.grid_width > 1.0 {
            return self.state.galleries.grid_width;
        }
        self.state
            .galleries
            .photo_scroll
            .0
            .borrow()
            .last_item_size
            .map(|size| f32::from(size.item.width))
            .unwrap_or(0.0)
    }

    fn gallery_prefetch_photo_range(&self) -> std::ops::Range<usize> {
        let Some(open) = self.state.galleries.open.as_ref() else {
            return 0..0;
        };
        let columns = gallery_grid_columns(self.gallery_grid_width());
        let handle = self.state.galleries.photo_scroll.0.borrow();
        let scroll_y = -f32::from(handle.base_handle.offset().y);
        let rows = gallery_row_count(open.photos.len(), columns).max(1);
        let (viewport_h, row_h) = handle
            .last_item_size
            .map(|size| {
                (
                    f32::from(size.item.height),
                    f32::from(size.contents.height) / rows as f32,
                )
            })
            .unwrap_or((0.0, 0.0));
        gallery_visible_photo_range(
            open.photos.len(),
            columns,
            scroll_y,
            viewport_h,
            row_h,
            GALLERY_GRID_MARGIN_ROWS,
        )
    }

    fn reset_gallery_photo_scroll(&self) {
        self.state
            .galleries
            .photo_scroll
            .scroll_to_item(0, ScrollStrategy::Top);
    }

    fn gallery_image_window_stale(&self) -> bool {
        match (
            self.state.galleries.open.as_ref(),
            self.state.gallery_image_window.as_ref(),
        ) {
            (
                Some(open),
                Some(GalleryImageWindow::Open {
                    gallery_id,
                    start,
                    end,
                    photos_len,
                }),
            ) => {
                let range = self.gallery_prefetch_photo_range();
                open.id != *gallery_id
                    || range.start != *start
                    || range.end != *end
                    || open.photos.len() != *photos_len
            }
            (
                None,
                Some(GalleryImageWindow::List {
                    gallery_ids,
                    preview_urls,
                }),
            ) => {
                let galleries = self.state.galleries.galleries.as_ref();
                galleries.len() != gallery_ids.len()
                    || galleries
                        .iter()
                        .zip(gallery_ids.iter())
                        .any(|(gallery, id)| gallery.id != *id)
                    || galleries
                        .iter()
                        .zip(preview_urls.iter())
                        .any(|(gallery, url)| gallery.preview_url != *url)
            }
            _ => true,
        }
    }

    fn invalidate_gallery_image_queue(&mut self) {
        self.state.gallery_image_queue.clear();
        self.state.gallery_image_window = None;
    }

    fn rebuild_gallery_image_queue(&mut self) {
        self.state.gallery_image_queue.clear();
        let mut queued = Vec::new();
        if self.state.galleries.open.is_some() {
            let range = self.gallery_prefetch_photo_range();
            if let Some(open) = self.state.galleries.open.clone() {
                let gallery_id = open.id.clone();
                for photo in open.photos.get(range.clone()).unwrap_or(&[]) {
                    if let Some(url) = photo.thumb_url.clone().or_else(|| photo.url.clone()) {
                        if self.state.galleries.images.contains_key(&photo.id)
                            || self.state.galleries.images_in_flight.contains(&photo.id)
                        {
                            continue;
                        }
                        queued.push((photo.id.clone(), url, Some(gallery_id.clone())));
                    }
                }
                self.state.gallery_image_window = Some(GalleryImageWindow::Open {
                    gallery_id,
                    start: range.start,
                    end: range.end,
                    photos_len: open.photos.len(),
                });
            }
        } else {
            let gallery_ids = self
                .state
                .galleries
                .galleries
                .iter()
                .map(|gallery| gallery.id.clone())
                .collect();
            let preview_urls = self
                .state
                .galleries
                .galleries
                .iter()
                .map(|gallery| gallery.preview_url.clone())
                .collect();
            for gallery in self.state.galleries.galleries.iter() {
                let key = gallery_preview_image_key(&gallery.id);
                if self.state.galleries.images.contains_key(&key)
                    || self.state.galleries.images_in_flight.contains(&key)
                {
                    continue;
                }
                queued.push((
                    key,
                    gallery.preview_url.clone().unwrap_or_default(),
                    Some(gallery.id.clone()),
                ));
            }
            self.state.gallery_image_window = Some(GalleryImageWindow::List {
                gallery_ids,
                preview_urls,
            });
        }
        self.state.gallery_image_queue.extend(queued);
    }

    fn drain_gallery_image_queue(&mut self, cx: &mut Context<Self>) {
        while self.state.galleries.images_in_flight.len() < MAX_GALLERY_IMAGE_FETCHES {
            let Some((key, url, gallery_id)) = self.state.gallery_image_queue.pop_front() else {
                break;
            };
            self.request_remote_image(key, url, gallery_id, cx);
        }
    }

    fn prefetch_gallery_images(&mut self, cx: &mut Context<Self>) {
        if self.gallery_image_window_stale() {
            self.rebuild_gallery_image_queue();
        }
        self.drain_gallery_image_queue(cx);
    }

    fn request_remote_image(
        &mut self,
        key: String,
        url: String,
        gallery_id: Option<String>,
        cx: &mut Context<Self>,
    ) {
        if self.state.galleries.images.contains_key(&key)
            || self.state.galleries.images_in_flight.contains(&key)
            || self.state.galleries.images_in_flight.len() >= MAX_GALLERY_IMAGE_FETCHES
            || !self.state.galleries.images_in_flight.insert(key.clone())
        {
            return;
        }
        let client = self.state.cloned_api_client().ok();
        cx.spawn(async move |this, cx| {
            let decoded = cx
                .background_spawn({
                    let key = key.clone();
                    async move {
                        if let Some(gallery_id) = gallery_id.as_deref() {
                            if key.starts_with("gallery-") {
                                if let Some(raster) =
                                    gallery_data_cache::read_gallery_thumb(gallery_id)
                                {
                                    return Some(raster);
                                }
                            } else if let Some(raster) =
                                gallery_data_cache::read_photo_thumb(gallery_id, &key)
                            {
                                return Some(raster);
                            }
                        } else if let Some(raster) = gallery_data_cache::read_thumb(&key) {
                            return Some(raster);
                        }
                        let bytes = if let Some(bytes) = gallery_data_cache::read_image(&key) {
                            bytes
                        } else if url.is_empty() {
                            return None;
                        } else {
                            let client = client.as_ref()?;
                            client.fetch_bytes(&url).ok()?
                        };
                        let raster = decode_remote_thumb(&bytes, GALLERY_THUMB_MAX_EDGE).ok()?;
                        if let Some(gallery_id) = gallery_id.as_deref() {
                            if key.starts_with("gallery-") {
                                gallery_data_cache::write_gallery_thumb(gallery_id, &raster);
                            } else {
                                gallery_data_cache::write_photo_thumb(gallery_id, &key, &raster);
                            }
                        } else {
                            gallery_data_cache::write_thumb(&key, &raster);
                        }
                        Some(raster)
                    }
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.galleries.images_in_flight.remove(&key);
                if let Some(image) = decoded.and_then(raster_to_render_image) {
                    this.state.galleries.images_mut().insert(key, image);
                    this.evict_gallery_images();
                    cx.notify();
                }
                this.drain_gallery_image_queue(cx);
            });
        })
        .detach();
    }

    fn open_gallery(&mut self, id: String, name: String, cx: &mut Context<Self>) {
        self.state.galleries.reset_filters();
        self.state.galleries.open = Some(Arc::new(galleries::OpenGallery {
            id,
            name: name.clone(),
            photos: Vec::new(),
            has_more: true,
            total_count: 0,
            loading: false,
        }));
        self.state.galleries.rename.value = name;
        self.state.galleries.rename.clear_error();
        self.state.galleries.renaming = false;
        self.state.galleries.creating = false;
        self.state.galleries.create.value.clear();
        self.state.galleries.create.clear_error();
        self.state.galleries.selected_mut().clear();
        self.state.galleries.marquee = None;
        self.reset_gallery_photo_scroll();
        self.invalidate_gallery_image_queue();
        self.evict_gallery_images();
        self.reload_open_gallery(cx, false);
    }

    fn close_gallery(&mut self, cx: &mut Context<Self>) {
        self.state.galleries.open = None;
        self.invalidate_gallery_image_queue();
        self.state.galleries.renaming = false;
        self.state.galleries.creating = false;
        self.state.galleries.create.value.clear();
        self.state.galleries.create.clear_error();
        self.state.galleries.selected_mut().clear();
        self.state.galleries.marquee = None;
        self.reset_gallery_photo_scroll();
        self.evict_gallery_images();
        self.load_galleries(cx, false);
    }

    fn reload_open_gallery(&mut self, cx: &mut Context<Self>, force: bool) {
        if let Some(open) = self.state.galleries.open_mut() {
            open.photos.clear();
            open.has_more = true;
            open.loading = false;
        }
        self.invalidate_gallery_image_queue();
        self.reset_gallery_photo_scroll();
        if !force {
            if let Some(open) = self.state.galleries.open.as_ref() {
                let gallery_id = open.id.clone();
                let query = self.state.galleries.photo_query(0);
                let request_gen = self.state.galleries.request_gen.wrapping_add(1);
                self.state.galleries.request_gen = request_gen;
                cx.spawn(async move |this, cx| {
                    let cached = cx
                        .background_spawn({
                            let gallery_id = gallery_id.clone();
                            let query = query.clone();
                            async move { gallery_data_cache::read_photos(&gallery_id, &query) }
                        })
                        .await;
                    let _ = this.update(cx, |this, cx| {
                        if this.state.galleries.request_gen != request_gen {
                            return;
                        }
                        if let Some(cached) = cached {
                            if let Some(open) = this.state.galleries.open_mut() {
                                open.photos = cached.photos;
                                open.total_count = cached.total_count;
                                open.has_more = false;
                                open.loading = false;
                            }
                            if let Some(open) = this.state.galleries.open.clone() {
                                prune_selection(this.state.galleries.selected_mut(), &open.photos);
                            }
                            this.prefetch_gallery_images(cx);
                            this.evict_gallery_images();
                            cx.notify();
                        } else {
                            this.load_more_photos(cx);
                        }
                    });
                })
                .detach();
                return;
            }
        }
        self.load_more_photos(cx);
    }

    fn load_more_photos(&mut self, cx: &mut Context<Self>) {
        let Some(open) = self.state.galleries.open.as_ref() else {
            return;
        };
        if open.loading || (!open.photos.is_empty() && !should_load_more(open)) {
            return;
        }
        if !open.has_more {
            return;
        }
        let gallery_id = open.id.clone();
        let offset = open.photos.len() as u32;
        let query = self.state.galleries.photo_query(offset);
        if let Some(open) = self.state.galleries.open_mut() {
            open.loading = true;
        }
        self.state.galleries.request_gen = self.state.galleries.request_gen.wrapping_add(1);
        let request_gen = self.state.galleries.request_gen;
        let client = self.state.cloned_api_client();
        cx.notify();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let client = client?;
                    client.list_photos(&gallery_id, &query)
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                if this.state.galleries.request_gen != request_gen {
                    return;
                }
                if let Some(open) = this.state.galleries.open_mut() {
                    open.loading = false;
                    match result {
                        Ok(page) => {
                            open.has_more = page.has_more && !page.page.is_empty();
                            open.total_count = page.total_count;
                            append_unique_photos(&mut open.photos, page.page);
                        }
                        Err(err) => {
                            this.show_toast(ToastRequest::error(err.message), cx);
                        }
                    }
                }
                if let Some(open) = this.state.galleries.open.as_ref() {
                    if !open.loading && !open.has_more {
                        let query = this.state.galleries.photo_query(0);
                        let gallery_id = open.id.clone();
                        let photos = open.photos.clone();
                        let total_count = open.total_count;
                        cx.spawn(async move |_, cx| {
                            cx.background_spawn(async move {
                                gallery_data_cache::write_photos(
                                    &gallery_id,
                                    &query,
                                    &photos,
                                    total_count,
                                );
                            })
                            .await;
                        })
                        .detach();
                    }
                }
                this.prefetch_gallery_images(cx);
                this.evict_gallery_images();
                if let Some(open) = this.state.galleries.open.clone() {
                    prune_selection(this.state.galleries.selected_mut(), &open.photos);
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn set_gallery_sort(&mut self, sort: GallerySort, cx: &mut Context<Self>) {
        if self.state.galleries.sort == sort {
            return;
        }
        self.state.galleries.sort = sort;
        self.reload_open_gallery(cx, false);
    }

    fn set_gallery_rating_filter(&mut self, rating: u8, cx: &mut Context<Self>) {
        self.state.galleries.min_rating = if self.state.galleries.min_rating == Some(rating) {
            None
        } else {
            Some(rating)
        };
        self.reload_open_gallery(cx, false);
    }

    fn set_gallery_color_filter(&mut self, color: GalleryColor, cx: &mut Context<Self>) {
        self.state.galleries.color = if self.state.galleries.color == Some(color) {
            None
        } else {
            Some(color)
        };
        self.reload_open_gallery(cx, false);
    }

    fn apply_gallery_search(&mut self, cx: &mut Context<Self>) {
        self.reload_open_gallery(cx, false);
    }

    fn start_new_gallery(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.state.galleries.creating_running {
            return;
        }
        self.state.galleries.creating = true;
        self.state.gallery_create_mode = None;
        self.state.galleries.create.value.clear();
        self.state.galleries.create.clear_error();
        window.focus(&self.gallery_create_focus);
        cx.notify();
    }

    fn cancel_new_gallery(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if !self.state.galleries.creating || self.state.galleries.creating_running {
            return;
        }
        self.state.galleries.creating = false;
        self.state.gallery_create_mode = None;
        self.state.galleries.create.value.clear();
        self.state.galleries.create.clear_error();
        window.focus(&self.focus_handle);
        cx.notify();
    }

    fn save_new_gallery(&mut self, cx: &mut Context<Self>) {
        if self.state.galleries.creating_running {
            return;
        }
        let name = match validate_gallery_name(&self.state.galleries.create.value) {
            Ok(name) => name,
            Err(err) => {
                self.state.galleries.create.set_error(err.message());
                cx.notify();
                return;
            }
        };
        let Some(mode) = self.state.gallery_create_mode else {
            self.state.galleries.create.set_error("Choose Easy or Pro");
            cx.notify();
            return;
        };
        if is_duplicate_gallery_name(
            &name,
            self.state
                .galleries
                .galleries
                .iter()
                .map(|gallery| gallery.name.as_str()),
        ) {
            self.state
                .galleries
                .create
                .set_error(DUPLICATE_GALLERY_NAME_ERROR);
            cx.notify();
            return;
        }
        self.state.galleries.creating_running = true;
        self.state.galleries.create.clear_error();
        cx.notify();
        let client = self.state.cloned_api_client();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let mut client = client?;
                    login_with_env(&mut client)?;
                    let gallery = client.create_gallery(&name, mode)?;
                    Ok::<_, api::ApiError>((client.token().map(str::to_string), gallery))
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.galleries.creating_running = false;
                match result {
                    Ok((token, gallery)) => {
                        this.state.remember_api_token(token);
                        this.state
                            .galleries
                            .galleries_mut()
                            .insert(0, gallery.clone());
                        let galleries = this.state.galleries.galleries.as_ref().clone();
                        Self::spawn_disk_io(cx, move || {
                            gallery_data_cache::write_list(&galleries);
                        });
                        this.state.galleries.creating = false;
                        this.state.gallery_create_mode = None;
                        this.state.galleries.create.value.clear();
                        this.state.galleries.create.clear_error();
                        this.open_gallery(gallery.id, gallery.name, cx);
                    }
                    Err(err) if err.is_conflict() => {
                        this.state
                            .galleries
                            .create
                            .set_error(DUPLICATE_GALLERY_NAME_ERROR);
                        cx.notify();
                    }
                    Err(err) => {
                        this.show_toast(ToastRequest::error(err.message), cx);
                        cx.notify();
                    }
                }
            });
        })
        .detach();
    }

    fn start_gallery_rename(&mut self, cx: &mut Context<Self>) {
        if let Some(open) = self.state.galleries.open.as_ref() {
            self.state.galleries.rename.value = open.name.clone();
            self.state.galleries.rename.clear_error();
            self.state.galleries.renaming = true;
            cx.notify();
        }
    }

    fn save_gallery_rename(&mut self, cx: &mut Context<Self>) {
        let Some(open) = self.state.galleries.open.as_ref() else {
            return;
        };
        let id = open.id.clone();
        let name = match validate_gallery_name(&self.state.galleries.rename.value) {
            Ok(name) => name,
            Err(err) => {
                self.state.galleries.rename.set_error(err.message());
                cx.notify();
                return;
            }
        };
        let client = self.state.cloned_api_client();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let mut client = client?;
                    login_with_env(&mut client)?;
                    let gallery = client.rename_gallery(&id, &name)?;
                    Ok::<_, api::ApiError>((client.token().map(str::to_string), gallery))
                })
                .await;
            let _ = this.update(cx, |this, cx| match result {
                Ok((token, gallery)) => {
                    this.state.remember_api_token(token);
                    if let Some(open) = this.state.galleries.open_mut() {
                        open.name = gallery.name.clone();
                    }
                    if let Some(card) = this
                        .state
                        .galleries
                        .galleries_mut()
                        .iter_mut()
                        .find(|card| card.id == gallery.id)
                    {
                        card.name = gallery.name;
                    }
                    let galleries = this.state.galleries.galleries.as_ref().clone();
                    Self::spawn_disk_io(cx, move || {
                        gallery_data_cache::write_list(&galleries);
                    });
                    this.state.galleries.renaming = false;
                    this.state.galleries.rename.clear_error();
                    cx.notify();
                }
                Err(err) if err.is_conflict() => {
                    this.state
                        .galleries
                        .rename
                        .set_error(gallery_name::DUPLICATE_GALLERY_NAME_ERROR);
                    cx.notify();
                }
                Err(err) => {
                    this.show_toast(ToastRequest::error(err.message), cx);
                    cx.notify();
                }
            });
        })
        .detach();
    }

    fn ask_delete_gallery(&mut self, id: String, name: String, cx: &mut Context<Self>) {
        self.state.galleries.confirm = Some(ConfirmDelete::Gallery { id, name });
        cx.notify();
    }

    fn ask_delete_photo(&mut self, id: String, filename: String, cx: &mut Context<Self>) {
        self.state.galleries.confirm = Some(ConfirmDelete::Photo { id, filename });
        cx.notify();
    }

    fn gallery_shortcuts_active(&self, window: &Window) -> bool {
        self.state.mode == Mode::Galleries
            && self.state.galleries.open.is_some()
            && self.state.galleries.confirm.is_none()
            && !self.state.galleries.creating
            && !self.gallery_search_focus.is_focused(window)
            && !self.gallery_rename_focus.is_focused(window)
            && !self.gallery_create_focus.is_focused(window)
    }

    fn gallery_card_bounds(&self) -> Vec<(String, CardRect)> {
        self.state
            .galleries
            .card_bounds
            .lock()
            .map(|bounds| bounds.clone())
            .unwrap_or_default()
    }

    fn remove_open_gallery_photos(&mut self, ids: &[String]) {
        let removed: HashSet<String> = ids.iter().cloned().collect();
        if let Some(open) = self.state.galleries.open_mut() {
            let before = open.photos.len();
            open.photos.retain(|photo| !removed.contains(&photo.id));
            let deleted = before.saturating_sub(open.photos.len()) as u32;
            open.total_count = open.total_count.saturating_sub(deleted);
        }
        for id in ids {
            self.state.galleries.selected_mut().remove(id);
            self.state.galleries.images_mut().remove(id);
        }
        self.invalidate_gallery_image_queue();
        if let Some(open) = self.state.galleries.open.as_ref() {
            let query = self.state.galleries.photo_query(0);
            let gallery_id = open.id.clone();
            let photos = open.photos.clone();
            let total_count = open.total_count;
            std::thread::spawn(move || {
                gallery_data_cache::invalidate_list();
                gallery_data_cache::invalidate_gallery_photos(&gallery_id);
                gallery_data_cache::write_photos(&gallery_id, &query, &photos, total_count);
            });
        } else {
            std::thread::spawn(gallery_data_cache::invalidate_list);
        }
    }

    fn start_gallery_marquee(
        &mut self,
        event: &MouseDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.state.galleries.open.is_none()
            || self.state.galleries.confirm.is_some()
            || self.state.galleries.creating
        {
            return;
        }
        window.focus(&self.focus_handle);
        let x = f32::from(event.position.x);
        let y = f32::from(event.position.y);
        let bounds = self.gallery_card_bounds();
        let origin_id = photo_id_at(&bounds, x, y);
        let additive = event.modifiers.secondary();
        if !additive && origin_id.is_none() {
            self.state.galleries.selected_mut().clear();
        }
        self.state.galleries.marquee = Some(GalleryMarquee {
            start_x: x,
            start_y: y,
            current_x: x,
            current_y: y,
            additive,
            dragging: false,
            origin_id,
            base_selection: (*self.state.galleries.selected).clone(),
        });
        cx.stop_propagation();
        cx.notify();
    }

    fn update_gallery_marquee(&mut self, pos: Point<Pixels>, cx: &mut Context<Self>) {
        let Some(marquee) = self.state.galleries.marquee.as_mut() else {
            return;
        };
        marquee.current_x = f32::from(pos.x);
        marquee.current_y = f32::from(pos.y);
        if !marquee.dragging
            && drag_exceeds_threshold(
                marquee.start_x,
                marquee.start_y,
                marquee.current_x,
                marquee.current_y,
            )
        {
            marquee.dragging = true;
        }
        if !marquee.dragging {
            return;
        }
        let additive = marquee.additive;
        let base = marquee.base_selection.clone();
        let rect = marquee.rect();
        let hit = photo_ids_in_marquee(&self.gallery_card_bounds(), rect);
        self.state.galleries.selected = Arc::new(if additive {
            base.union(&hit).cloned().collect()
        } else {
            hit
        });
        cx.notify();
    }

    fn end_gallery_marquee(&mut self, pos: Point<Pixels>, cx: &mut Context<Self>) {
        let Some(mut marquee) = self.state.galleries.marquee.take() else {
            return;
        };
        marquee.current_x = f32::from(pos.x);
        marquee.current_y = f32::from(pos.y);
        if marquee.dragging
            || drag_exceeds_threshold(
                marquee.start_x,
                marquee.start_y,
                marquee.current_x,
                marquee.current_y,
            )
        {
            let hit = photo_ids_in_marquee(&self.gallery_card_bounds(), marquee.rect());
            self.state.galleries.selected = Arc::new(if marquee.additive {
                marquee.base_selection.union(&hit).cloned().collect()
            } else {
                hit
            });
        } else if let Some(id) = marquee.origin_id {
            if marquee.additive {
                if !self.state.galleries.selected_mut().remove(&id) {
                    self.state.galleries.selected_mut().insert(id);
                }
            } else {
                self.state.galleries.selected_mut().clear();
                self.state.galleries.selected_mut().insert(id);
            }
        } else if !marquee.additive {
            self.state.galleries.selected_mut().clear();
        }
        cx.notify();
    }

    fn copy_gallery_photos(&mut self, cx: &mut Context<Self>) {
        self.store_gallery_clipboard(ClipboardMode::Copy, cx);
    }

    fn cut_gallery_photos(&mut self, cx: &mut Context<Self>) {
        self.store_gallery_clipboard(ClipboardMode::Cut, cx);
    }

    fn store_gallery_clipboard(&mut self, mode: ClipboardMode, cx: &mut Context<Self>) {
        let Some(open) = self.state.galleries.open.as_ref() else {
            return;
        };
        if self.state.galleries.selected.is_empty() {
            self.show_toast(ToastRequest::error("No photos selected"), cx);
            return;
        }
        let photo_ids: Vec<String> = open
            .photos
            .iter()
            .filter(|photo| self.state.galleries.selected.contains(&photo.id))
            .map(|photo| photo.id.clone())
            .collect();
        if photo_ids.is_empty() {
            self.show_toast(ToastRequest::error("No photos selected"), cx);
            return;
        }
        let count = photo_ids.len();
        self.state.galleries.clipboard = Some(GalleryClipboard {
            mode,
            photo_ids,
            source_gallery_id: open.id.clone(),
        });
        let verb = if mode == ClipboardMode::Cut {
            "Cut"
        } else {
            "Copied"
        };
        self.show_toast(
            ToastRequest::success(format!(
                "{verb} {count} photo{}",
                if count == 1 { "" } else { "s" }
            )),
            cx,
        );
    }

    fn paste_gallery_photos(&mut self, cx: &mut Context<Self>) {
        if self.state.galleries.transfer_running {
            return;
        }
        let Some(open) = self.state.galleries.open.as_ref() else {
            self.show_toast(ToastRequest::error("Open a gallery first"), cx);
            return;
        };
        let Some(clipboard) = self.state.galleries.clipboard.clone() else {
            return;
        };
        if clipboard.photo_ids.is_empty() {
            return;
        }
        if clipboard.mode == ClipboardMode::Cut && clipboard.source_gallery_id == open.id {
            self.show_toast(
                ToastRequest::error("Photos are already in this gallery"),
                cx,
            );
            return;
        }
        let gallery_id = open.id.clone();
        let source_gallery_id = clipboard.source_gallery_id.clone();
        let photo_ids = clipboard.photo_ids.clone();
        let is_move = clipboard.mode == ClipboardMode::Cut;
        let client = self.state.cloned_api_client();
        self.state.galleries.transfer_running = true;
        cx.notify();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let mut client = client?;
                    login_with_env(&mut client)?;
                    let count = if is_move {
                        client.move_photos(&photo_ids, &gallery_id)?
                    } else {
                        client.copy_photos(&photo_ids, &gallery_id)?
                    };
                    Ok::<_, api::ApiError>((client.token().map(str::to_string), count))
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.galleries.transfer_running = false;
                match result {
                    Ok((token, count)) => {
                        this.state.remember_api_token(token);
                        let source_gallery_id = source_gallery_id.clone();
                        let open_gallery_id = this
                            .state
                            .galleries
                            .open
                            .as_ref()
                            .map(|open| open.id.clone());
                        Self::spawn_disk_io(cx, move || {
                            gallery_data_cache::invalidate_list();
                            gallery_data_cache::invalidate_gallery_photos(&source_gallery_id);
                            if let Some(open_gallery_id) = open_gallery_id {
                                gallery_data_cache::invalidate_gallery_photos(&open_gallery_id);
                            }
                        });
                        if is_move {
                            this.state.galleries.clipboard = None;
                            this.state.galleries.selected_mut().clear();
                        }
                        this.reload_open_gallery(cx, true);
                        this.load_galleries(cx, true);
                        let verb = if is_move { "Moved" } else { "Copied" };
                        this.show_toast(
                            ToastRequest::success(format!(
                                "{verb} {count} photo{}",
                                if count == 1 { "" } else { "s" }
                            )),
                            cx,
                        );
                    }
                    Err(err) => {
                        this.show_toast(ToastRequest::error(err.message), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    fn ask_delete_selected_photos(&mut self, cx: &mut Context<Self>) {
        if self.state.galleries.selected.is_empty() {
            return;
        }
        let ids: Vec<String> = self.state.galleries.selected.iter().cloned().collect();
        self.state.galleries.confirm = Some(ConfirmDelete::Photos { ids });
        cx.notify();
    }

    fn clear_gallery_selection(&mut self, cx: &mut Context<Self>) {
        if self.state.mode != Mode::Galleries || self.state.galleries.open.is_none() {
            return;
        }
        if self.state.galleries.selected.is_empty() && self.state.galleries.marquee.is_none() {
            return;
        }
        self.state.galleries.selected_mut().clear();
        self.state.galleries.marquee = None;
        cx.notify();
    }

    fn cancel_confirm(&mut self, cx: &mut Context<Self>) {
        self.state.galleries.confirm = None;
        cx.notify();
    }

    fn confirm_delete(&mut self, cx: &mut Context<Self>) {
        let Some(confirm) = self.state.galleries.confirm.take() else {
            return;
        };
        let client = self.state.cloned_api_client();
        cx.notify();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn({
                    let confirm = confirm.clone();
                    async move {
                        let mut client = client?;
                        login_with_env(&mut client)?;
                        match &confirm {
                            ConfirmDelete::Gallery { id, .. } => client.delete_gallery(id)?,
                            ConfirmDelete::Photo { id, .. } => client.delete_photo(id)?,
                            ConfirmDelete::Photos { ids } => client.delete_photos(ids)?,
                        }
                        Ok::<_, api::ApiError>((client.token().map(str::to_string), confirm))
                    }
                })
                .await;
            let _ = this.update(cx, |this, cx| match result {
                Ok((token, confirm)) => {
                    this.state.remember_api_token(token);
                    match confirm {
                        ConfirmDelete::Gallery { id, .. } => {
                            this.state
                                .galleries
                                .galleries_mut()
                                .retain(|gallery| gallery.id != id);
                            this.invalidate_gallery_image_queue();
                            if this
                                .state
                                .galleries
                                .open
                                .as_ref()
                                .is_some_and(|open| open.id == id)
                            {
                                this.state.galleries.open = None;
                            }
                            let gallery_id = id.clone();
                            Self::spawn_disk_io(cx, move || {
                                gallery_data_cache::invalidate_list();
                                gallery_data_cache::invalidate_gallery_photos(&gallery_id);
                                gallery_data_cache::invalidate_gallery_thumbs(&gallery_id);
                            });
                            this.load_galleries(cx, true);
                        }
                        ConfirmDelete::Photo { id, .. } => {
                            this.remove_open_gallery_photos(&[id]);
                        }
                        ConfirmDelete::Photos { ids } => {
                            this.remove_open_gallery_photos(&ids);
                        }
                    }
                    cx.notify();
                }
                Err(err) => {
                    this.show_toast(ToastRequest::error(err.message), cx);
                    cx.notify();
                }
            });
        })
        .detach();
    }

    fn handle_gallery_field_key(
        &mut self,
        event: &KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
        field: GalleryField,
    ) {
        if event.keystroke.modifiers.control
            || event.keystroke.modifiers.platform
            || event.keystroke.modifiers.alt
        {
            return;
        }
        let action = match field {
            GalleryField::Rename => apply_field_key(
                &mut self.state.galleries.rename,
                &event.keystroke.key,
                event.keystroke.key_char.as_deref(),
            ),
            GalleryField::Create => apply_field_key(
                &mut self.state.galleries.create,
                &event.keystroke.key,
                event.keystroke.key_char.as_deref(),
            ),
            GalleryField::Search => apply_field_key(
                &mut self.state.galleries.search,
                &event.keystroke.key,
                event.keystroke.key_char.as_deref(),
            ),
        };
        cx.stop_propagation();
        match action {
            FieldKeyAction::Submit => match field {
                GalleryField::Rename => self.save_gallery_rename(cx),
                GalleryField::Create => self.save_new_gallery(cx),
                GalleryField::Search => self.apply_gallery_search(cx),
            },
            FieldKeyAction::Blur => {
                if field == GalleryField::Create {
                    self.cancel_new_gallery(window, cx);
                    return;
                }
                window.focus(&self.focus_handle);
            }
            FieldKeyAction::Consumed => {
                if field == GalleryField::Search {
                    self.apply_gallery_search(cx);
                }
            }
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
                    .compress
                    .as_ref()
                    .is_some_and(|c| c.running.is_some())
                {
                    return;
                }
                if let Some(path) = paths.into_iter().next()
                    && let Some(s) = this.state.compress.as_mut()
                {
                    s.dest_dir = path;
                    cx.notify();
                }
            },
        );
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

    fn set_header_filter(&mut self, filter: HeaderFilter, cx: &mut Context<Self>) {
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

    fn toggle_pair_sync(&mut self, cx: &mut Context<Self>) {
        self.state.pair_sync = !self.state.pair_sync;
        cx.notify();
    }

    fn toggle_keep(&mut self, cx: &mut Context<Self>) {
        self.set_cull_mark(CullMark::Kept, cx);
    }

    fn set_cull_mark(&mut self, mark: CullMark, cx: &mut Context<Self>) {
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

    fn refilter_strip(&mut self, cx: &mut Context<Self>) {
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

    fn select_all(&mut self, cx: &mut Context<Self>) {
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

    fn deselect_all(&mut self, cx: &mut Context<Self>) {
        if self.state.mode == Mode::Galleries {
            self.state.galleries.selected_mut().clear();
            cx.notify();
        }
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
        self.persist_selection(cx);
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
        let current_meta = self
            .state
            .visible_meta(self.state.cursor)
            .map(|m| (m.id, m.pair));
        if let Some(session) = self.state.cull.as_mut() {
            session.pool = None;
        }
        self.state.rebuild_visible();
        if let Some((cur_id, pair_id)) = current_meta {
            if let Some(pos) = self.state.visible_pos_of(cur_id) {
                self.state.cursor = pos;
            } else if let Some(sib_id) = pair_id
                && let Some(pos) = self.state.visible_pos_of(sib_id)
            {
                self.state.cursor = pos;
            }
        }
        self.ensure_cursor_in_strip();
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
        let jobs = self.state.index.kept_jobs_with_pairs(self.state.pair_sync);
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
                            this.persist_selection(cx);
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

    fn persist_selection(&mut self, cx: &mut Context<Self>) {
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

    fn gallery_visible_image_ids(&self) -> HashSet<String> {
        if let Some(open) = self.state.galleries.open.as_ref() {
            let photo_ids: HashSet<&str> =
                open.photos.iter().map(|photo| photo.id.as_str()).collect();
            self.gallery_card_bounds()
                .into_iter()
                .map(|(id, _)| id)
                .filter(|id| photo_ids.contains(id.as_str()))
                .collect()
        } else {
            gallery_list_image_keep_ids(&self.state.galleries.galleries)
        }
    }

    fn gallery_image_keep_ids(&self) -> HashSet<String> {
        let visible = self.gallery_visible_image_ids();
        if let Some(open) = self.state.galleries.open.as_ref() {
            gallery_open_image_keep_ids(
                &open.photos,
                self.gallery_prefetch_photo_range(),
                visible.iter().map(String::as_str),
            )
        } else {
            gallery_list_image_keep_ids(&self.state.galleries.galleries)
        }
    }

    fn evict_gallery_images(&mut self) {
        let keep = self.gallery_image_keep_ids();
        let pinned = self.gallery_visible_image_ids();
        evict_gallery_image_map(
            self.state.galleries.images_mut(),
            &keep,
            &pinned,
            GALLERY_IMAGE_MEM_CAP,
        );
    }

    fn prefetch_all_ratings(&mut self, cx: &mut Context<Self>) {
        self.state.rating_cancel.store(true, Ordering::Relaxed);
        self.state.ratings_gen = self.state.ratings_gen.wrapping_add(1);
        let ratings_gen = self.state.ratings_gen;
        let folder_gen = self.state.folder_gen;
        let cancel = Arc::new(AtomicBool::new(false));
        self.state.rating_cancel = Arc::clone(&cancel);
        let jobs = rating_prefetch_jobs(&self.state);
        if jobs.is_empty() {
            return;
        }
        cx.spawn(async move |this, cx| {
            let loaded = cx
                .background_spawn(async move { read_ratings_bounded(jobs, cancel) })
                .await;
            let _ = this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen || this.state.ratings_gen != ratings_gen {
                    return;
                }
                for (id, rating) in loaded {
                    if this
                        .state
                        .index
                        .get(id)
                        .is_some_and(|meta| !meta.rating_loaded)
                    {
                        this.state.index.set_rating(id, rating);
                    }
                }
                this.refilter_strip(cx);
                cx.notify();
            });
        })
        .detach();
    }

    fn open_folder(&mut self, cx: &mut Context<Self>) {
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

    fn load_folder(&mut self, path: PathBuf, cx: &mut Context<Self>) {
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

    fn rate_current(&mut self, stars: u8, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        let folder_gen = self.state.folder_gen;
        let Some(&raw_idx) = self.state.visible.get(self.state.cursor) else {
            return;
        };
        let Some((id, path, kind, pair, next)) =
            self.state.index.get_index_mut(raw_idx).map(|meta| {
                let next = if meta.rating == Some(stars) {
                    None
                } else {
                    Some(stars)
                };
                meta.rating = next;
                meta.rating_loaded = true;
                (meta.id, meta.path.clone(), meta.kind, meta.pair, next)
            })
        else {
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
        self.refilter_strip(cx);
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
            let rating = cx.background_spawn(async move { read_rating(&path) }).await;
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
                this.refilter_strip(cx);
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
        if jobs.is_empty() {
            return;
        }

        cx.spawn(async move |this, cx| {
            let decoded = cx
                .background_spawn(async move { load_thumbs_parallel(jobs, THUMB_MAX_EDGE) })
                .await;
            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                let mut inserted = false;
                for (id, result) in decoded {
                    this.state.thumbs_in_flight.remove(&id);
                    match result.ok().and_then(raster_to_render_image) {
                        Some(image) => {
                            this.insert_thumb(id, image);
                            inserted = true;
                        }
                        None => {
                            this.state.thumb_failed.insert(id);
                        }
                    }
                }
                if inserted {
                    cx.notify();
                }
                this.pump_thumbs(cx);
            })
            .ok();
        })
        .detach();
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
        let thumbs: Vec<(
            usize,
            PhotoId,
            Option<Arc<RenderImage>>,
            Option<CullMark>,
            bool,
        )> = (start..end)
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
        let unrated_count = self.state.index.unrated_count();
        let header_filter = self.state.header_filter;
        let pair_sync = self.state.pair_sync;
        let zoom = self.state.zoom;
        let pan_x = self.state.pan_x;
        let pan_y = self.state.pan_y;
        let kept_count = self.state.index.kept_count();
        let folder_open = self.state.index.root().is_some();
        let current_rejected = current_meta.is_some_and(|m| m.cull == Some(CullMark::Rejected));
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
        let name_focused = self.gallery_name_focus.is_focused(window);
        let search_focused = self.gallery_search_focus.is_focused(window);
        let rename_focused = self.gallery_rename_focus.is_focused(window);
        let create_focused = self.gallery_create_focus.is_focused(window);
        let upload_progress = self
            .state
            .upload_progress
            .as_ref()
            .and_then(|progress| progress.lock().ok().map(|guard| guard.clone()));
        let gallery_ui = GalleryUi {
            galleries: Arc::clone(&self.state.galleries.galleries),
            open: self.state.galleries.open.clone(),
            images: Arc::clone(&self.state.galleries.images),
            loading: self.state.galleries.loading,
            error: self.state.galleries.error.clone(),
            sort: self.state.galleries.sort,
            min_rating: self.state.galleries.min_rating,
            color: self.state.galleries.color,
            search: self.state.galleries.search.value.clone(),
            search_error: self.state.galleries.search.error.clone(),
            search_focused,
            rename: self.state.galleries.rename.value.clone(),
            rename_error: self.state.galleries.rename.error.clone(),
            rename_focused,
            renaming: self.state.galleries.renaming,
            create: self.state.galleries.create.value.clone(),
            create_error: self.state.galleries.create.error.clone(),
            create_focused,
            create_mode: self.state.gallery_create_mode,
            creating: self.state.galleries.creating,
            creating_running: self.state.galleries.creating_running,
            confirm: self.state.galleries.confirm.clone(),
            uploading: self.state.upload_running,
            upload_progress: upload_progress.clone(),
            upload_message: self.state.upload_message.clone(),
            selected: Arc::clone(&self.state.galleries.selected),
            clipboard: self.state.galleries.clipboard.clone(),
            marquee: self.state.galleries.marquee.clone(),
            card_bounds: Arc::clone(&self.state.galleries.card_bounds),
            photo_scroll: self.state.galleries.photo_scroll.clone(),
            grid_width: self.gallery_grid_width(),
        };
        let upload_ui = UploadSidebarInfo {
            name: self.state.gallery_name.value.clone(),
            error: self.state.gallery_name.error.clone(),
            disabled: self.state.gallery_name.disabled || self.state.upload_running,
            focused: name_focused,
            running: self.state.upload_running,
            progress: upload_progress,
            message: self.state.upload_message.clone(),
            kept_count,
            mode: self.state.upload_gallery_mode,
        };
        let toast_layer = toast_overlay(&self.state.toast);

        div()
            .relative()
            .track_focus(&self.focus_handle)
            .size_full()
            .flex()
            .flex_col()
            .bg(rgb(0x0d0d0d))
            .text_color(rgb(0xe8e6e1))
            .text_sm()
            .key_context(
                if name_focused || search_focused || rename_focused || create_focused {
                    "GalleryName"
                } else if comparing {
                    "Compare"
                } else {
                    "Desk"
                },
            )
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|this, _, window, _| {
                    if this.gallery_name_focus.is_focused(window)
                        || this.gallery_search_focus.is_focused(window)
                        || this.gallery_rename_focus.is_focused(window)
                        || this.gallery_create_focus.is_focused(window)
                    {
                        window.focus(&this.focus_handle);
                    }
                }),
            )
            .on_mouse_move(cx.listener(|this, event: &MouseMoveEvent, _, cx| {
                if event.dragging() {
                    this.update_gallery_marquee(event.position, cx);
                }
            }))
            .on_mouse_up(
                MouseButton::Left,
                cx.listener(|this, event: &MouseUpEvent, _, cx| {
                    this.end_gallery_marquee(event.position, cx);
                }),
            )
            .on_mouse_up_out(
                MouseButton::Left,
                cx.listener(|this, event: &MouseUpEvent, _, cx| {
                    this.end_gallery_marquee(event.position, cx);
                }),
            )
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
            .on_action(cx.listener(|this, _: &CopyGalleryPhotos, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.copy_gallery_photos(cx);
                }
            }))
            .on_action(cx.listener(|this, _: &CutGalleryPhotos, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.cut_gallery_photos(cx);
                }
            }))
            .on_action(cx.listener(|this, _: &PasteGalleryPhotos, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.paste_gallery_photos(cx);
                }
            }))
            .on_action(cx.listener(|this, _: &DeleteGalleryPhotos, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.ask_delete_selected_photos(cx);
                }
            }))
            .on_action(cx.listener(|this, _: &ClearGallerySelection, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.clear_gallery_selection(cx);
                }
            }))
            .child(
                div()
                    .flex_1()
                    .min_h_0()
                    .flex()
                    .flex_row()
                    .bg(rgb(0x0a0a0a))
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
                    } else if mode == Mode::Galleries {
                        gallery_stage(gallery_ui.clone(), cx).into_any_element()
                    } else {
                        stage(
                            preview,
                            current_thumb,
                            current_name.clone(),
                            zoom,
                            pan_x,
                            pan_y,
                            cx,
                        )
                        .into_any_element()
                    })
                    .child(inspector(
                        folder_label.clone(),
                        mode,
                        comparing,
                        &current_name,
                        rating,
                        current_kept,
                        current_rejected,
                        pair_sync,
                        pair_count,
                        header_filter,
                        kept_count,
                        unrated_count,
                        photo_count,
                        cull_ui,
                        compress_ui,
                        upload_ui,
                        gallery_ui.clone(),
                        self.gallery_name_focus.clone(),
                        self.gallery_search_focus.clone(),
                        self.gallery_rename_focus.clone(),
                        cx,
                    )),
            )
            .when(mode != Mode::Galleries, |el| {
                el.child(filmstrip(thumbs, cursor, compare_a, compare_b, cx))
            })
            .child(page_bar(
                mode,
                folder_open,
                photo_count,
                cursor,
                kept_count,
                cx,
            ))
            .when_some(toast_layer, |el, toast| el.child(toast))
            .when(gallery_ui.creating, |el| {
                el.child(create_gallery_overlay(
                    gallery_ui.clone(),
                    self.gallery_create_focus.clone(),
                    cx,
                ))
            })
            .when_some(gallery_ui.confirm.clone(), |el, confirm| {
                el.child(confirm_overlay(confirm, cx))
            })
            .when_some(
                gallery_ui
                    .marquee
                    .as_ref()
                    .filter(|marquee| marquee.dragging)
                    .cloned(),
                |el, marquee| el.child(marquee_overlay(marquee)),
            )
    }
}

fn upload_sidebar(
    upload: UploadSidebarInfo,
    gallery_name_focus: FocusHandle,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let has_error = upload.error.is_some();
    let border = if has_error {
        rgb(0xc47a70)
    } else if upload.focused {
        rgb(0xe67e22)
    } else {
        rgb(0x3a3a3a)
    };
    let label_color = if has_error {
        rgb(0xc47a70)
    } else if upload.focused {
        rgb(0xe67e22)
    } else {
        rgb(0x9a968e)
    };
    let display = if upload.name.is_empty() {
        " ".to_string()
    } else {
        upload.name.clone()
    };
    let helper = upload.error.clone();
    let progress = upload.progress.clone();
    let fraction = progress.as_ref().map(|p| p.fraction()).unwrap_or(0.0);
    let progress_label = if upload.running {
        progress
            .as_ref()
            .map(|p| p.label())
            .unwrap_or_else(|| "0/0".to_string())
    } else if let Some(message) = upload.message.clone() {
        message
    } else if let Some(progress) = progress.as_ref().filter(|p| p.finished) {
        progress.label()
    } else {
        format!("{} keepers ready", upload.kept_count)
    };

    div()
        .flex()
        .flex_col()
        .gap_3()
        .child(section_label("Publish"))
        .child(
            div()
                .flex()
                .flex_col()
                .gap_1()
                .child(
                    div()
                        .text_xs()
                        .text_color(label_color)
                        .child("Gallery name"),
                )
                .child(
                    div()
                        .id("gallery-name-field")
                        .track_focus(&gallery_name_focus)
                        .key_context("GalleryName")
                        .px_3()
                        .py_2()
                        .bg(rgb(0x161616))
                        .border_1()
                        .border_color(border)
                        .rounded_sm()
                        .cursor(if upload.disabled {
                            CursorStyle::Arrow
                        } else {
                            CursorStyle::IBeam
                        })
                        .when(!upload.disabled, |el| {
                            el.on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|this, _, window, cx| {
                                    window.focus(&this.gallery_name_focus);
                                    cx.stop_propagation();
                                }),
                            )
                            .on_key_down(cx.listener(
                                |this, event: &KeyDownEvent, window, cx| {
                                    this.handle_gallery_name_key(event, window, cx);
                                },
                            ))
                        })
                        .child(
                            div()
                                .flex()
                                .items_center()
                                .min_h(px(20.))
                                .child(
                                    div()
                                        .flex_1()
                                        .text_sm()
                                        .text_color(if upload.name.is_empty() {
                                            rgb(0x6a6660)
                                        } else {
                                            rgb(0xe8e6e1)
                                        })
                                        .child(if upload.name.is_empty() {
                                            "Wedding, reception…".to_string()
                                        } else {
                                            display
                                        }),
                                )
                                .when(upload.focused && !upload.disabled, |el| {
                                    el.child(div().w(px(1.)).h(px(16.)).bg(rgb(0xe67e22)))
                                }),
                        ),
                )
                .when_some(helper, |el, message| {
                    el.child(div().text_xs().text_color(rgb(0xc47a70)).child(message))
                }),
        )
        .child(create_mode_picker(
            "upload-gallery",
            upload.mode,
            upload.disabled,
            false,
            cx,
        ))
        .child(
            div()
                .id("upload-gallery")
                .px_3()
                .py_2()
                .rounded_sm()
                .bg(if upload.disabled || upload.mode.is_none() {
                    rgb(0x2a2a2a)
                } else {
                    rgb(0xe67e22)
                })
                .text_color(if upload.disabled || upload.mode.is_none() {
                    rgb(0x8a8680)
                } else {
                    rgb(0x111111)
                })
                .when(!upload.disabled && upload.mode.is_some(), |el| {
                    el.cursor_pointer()
                        .hover(|h| h.bg(rgb(0xf0a04a)))
                        .on_click(cx.listener(|this, _, _, cx| this.start_upload(cx)))
                })
                .child(if upload.running {
                    "Uploading…"
                } else {
                    "Upload"
                }),
        )
        .when(upload.running, |el| {
            el.child(
                div()
                    .h(px(6.))
                    .w_full()
                    .bg(rgb(0x2a2a2a))
                    .rounded_sm()
                    .child(
                        div()
                            .h_full()
                            .w(relative(fraction))
                            .bg(rgb(0x3d8b6e))
                            .rounded_sm(),
                    ),
            )
        })
        .child(
            div()
                .text_xs()
                .text_color(rgb(0x9a968e))
                .child(progress_label),
        )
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

#[derive(Clone)]
struct UploadSidebarInfo {
    name: String,
    error: Option<String>,
    disabled: bool,
    focused: bool,
    running: bool,
    progress: Option<UploadProgress>,
    message: Option<String>,
    kept_count: usize,
    mode: Option<GalleryMode>,
}

#[allow(clippy::too_many_arguments)]
fn inspector(
    folder_label: SharedString,
    mode: Mode,
    comparing: bool,
    current_name: &str,
    rating: Option<u8>,
    kept: bool,
    rejected: bool,
    pair_sync: bool,
    pair_count: usize,
    header_filter: HeaderFilter,
    kept_count: usize,
    unrated_count: usize,
    photo_count: usize,
    cull: Option<CullSidebarInfo>,
    compress: Option<CompressSidebarInfo>,
    upload: UploadSidebarInfo,
    gallery: GalleryUi,
    gallery_name_focus: FocusHandle,
    gallery_search_focus: FocusHandle,
    gallery_rename_focus: FocusHandle,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let stars = (1..=5u8).map(|stars| {
        let on = rating.is_some_and(|value| value >= stars);
        div()
            .id(SharedString::from(format!("rate-{stars}")))
            .px_1()
            .text_lg()
            .cursor_pointer()
            .text_color(if on { rgb(0xe67e22) } else { rgb(0x5c5954) })
            .child(if on { "★" } else { "☆" })
            .on_click(cx.listener(move |this, _, _, cx| this.rate_current(stars, cx)))
    });
    let star_row = div().flex().gap_1().children(stars);
    let filter_row =
        div()
            .flex()
            .flex_wrap()
            .gap_1()
            .children(HeaderFilter::all().into_iter().map(|filter| {
                let on = filter == header_filter;
                div()
                    .id(SharedString::from(format!("filter-{}", filter.label())))
                    .debug_selector(move || format!("filter-{}", filter.label()))
                    .px_2()
                    .py_1()
                    .text_xs()
                    .border_1()
                    .cursor_pointer()
                    .when(on, |el| {
                        el.border_color(rgb(0xe67e22))
                            .text_color(rgb(0xe67e22))
                            .font_weight(gpui::FontWeight::SEMIBOLD)
                    })
                    .when(!on, |el| {
                        el.bg(rgb(0x1a1a1a))
                            .border_color(rgb(0x2a2a2a))
                            .text_color(rgb(0x9a968e))
                            .hover(|h| h.border_color(rgb(0x3a3a3a)).text_color(rgb(0xe8e6e1)))
                    })
                    .child(filter.label())
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.set_header_filter(filter, cx);
                    }))
            }));

    div()
        .w(px(280.))
        .h_full()
        .flex()
        .flex_col()
        .gap_3()
        .bg(rgb(0x121212))
        .border_l_1()
        .border_color(rgb(0x242424))
        .p_4()
        .child(section_label(if comparing {
            "Compare"
        } else {
            mode.label()
        }))
        .when(mode != Mode::Galleries, |el| {
            el.child(
                div()
                    .id("open-folder")
                    .mt(px(16.))
                    .px_2()
                    .py_2()
                    .bg(rgb(0x1a1a1a))
                    .border_1()
                    .border_color(rgb(0x2a2a2a))
                    .text_color(rgb(0xe8e6e1))
                    .cursor_pointer()
                    .hover(|el| el.border_color(rgb(0xe67e22)))
                    .child(folder_label.clone())
                    .on_click(cx.listener(|this, _, _, cx| this.open_folder(cx))),
            )
            .when(!current_name.is_empty(), |el| {
                let el = el.child(
                    div()
                        .text_color(rgb(0xf3f1ec))
                        .child(current_name.to_string()),
                );
                if mode != Mode::Review {
                    el
                } else {
                    el.child(star_row).child(
                        div()
                            .flex()
                            .gap_2()
                            .child(mark_button(
                                "mark-keep",
                                "Keep",
                                kept,
                                0x3d8b6e,
                                cx,
                                CullMark::Kept,
                            ))
                            .child(mark_button(
                                "mark-reject",
                                "Reject",
                                rejected,
                                0xc47a70,
                                cx,
                                CullMark::Rejected,
                            )),
                    )
                }
            })
            .child(
                div()
                    .mt(px(16.))
                    .text_xs()
                    .text_color(rgb(0x9a968e))
                    .child(format!(
                        "{photo_count} visible · {kept_count} kept · {unrated_count} unrated"
                    )),
            )
        })
        .when(mode == Mode::Upload, |el| {
            el.child(upload_sidebar(upload, gallery_name_focus, cx))
        })
        .when(mode == Mode::Galleries, |el| {
            el.child(gallery_sidebar(
                gallery,
                gallery_search_focus,
                gallery_rename_focus,
                cx,
            ))
        })
        .when(mode == Mode::Review, |el| {
            el.child(
                div()
                    .mt(px(8.))
                    .flex()
                    .flex_col()
                    .gap_2()
                    .child(section_label("Filter"))
                    .child(filter_row),
            )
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
        })
        .when(mode == Mode::Review, |el| {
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
                            .debug_selector(|| "cull-refine".to_string())
                            .px_2()
                            .py_2()
                            .rounded_sm()
                            .bg(rgb(0x333333))
                            .when(!is_running, |b| {
                                b.cursor_pointer().hover(|h| h.bg(rgb(0x3d3d3d)))
                            })
                            .child("New pass")
                            .on_click(cx.listener(|this, _, _, cx| this.refine_cull_pass(cx))),
                    )
                    .when(cull.narrowed, |p| {
                        p.child(
                            div()
                                .id("cull-show-all")
                                .debug_selector(|| "cull-show-all".to_string())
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
                            .when(!is_running, |b| {
                                b.cursor_pointer().hover(|h| h.bg(rgb(0x365b4c)))
                            })
                            .child("Copy selected")
                            .on_click(
                                cx.listener(|this, _, _, cx| this.start_cull_transfer(false, cx)),
                            ),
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
                            .when(!is_running, |b| {
                                b.cursor_pointer().hover(|h| h.bg(rgb(0xf39c12)))
                            })
                            .child("Move selected")
                            .on_click(
                                cx.listener(|this, _, _, cx| this.start_cull_transfer(true, cx)),
                            ),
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
            let edge_buttons = [
                (1600u32, "1600"),
                (2048, "2048"),
                (3000, "3000"),
                (0, "Orig"),
            ]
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
                                .when(!is_running, |b| {
                                    b.cursor_pointer().hover(|h| h.bg(rgb(0x383838)))
                                })
                                .text_xs()
                                .child(if comp.kept_only {
                                    format!("Scope: Selected ({})", comp.kept_count)
                                } else {
                                    "Scope: Visible strip".to_string()
                                })
                                .on_click(
                                    cx.listener(|this, _, _, cx| {
                                        this.toggle_compress_kept_only(cx)
                                    }),
                                ),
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
                            .when(!is_running, |b| {
                                b.cursor_pointer().hover(|h| h.bg(rgb(0x383838)))
                            })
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
                            .when(!is_running, |b| {
                                b.cursor_pointer().hover(|h| h.bg(rgb(0xf39c12)))
                            })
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
                                        .on_click(
                                            cx.listener(|this, _, _, cx| this.cancel_compress(cx)),
                                        ),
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
fn page_bar(
    active: Mode,
    folder_open: bool,
    photo_count: usize,
    cursor: usize,
    kept_count: usize,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let pages = Mode::all().into_iter().map(|mode| {
        let on = mode == active;
        let done = match mode {
            Mode::Review => folder_open && photo_count > 0 && !on,
            _ => false,
        };
        let detail = match mode {
            Mode::Review => {
                if photo_count == 0 {
                    "no frames".to_string()
                } else {
                    format!("{} / {photo_count} · {kept_count} kept", cursor + 1)
                }
            }
            Mode::Compress => "quality".to_string(),
            Mode::Upload => format!("{kept_count} ready"),
            Mode::Galleries => "remote".to_string(),
        };
        div()
            .id(SharedString::from(format!("page-{}", mode.label())))
            .flex_1()
            .h_full()
            .flex()
            .flex_col()
            .items_center()
            .justify_center()
            .gap_1()
            .cursor_pointer()
            .border_r_1()
            .border_color(rgb(0x1c1c1c))
            .when(on, |el| {
                el.bg(rgb(0x1a140e))
                    .text_color(rgb(0xe67e22))
                    .border_t_2()
                    .border_color(rgb(0xe67e22))
            })
            .when(!on && done, |el| el.text_color(rgb(0x3d8b6e)))
            .when(!on && !done, |el| el.text_color(rgb(0x7a776f)))
            .hover(|el| el.bg(rgb(0x161616)))
            .child(
                div()
                    .text_xs()
                    .font_weight(gpui::FontWeight::SEMIBOLD)
                    .child(mode.label()),
            )
            .child(div().text_xs().text_color(rgb(0x8d8a84)).child(detail))
            .on_click(cx.listener(move |this, _, _, cx| this.set_mode(mode, cx)))
    });

    div()
        .flex()
        .h(px(68.))
        .bg(rgb(0x101010))
        .border_t_1()
        .border_color(rgb(0x242424))
        .children(pages)
}

fn section_label(text: &'static str) -> impl IntoElement {
    div()
        .text_xs()
        .font_weight(gpui::FontWeight::SEMIBOLD)
        .text_color(rgb(0x9a968e))
        .child(text)
}

fn mark_button(
    id: &'static str,
    label: &'static str,
    on: bool,
    color: u32,
    cx: &mut Context<DeskRoot>,
    mark: CullMark,
) -> impl IntoElement {
    let ink = rgb(color);
    div()
        .id(id)
        .debug_selector(move || id.to_string())
        .flex_1()
        .py_2()
        .flex()
        .items_center()
        .justify_center()
        .border_1()
        .border_color(ink)
        .text_color(if on { rgb(0x111111) } else { ink })
        .when(on, |el| el.bg(ink))
        .when(!on, |el| el.bg(rgb(0x1a1a1a)))
        .cursor_pointer()
        .child(label)
        .on_click(cx.listener(move |this, _, _, cx| this.set_cull_mark(mark, cx)))
}

fn stage(
    preview: Option<Arc<RenderImage>>,
    fallback_thumb: Option<Arc<RenderImage>>,
    current_name: String,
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
                .debug_selector(|| "stage-viewport".to_string())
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
            .debug_selector(|| "preview-zoom-layer".to_string())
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
                    .debug_selector(|| "preview-image".to_string())
                    .object_fit(ObjectFit::Contain)
                    .size_full()
                    .into_any_element(),
                (None, Some(thumb)) => img(thumb)
                    .debug_selector(|| "preview-image".to_string())
                    .object_fit(ObjectFit::Contain)
                    .size_full()
                    .into_any_element(),
                (None, None) => div().into_any_element(),
            })
            .into_any_element();
    }
    preview_frame("preview", preview, fallback_thumb, current_name).into_any_element()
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
                .debug_selector(move || pane_id.to_string())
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
                .child(preview_frame(pane_id, preview, thumb, name)),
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
    selector_prefix: &'static str,
    preview: Option<Arc<RenderImage>>,
    fallback_thumb: Option<Arc<RenderImage>>,
    current_name: String,
) -> impl IntoElement {
    div()
        .debug_selector(move || format!("{selector_prefix}-frame"))
        .size_full()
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
                .debug_selector(move || format!("{selector_prefix}-image"))
                .object_fit(ObjectFit::Contain)
                .size_full()
                .into_any_element(),
            (None, Some(thumb)) => div()
                .size_full()
                .flex()
                .items_center()
                .justify_center()
                .relative()
                .child(
                    img(thumb)
                        .debug_selector(move || format!("{selector_prefix}-image"))
                        .object_fit(ObjectFit::Contain)
                        .size_full(),
                )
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

fn filmstrip(
    thumbs: Vec<(
        usize,
        PhotoId,
        Option<Arc<RenderImage>>,
        Option<CullMark>,
        bool,
    )>,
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
        .h(px(84.))
        .px_2()
        .bg(rgb(0x101010))
        .border_t_1()
        .border_color(rgb(0x242424))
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
                .when(selected || is_a, |el| {
                    el.border_2().border_color(rgb(0xe67e22))
                })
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
                            .child("Keep"),
                    )
                })
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.select_index(idx, false, cx);
                }))
        }))
}

fn thumb_batch_limit() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get().max(MAX_THUMBS_IN_FLIGHT))
        .unwrap_or(MAX_THUMBS_IN_FLIGHT)
}

fn rating_prefetch_workers() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get().clamp(1, MAX_RATING_WORKERS))
        .unwrap_or(MAX_RATING_WORKERS)
}

fn snapshot_selection(index: &PhotoIndex) -> Option<(PathBuf, Vec<(PathBuf, CullMark)>)> {
    let root = index.root()?.to_path_buf();
    let marks = index
        .iter()
        .filter_map(|meta| {
            let mark = meta.cull?;
            let name = meta.path.file_name()?;
            Some((PathBuf::from(name), mark))
        })
        .collect();
    Some((root, marks))
}

fn index_from_selection_snapshot(
    snapshot: Option<(PathBuf, Vec<(PathBuf, CullMark)>)>,
) -> PhotoIndex {
    let Some((root, marks)) = snapshot else {
        return PhotoIndex::new();
    };
    let photos = marks
        .into_iter()
        .enumerate()
        .map(|(i, (name, mark))| PhotoMeta {
            id: PhotoId(i as u32),
            path: root.join(name),
            kind: PhotoKind::Jpeg,
            mtime: None,
            size: 0,
            rating: None,
            rating_loaded: false,
            cull: Some(mark),
            pair: None,
        })
        .collect();
    PhotoIndex::from_photos(root, photos)
}

fn rating_prefetch_jobs(state: &AppState) -> Vec<(PhotoId, PathBuf)> {
    let len = state.visible.len();
    let mut seen = HashSet::new();
    let mut jobs = Vec::new();
    let mut push = |meta: &PhotoMeta| {
        if !meta.rating_loaded && seen.insert(meta.id) {
            jobs.push((meta.id, meta.path.clone()));
        }
    };
    for vis_pos in 0..len {
        if in_visible_window(vis_pos, state.cursor, state.strip_offset, len) {
            if let Some(meta) = state.visible_meta(vis_pos) {
                push(meta);
            }
        }
    }
    for vis_pos in 0..len {
        if !in_visible_window(vis_pos, state.cursor, state.strip_offset, len) {
            if let Some(meta) = state.visible_meta(vis_pos) {
                push(meta);
            }
        }
    }
    for meta in state.index.iter() {
        push(meta);
    }
    jobs
}

fn read_ratings_bounded(
    jobs: Vec<(PhotoId, PathBuf)>,
    cancel: Arc<AtomicBool>,
) -> Vec<(PhotoId, Option<u8>)> {
    if jobs.is_empty() {
        return Vec::new();
    }
    let workers = rating_prefetch_workers().min(jobs.len()).max(1);
    let next = AtomicUsize::new(0);
    std::thread::scope(|scope| {
        let mut handles = Vec::with_capacity(workers);
        for _ in 0..workers {
            let jobs = &jobs;
            let next = &next;
            let cancel = &cancel;
            handles.push(scope.spawn(move || {
                let mut local = Vec::new();
                loop {
                    if cancel.load(Ordering::Relaxed) {
                        break;
                    }
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    let Some((id, path)) = jobs.get(i) else {
                        break;
                    };
                    local.push((*id, read_rating(path).ok().flatten()));
                }
                local
            }));
        }
        let mut loaded = Vec::with_capacity(jobs.len());
        for handle in handles {
            if let Ok(part) = handle.join() {
                loaded.extend(part);
            }
        }
        loaded
    })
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

#[derive(Clone)]
struct GalleryUi {
    galleries: Arc<Vec<api::GallerySummary>>,
    open: Option<Arc<galleries::OpenGallery>>,
    images: Arc<HashMap<String, Arc<RenderImage>>>,
    loading: bool,
    error: Option<String>,
    sort: GallerySort,
    min_rating: Option<u8>,
    color: Option<GalleryColor>,
    search: String,
    search_error: Option<String>,
    search_focused: bool,
    rename: String,
    rename_error: Option<String>,
    rename_focused: bool,
    renaming: bool,
    create: String,
    create_error: Option<String>,
    create_focused: bool,
    create_mode: Option<GalleryMode>,
    creating: bool,
    creating_running: bool,
    confirm: Option<ConfirmDelete>,
    uploading: bool,
    upload_progress: Option<UploadProgress>,
    upload_message: Option<String>,
    selected: Arc<HashSet<String>>,
    clipboard: Option<GalleryClipboard>,
    marquee: Option<GalleryMarquee>,
    card_bounds: Arc<Mutex<Vec<(String, CardRect)>>>,
    photo_scroll: UniformListScrollHandle,
    grid_width: f32,
}

fn photo_count_label(count: u32) -> String {
    if count == 1 {
        "1 photo".to_string()
    } else {
        format!("{count} photos")
    }
}

fn photo_rating_label(avg: f32, votes: u32) -> String {
    match votes {
        0 => "No votes".to_string(),
        1 => format!("{avg:.1} · 1 vote"),
        _ => format!("{avg:.1} · {votes} votes"),
    }
}

fn gallery_swatch(color: &str) -> Option<u32> {
    GalleryColor::all()
        .into_iter()
        .find(|swatch| swatch.api_value() == color)
        .map(|swatch| swatch.rgb())
}

fn gallery_initial(name: &str) -> String {
    name.chars()
        .next()
        .map(|ch| ch.to_uppercase().to_string())
        .unwrap_or_else(|| "G".to_string())
}

fn gallery_photo_card(
    photo: &api::GalleryPhoto,
    image: Option<Arc<RenderImage>>,
    is_selected: bool,
    is_cut: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement + use<> {
    let photo_id = photo.id.clone();
    let filename = photo
        .filename
        .clone()
        .unwrap_or_else(|| "Photo".to_string());
    let rating = photo_rating_label(photo.avg_rating, photo.total_ratings);
    let swatch = photo.color.as_deref().and_then(gallery_swatch);
    div()
        .id(SharedString::from(format!("photo-card-{}", photo.id)))
        .w(px(196.))
        .flex()
        .flex_col()
        .rounded_lg()
        .overflow_hidden()
        .bg(rgb(0x161616))
        .border_1()
        .border_color(if is_selected {
            rgb(0xe67e22)
        } else {
            rgb(0x2a2a2a)
        })
        .hover(|el| {
            el.border_color(if is_selected {
                rgb(0xe67e22)
            } else {
                rgb(0x3a3a3a)
            })
        })
        .when(is_cut, |el| el.opacity(0.45))
        .child(
            div()
                .relative()
                .h(px(148.))
                .w_full()
                .bg(rgb(0x101010))
                .overflow_hidden()
                .when_some(image, |el, image| {
                    el.child(img(image).size_full().object_fit(ObjectFit::Cover))
                })
                .child(
                    div()
                        .absolute()
                        .left_1()
                        .bottom_1()
                        .px_2()
                        .py_1()
                        .rounded_sm()
                        .bg(rgba(0x000000b3))
                        .text_xs()
                        .text_color(rgb(0xe8e6e1))
                        .child(rating),
                )
                .when_some(swatch, |el, color| {
                    el.child(
                        div()
                            .absolute()
                            .right_1()
                            .bottom_1()
                            .size(px(10.))
                            .rounded_sm()
                            .bg(rgb(color))
                            .border_1()
                            .border_color(rgb(0x111111)),
                    )
                }),
        )
        .child(
            div()
                .px_2()
                .py_2()
                .flex()
                .items_center()
                .gap_2()
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .truncate()
                        .text_xs()
                        .text_color(rgb(0xe8e6e1))
                        .child(filename.clone()),
                )
                .child(
                    div()
                        .id(SharedString::from(format!("delete-photo-{}", photo.id)))
                        .flex_shrink_0()
                        .text_xs()
                        .text_color(rgb(0x8a6a64))
                        .cursor_pointer()
                        .hover(|el| el.text_color(rgb(0xc47a70)))
                        .child("Delete")
                        .on_mouse_down(
                            MouseButton::Left,
                            cx.listener(|_, _, _, cx| {
                                cx.stop_propagation();
                            }),
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.ask_delete_photo(photo_id.clone(), filename.clone(), cx);
                        })),
                ),
        )
}

fn gallery_stage(gallery: GalleryUi, cx: &mut Context<DeskRoot>) -> impl IntoElement {
    let open_gallery = gallery.open.is_some();
    let body = if let Some(open) = gallery.open.clone() {
        let cut_ids: HashSet<String> = gallery
            .clipboard
            .as_ref()
            .filter(|clipboard| clipboard.mode == ClipboardMode::Cut)
            .map(|clipboard| clipboard.photo_ids.iter().cloned().collect())
            .unwrap_or_default();
        let selected = gallery.selected.clone();
        let images = Arc::clone(&gallery.images);
        let card_bounds = Arc::clone(&gallery.card_bounds);
        if let Ok(mut stored) = card_bounds.lock() {
            stored.clear();
        }
        let columns = gallery_grid_columns(gallery.grid_width);
        let row_count = gallery_row_count(open.photos.len(), columns);
        let photos = open.clone();
        let photo_scroll = gallery.photo_scroll.clone();
        div()
            .id("gallery-photos")
            .flex()
            .flex_col()
            .gap_3()
            .flex_1()
            .min_h_0()
            .child(
                div()
                    .flex()
                    .items_center()
                    .gap_2()
                    .child(
                        div()
                            .id("gallery-back")
                            .px_2()
                            .py_1()
                            .rounded_sm()
                            .bg(rgb(0x1a1a1a))
                            .cursor_pointer()
                            .hover(|el| el.bg(rgb(0x222222)))
                            .child("Back")
                            .on_mouse_down(
                                MouseButton::Left,
                                cx.listener(|_, _, _, cx| {
                                    cx.stop_propagation();
                                }),
                            )
                            .on_click(cx.listener(|this, _, _, cx| this.close_gallery(cx))),
                    )
                    .child(div().text_lg().child(open.name.clone()))
                    .child(
                        div()
                            .text_xs()
                            .text_color(rgb(0x9a968e))
                            .child(photo_count_label(open.total_count)),
                    ),
            )
            .when(!open.photos.is_empty(), |el| {
                el.child(
                    uniform_list(
                        "gallery-photo-rows",
                        row_count,
                        cx.processor({
                            let photos = photos.clone();
                            let images = Arc::clone(&images);
                            let selected = Arc::clone(&selected);
                            let cut_ids = cut_ids.clone();
                            let card_bounds = Arc::clone(&card_bounds);
                            move |this, range: std::ops::Range<usize>, _window, cx| {
                                if let Some(size) =
                                    this.state.galleries.photo_scroll.0.borrow().last_item_size
                                {
                                    let width = f32::from(size.item.width);
                                    let previous_columns =
                                        gallery_grid_columns(this.state.galleries.grid_width);
                                    this.state.galleries.grid_width = width;
                                    if gallery_grid_columns(width) != previous_columns {
                                        cx.notify();
                                    }
                                }
                                this.prefetch_gallery_images(cx);
                                let mut rows =
                                    Vec::with_capacity(range.end.saturating_sub(range.start));
                                for row in range {
                                    let photo_range =
                                        gallery_row_photo_range(row, columns, photos.photos.len());
                                    let row_ids: Vec<String> = photos.photos[photo_range.clone()]
                                        .iter()
                                        .map(|photo| photo.id.clone())
                                        .collect();
                                    let mut cards = Vec::new();
                                    for photo in &photos.photos[photo_range] {
                                        cards.push(gallery_photo_card(
                                            photo,
                                            images.get(&photo.id).cloned(),
                                            selected.contains(&photo.id),
                                            cut_ids.contains(&photo.id),
                                            cx,
                                        ));
                                    }
                                    let row_bounds = Arc::clone(&card_bounds);
                                    rows.push(
                                        div()
                                            .w_full()
                                            .flex()
                                            .flex_row()
                                            .gap_4()
                                            .pb_4()
                                            .on_children_prepainted(move |children, _, _| {
                                                if let Ok(mut stored) = row_bounds.lock() {
                                                    for (id, bounds) in
                                                        row_ids.iter().zip(children.iter())
                                                    {
                                                        stored.push((
                                                            id.clone(),
                                                            CardRect {
                                                                x: f32::from(bounds.origin.x),
                                                                y: f32::from(bounds.origin.y),
                                                                w: f32::from(bounds.size.width),
                                                                h: f32::from(bounds.size.height),
                                                            },
                                                        ));
                                                    }
                                                }
                                            })
                                            .children(cards),
                                    );
                                }
                                rows
                            }
                        }),
                    )
                    .flex_1()
                    .min_h_0()
                    .w_full()
                    .track_scroll(photo_scroll)
                    .on_scroll_wheel(cx.listener(
                        |this, event: &ScrollWheelEvent, _, cx| {
                            if event.delta.pixel_delta(px(1.)).y < px(0.) {
                                this.load_more_photos(cx);
                            }
                            this.prefetch_gallery_images(cx);
                            this.evict_gallery_images();
                            cx.notify();
                        },
                    )),
                )
            })
            .when(open.loading, |el| {
                el.child(
                    div()
                        .text_xs()
                        .text_color(rgb(0x9a968e))
                        .child("Loading photos…"),
                )
            })
            .when(!open.loading && open.photos.is_empty(), |el| {
                let empty = if gallery.search.trim().is_empty()
                    && gallery.min_rating.is_none()
                    && gallery.color.is_none()
                {
                    "No photos yet."
                } else {
                    "No photos match these filters."
                };
                el.child(div().text_sm().text_color(rgb(0x9a968e)).child(empty))
            })
            .into_any_element()
    } else {
        let cards = gallery.galleries.iter().map(|card| {
            let image = gallery
                .images
                .get(&gallery_preview_image_key(&card.id))
                .cloned();
            let id = card.id.clone();
            let name = card.name.clone();
            let delete_id = card.id.clone();
            let delete_name = card.name.clone();
            let initial = gallery_initial(&card.name);
            let has_preview = image.is_some();
            div()
                .id(SharedString::from(format!("open-gallery-{}", card.id)))
                .w(px(256.))
                .flex()
                .flex_col()
                .rounded_lg()
                .overflow_hidden()
                .bg(rgb(0x161616))
                .border_1()
                .border_color(rgb(0x2a2a2a))
                .cursor_pointer()
                .hover(|el| el.border_color(rgb(0xe67e22)))
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.open_gallery(id.clone(), name.clone(), cx);
                }))
                .child(
                    div()
                        .relative()
                        .h(px(152.))
                        .w_full()
                        .bg(rgb(0x101010))
                        .overflow_hidden()
                        .when_some(image, |el, image| {
                            el.child(img(image).size_full().object_fit(ObjectFit::Cover))
                        })
                        .when(!has_preview, |el| {
                            el.child(
                                div()
                                    .size_full()
                                    .flex()
                                    .items_center()
                                    .justify_center()
                                    .text_lg()
                                    .text_color(rgb(0x5c5954))
                                    .child(initial),
                            )
                        })
                        .child(
                            div()
                                .absolute()
                                .right_2()
                                .bottom_2()
                                .px_2()
                                .py_1()
                                .rounded_sm()
                                .bg(rgba(0x000000b3))
                                .text_xs()
                                .text_color(rgb(0xe8e6e1))
                                .child(photo_count_label(card.photo_count)),
                        ),
                )
                .child(
                    div()
                        .px_3()
                        .py_2()
                        .flex()
                        .items_center()
                        .gap_2()
                        .child(
                            div()
                                .flex_1()
                                .min_w_0()
                                .truncate()
                                .text_sm()
                                .font_weight(gpui::FontWeight::SEMIBOLD)
                                .text_color(rgb(0xe8e6e1))
                                .child(card.name.clone()),
                        )
                        .child(
                            div()
                                .id(SharedString::from(format!("delete-gallery-{}", card.id)))
                                .flex_shrink_0()
                                .text_xs()
                                .text_color(rgb(0x8a6a64))
                                .cursor_pointer()
                                .hover(|el| el.text_color(rgb(0xc47a70)))
                                .child("Delete")
                                .on_mouse_down(
                                    MouseButton::Left,
                                    cx.listener(|_, _, _, cx| {
                                        cx.stop_propagation();
                                    }),
                                )
                                .on_click(cx.listener(move |this, _, _, cx| {
                                    cx.stop_propagation();
                                    this.ask_delete_gallery(
                                        delete_id.clone(),
                                        delete_name.clone(),
                                        cx,
                                    );
                                })),
                        ),
                )
        });
        div()
            .id("gallery-cards")
            .flex()
            .flex_col()
            .gap_3()
            .child(div().text_lg().child("Galleries"))
            .when(gallery.loading && gallery.galleries.is_empty(), |el| {
                el.child(
                    div()
                        .text_xs()
                        .text_color(rgb(0x9a968e))
                        .child("Loading galleries…"),
                )
            })
            .when_some(gallery.error.clone(), |el, error| {
                el.child(div().text_sm().text_color(rgb(0xc47a70)).child(error))
            })
            .child(div().flex().flex_wrap().gap_4().children(cards))
            .when(
                !gallery.loading && gallery.galleries.is_empty() && gallery.error.is_none(),
                |el| {
                    el.child(
                        div()
                            .text_sm()
                            .text_color(rgb(0x9a968e))
                            .child("No galleries yet."),
                    )
                },
            )
            .into_any_element()
    };

    div()
        .id("gallery-stage")
        .flex_1()
        .min_h_0()
        .p_4()
        .when(open_gallery, |el| el.flex().flex_col().overflow_hidden())
        .when(!open_gallery, |el| el.overflow_y_scroll())
        .on_scroll_wheel(cx.listener(|this, event: &ScrollWheelEvent, _, cx| {
            if event.delta.pixel_delta(px(1.)).y < px(0.) {
                this.load_more_photos(cx);
            }
        }))
        .on_mouse_down(
            MouseButton::Left,
            cx.listener(|this, event: &MouseDownEvent, window, cx| {
                this.start_gallery_marquee(event, window, cx);
            }),
        )
        .child(body)
}

fn marquee_overlay(marquee: GalleryMarquee) -> impl IntoElement {
    let rect = marquee.rect();
    div()
        .absolute()
        .left(px(rect.x))
        .top(px(rect.y))
        .w(px(rect.w.max(1.0)))
        .h(px(rect.h.max(1.0)))
        .bg(rgba(0xe67e2233))
        .border_1()
        .border_color(rgb(0xe67e22))
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum GalleryField {
    Search,
    Rename,
    Create,
}

fn gallery_sidebar(
    gallery: GalleryUi,
    search_focus: FocusHandle,
    rename_focus: FocusHandle,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let sort_row = div()
        .flex()
        .flex_wrap()
        .gap_1()
        .children(GallerySort::all().into_iter().map(|sort| {
            let on = gallery.sort == sort;
            div()
                .id(SharedString::from(format!(
                    "gallery-sort-{}",
                    sort.api_value()
                )))
                .px_2()
                .py_1()
                .text_xs()
                .border_1()
                .cursor_pointer()
                .when(on, |el| {
                    el.border_color(rgb(0xe67e22)).text_color(rgb(0xe67e22))
                })
                .when(!on, |el| {
                    el.border_color(rgb(0x2a2a2a)).text_color(rgb(0x9a968e))
                })
                .child(sort.label())
                .on_click(cx.listener(move |this, _, _, cx| this.set_gallery_sort(sort, cx)))
        }));
    let rating_row = div().flex().gap_1().children((1..=5u8).map(|rating| {
        let on = gallery.min_rating == Some(rating);
        div()
            .id(SharedString::from(format!("gallery-rating-{rating}")))
            .px_1()
            .cursor_pointer()
            .text_color(if on { rgb(0xe67e22) } else { rgb(0x5c5954) })
            .child(if on { "★" } else { "☆" })
            .on_click(cx.listener(move |this, _, _, cx| {
                this.set_gallery_rating_filter(rating, cx);
            }))
    }));
    let color_row = div()
        .flex()
        .gap_1()
        .children(GalleryColor::all().into_iter().map(|color| {
            let on = gallery.color == Some(color);
            div()
                .id(SharedString::from(format!(
                    "gallery-color-{}",
                    color.api_value()
                )))
                .size(px(16.))
                .rounded_sm()
                .bg(rgb(color.rgb()))
                .border_1()
                .border_color(if on { rgb(0xe67e22) } else { rgb(0x2a2a2a) })
                .cursor_pointer()
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.set_gallery_color_filter(color, cx);
                }))
        }));

    let uploading = gallery.uploading;
    let creating_running = gallery.creating_running;
    let progress = gallery.upload_progress.clone();
    let fraction = progress.as_ref().map(|p| p.fraction()).unwrap_or(0.0);
    let progress_label = if uploading {
        progress
            .as_ref()
            .map(|p| p.label())
            .unwrap_or_else(|| "0/0".to_string())
    } else if let Some(message) = gallery.upload_message.clone() {
        message
    } else if let Some(progress) = progress.as_ref().filter(|p| p.finished) {
        progress.label()
    } else {
        String::new()
    };
    let open = gallery.open.is_some();

    div()
        .flex()
        .flex_col()
        .gap_3()
        .when(!open, |el| {
            el.child(
                div()
                    .id("new-gallery")
                    .mt(px(16.))
                    .px_3()
                    .py_2()
                    .rounded_sm()
                    .bg(if creating_running {
                        rgb(0x2a2a2a)
                    } else {
                        rgb(0xe67e22)
                    })
                    .text_color(if creating_running {
                        rgb(0x8a8680)
                    } else {
                        rgb(0x111111)
                    })
                    .when(!creating_running, |el| {
                        el.cursor_pointer().hover(|h| h.bg(rgb(0xf0a04a))).on_click(
                            cx.listener(|this, _, window, cx| this.start_new_gallery(window, cx)),
                        )
                    })
                    .child(if creating_running {
                        "Creating…"
                    } else {
                        "New gallery"
                    }),
            )
        })
        .when(open, |el| {
            el.child(
                div()
                    .id("upload-gallery-files")
                    .mt(px(16.))
                    .px_3()
                    .py_2()
                    .rounded_sm()
                    .bg(if uploading {
                        rgb(0x2a2a2a)
                    } else {
                        rgb(0xe67e22)
                    })
                    .text_color(if uploading {
                        rgb(0x8a8680)
                    } else {
                        rgb(0x111111)
                    })
                    .when(!uploading, |el| {
                        el.cursor_pointer()
                            .hover(|h| h.bg(rgb(0xf0a04a)))
                            .on_click(cx.listener(|this, _, _, cx| this.start_gallery_upload(cx)))
                    })
                    .child(if uploading { "Uploading…" } else { "Upload" }),
            )
            .when(uploading, |el| {
                el.child(
                    div()
                        .h(px(6.))
                        .w_full()
                        .bg(rgb(0x2a2a2a))
                        .rounded_sm()
                        .child(
                            div()
                                .h_full()
                                .w(relative(fraction))
                                .bg(rgb(0x3d8b6e))
                                .rounded_sm(),
                        ),
                )
            })
            .when(!progress_label.is_empty(), |el| {
                el.child(
                    div()
                        .text_xs()
                        .text_color(rgb(0x9a968e))
                        .child(progress_label),
                )
            })
        })
        .child(
            div()
                .id("reload-galleries")
                .px_2()
                .py_1()
                .bg(rgb(0x1a1a1a))
                .cursor_pointer()
                .child("Refresh")
                .on_click(cx.listener(|this, _, _, cx| {
                    this.state.galleries.images_mut().clear();
                    this.state.galleries.images_in_flight.clear();
                    this.invalidate_gallery_image_queue();
                    cx.spawn(async move |this, cx| {
                        cx.background_spawn(async {
                            gallery_data_cache::clear();
                        })
                        .await;
                        let _ = this.update(cx, |this, cx| {
                            if this.state.galleries.open.is_some() {
                                this.reload_open_gallery(cx, true);
                            } else {
                                this.load_galleries(cx, true);
                            }
                        });
                    })
                    .detach();
                })),
        )
        .when(gallery.open.is_some(), |el| {
            el.child(section_label("Search"))
                .child(gallery_text_field(
                    "gallery-search-field",
                    &gallery.search,
                    gallery.search_error.clone(),
                    gallery.search_focused,
                    "File name",
                    search_focus,
                    GalleryField::Search,
                    cx,
                ))
                .child(section_label("Sort"))
                .child(sort_row)
                .child(section_label("Rating"))
                .child(rating_row)
                .child(section_label("Color"))
                .child(color_row)
                .child(section_label("Name"))
                .when(gallery.renaming, |el| {
                    el.child(gallery_text_field(
                        "gallery-rename-field",
                        &gallery.rename,
                        gallery.rename_error.clone(),
                        gallery.rename_focused,
                        "Gallery name",
                        rename_focus.clone(),
                        GalleryField::Rename,
                        cx,
                    ))
                    .child(
                        div()
                            .id("save-gallery-name")
                            .px_2()
                            .py_1()
                            .bg(rgb(0xe67e22))
                            .text_color(rgb(0x111111))
                            .cursor_pointer()
                            .child("Save name")
                            .on_click(cx.listener(|this, _, _, cx| this.save_gallery_rename(cx))),
                    )
                })
                .when(!gallery.renaming, |el| {
                    el.child(
                        div()
                            .id("rename-gallery")
                            .px_2()
                            .py_1()
                            .bg(rgb(0x1a1a1a))
                            .cursor_pointer()
                            .child("Rename gallery")
                            .on_click(cx.listener(|this, _, _, cx| this.start_gallery_rename(cx))),
                    )
                })
                .child(
                    div()
                        .id("delete-open-gallery")
                        .px_2()
                        .py_1()
                        .text_color(rgb(0xc47a70))
                        .cursor_pointer()
                        .child("Delete gallery")
                        .on_click(cx.listener(|this, _, _, cx| {
                            if let Some(open) = this.state.galleries.open.as_ref() {
                                this.ask_delete_gallery(open.id.clone(), open.name.clone(), cx);
                            }
                        })),
                )
        })
}

fn gallery_text_field(
    id: &'static str,
    value: &str,
    error: Option<String>,
    focused: bool,
    placeholder: &'static str,
    focus: FocusHandle,
    field: GalleryField,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let border = if error.is_some() {
        rgb(0xc47a70)
    } else if focused {
        rgb(0xe67e22)
    } else {
        rgb(0x3a3a3a)
    };
    div()
        .flex()
        .flex_col()
        .gap_1()
        .child(
            div()
                .id(id)
                .track_focus(&focus)
                .px_2()
                .py_2()
                .bg(rgb(0x161616))
                .border_1()
                .border_color(border)
                .cursor(CursorStyle::IBeam)
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, window, cx| {
                        match field {
                            GalleryField::Rename => window.focus(&this.gallery_rename_focus),
                            GalleryField::Create => window.focus(&this.gallery_create_focus),
                            GalleryField::Search => window.focus(&this.gallery_search_focus),
                        }
                        cx.stop_propagation();
                    }),
                )
                .on_key_down(cx.listener(move |this, event: &KeyDownEvent, window, cx| {
                    this.handle_gallery_field_key(event, window, cx, field);
                }))
                .child(
                    div()
                        .when(value.is_empty(), |el| el.text_color(rgb(0x5c5954)))
                        .child(if value.is_empty() {
                            placeholder.to_string()
                        } else {
                            value.to_string()
                        }),
                ),
        )
        .when_some(error, |el, message| {
            el.child(div().text_xs().text_color(rgb(0xc47a70)).child(message))
        })
}

fn create_mode_picker(
    id_prefix: &'static str,
    mode: Option<GalleryMode>,
    disabled: bool,
    for_create: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let helper = match mode {
        Some(GalleryMode::Easy) => {
            "One link. People can look and download. A username is enough to choose."
        }
        Some(GalleryMode::Pro) => "A look-only viewer link, and a reviewer link with a password.",
        None => "Choose Easy or Pro.",
    };
    div()
        .flex()
        .flex_col()
        .gap_2()
        .child(div().text_xs().text_color(rgb(0x9a968e)).child("Mode"))
        .child(
            div()
                .flex()
                .gap_2()
                .child(create_mode_button(
                    id_prefix,
                    GalleryMode::Easy,
                    mode == Some(GalleryMode::Easy),
                    disabled,
                    for_create,
                    cx,
                ))
                .child(create_mode_button(
                    id_prefix,
                    GalleryMode::Pro,
                    mode == Some(GalleryMode::Pro),
                    disabled,
                    for_create,
                    cx,
                )),
        )
        .child(div().text_xs().text_color(rgb(0x9a968e)).child(helper))
}

fn create_mode_button(
    id_prefix: &'static str,
    mode: GalleryMode,
    selected: bool,
    disabled: bool,
    for_create: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let label = match mode {
        GalleryMode::Easy => "Easy",
        GalleryMode::Pro => "Pro",
    };
    div()
        .id(SharedString::from(format!(
            "{id_prefix}-mode-{}",
            mode.as_str()
        )))
        .px_3()
        .py_1()
        .rounded_sm()
        .bg(if selected {
            rgb(0xe67e22)
        } else {
            rgb(0x2a2a2a)
        })
        .text_color(if selected {
            rgb(0x111111)
        } else {
            rgb(0xe8e6e1)
        })
        .when(!disabled, |el| {
            el.cursor_pointer()
                .on_click(cx.listener(move |this, _, _, cx| {
                    if for_create {
                        this.state.gallery_create_mode = Some(mode);
                        this.state.galleries.create.clear_error();
                    } else {
                        this.state.upload_gallery_mode = Some(mode);
                        this.state.gallery_name.clear_error();
                    }
                    cx.notify();
                }))
        })
        .child(label)
}

fn create_gallery_overlay(
    gallery: GalleryUi,
    create_focus: FocusHandle,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let creating_running = gallery.creating_running;
    div()
        .id("create-gallery-overlay")
        .absolute()
        .top_0()
        .left_0()
        .size_full()
        .flex()
        .items_center()
        .justify_center()
        .bg(gpui::rgba(0x00000099))
        .on_mouse_down(
            MouseButton::Left,
            cx.listener(|this, _, window, cx| {
                this.cancel_new_gallery(window, cx);
                cx.stop_propagation();
            }),
        )
        .child(
            div()
                .id("create-gallery-modal")
                .w(px(360.))
                .p_4()
                .bg(rgb(0x161616))
                .border_1()
                .border_color(rgb(0x2a2a2a))
                .flex()
                .flex_col()
                .gap_3()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|_, _, _, cx| {
                        cx.stop_propagation();
                    }),
                )
                .child(div().text_lg().child("New gallery"))
                .child(gallery_text_field(
                    "gallery-create-field",
                    &gallery.create,
                    gallery.create_error.clone(),
                    gallery.create_focused,
                    "Gallery name",
                    create_focus,
                    GalleryField::Create,
                    cx,
                ))
                .child(create_mode_picker(
                    "create-gallery",
                    gallery.create_mode,
                    creating_running,
                    true,
                    cx,
                ))
                .child(
                    div()
                        .flex()
                        .gap_2()
                        .child(
                            div()
                                .id("create-gallery-cancel")
                                .px_3()
                                .py_1()
                                .bg(rgb(0x2a2a2a))
                                .when(!creating_running, |el| {
                                    el.cursor_pointer().on_click(cx.listener(
                                        |this, _, window, cx| this.cancel_new_gallery(window, cx),
                                    ))
                                })
                                .child("Cancel"),
                        )
                        .child(
                            div()
                                .id("create-gallery-submit")
                                .px_3()
                                .py_1()
                                .bg(if creating_running || gallery.create_mode.is_none() {
                                    rgb(0x2a2a2a)
                                } else {
                                    rgb(0xe67e22)
                                })
                                .text_color(if creating_running || gallery.create_mode.is_none() {
                                    rgb(0x8a8680)
                                } else {
                                    rgb(0x111111)
                                })
                                .when(!creating_running && gallery.create_mode.is_some(), |el| {
                                    el.cursor_pointer().hover(|h| h.bg(rgb(0xf0a04a))).on_click(
                                        cx.listener(|this, _, _, cx| this.save_new_gallery(cx)),
                                    )
                                })
                                .child(if creating_running {
                                    "Creating…"
                                } else {
                                    "Create"
                                }),
                        ),
                ),
        )
}

fn confirm_overlay(confirm: ConfirmDelete, cx: &mut Context<DeskRoot>) -> impl IntoElement {
    div()
        .absolute()
        .top_0()
        .left_0()
        .size_full()
        .flex()
        .items_center()
        .justify_center()
        .bg(gpui::rgba(0x00000099))
        .child(
            div()
                .w(px(360.))
                .p_4()
                .bg(rgb(0x161616))
                .border_1()
                .border_color(rgb(0x2a2a2a))
                .flex()
                .flex_col()
                .gap_3()
                .child(div().text_lg().child(confirm.title()))
                .child(
                    div()
                        .text_sm()
                        .text_color(rgb(0xc8c4bc))
                        .child(confirm.description()),
                )
                .child(
                    div()
                        .flex()
                        .gap_2()
                        .child(
                            div()
                                .id("confirm-cancel")
                                .px_3()
                                .py_1()
                                .bg(rgb(0x2a2a2a))
                                .cursor_pointer()
                                .child("Cancel")
                                .on_click(cx.listener(|this, _, _, cx| this.cancel_confirm(cx))),
                        )
                        .child(
                            div()
                                .id("confirm-delete")
                                .px_3()
                                .py_1()
                                .bg(rgb(0xc47a70))
                                .text_color(rgb(0x111111))
                                .cursor_pointer()
                                .child("Delete")
                                .on_click(cx.listener(|this, _, _, cx| this.confirm_delete(cx))),
                        ),
                ),
        )
}

fn decode_remote_thumb(bytes: &[u8], max_edge: u32) -> Result<Raster, String> {
    if bytes.starts_with(&[0xff, 0xd8]) {
        return decode_jpeg_bytes(bytes, max_edge).map_err(|err| err.to_string());
    }
    let image = image::load_from_memory(bytes).map_err(|err| err.to_string())?;
    let fitted = if image.width().max(image.height()) > max_edge {
        image.thumbnail(max_edge, max_edge)
    } else {
        image
    };
    let rgba = fitted.to_rgba8();
    let (width, height) = rgba.dimensions();
    let mut bgra = Vec::with_capacity((width * height * 4) as usize);
    for pixel in rgba.pixels() {
        bgra.extend_from_slice(&[pixel[2], pixel[1], pixel[0], pixel[3]]);
    }
    Ok(Raster {
        width,
        height,
        bgra,
    })
}

fn raster_to_render_image(raster: Raster) -> Option<Arc<RenderImage>> {
    if raster.width == 0 || raster.height == 0 {
        return None;
    }
    let bgra = RgbaImage::from_raw(raster.width, raster.height, raster.bgra)?;
    Some(Arc::new(RenderImage::new(smallvec![Frame::new(bgra)])))
}

fn crash_log_path() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("XDG_STATE_HOME"))
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local").join("state"))
        })
        .unwrap_or_else(std::env::temp_dir);
    base.join("puddupic-desk").join("crash.log")
}

fn format_panic_report(
    timestamp_secs: u64,
    message: &str,
    location: Option<(&str, u32, u32)>,
    backtrace: &str,
) -> String {
    let loc = match location {
        Some((file, line, col)) => format!("{file}:{line}:{col}"),
        None => "unknown".to_string(),
    };
    format!(
        "=== crash ts={timestamp_secs} ===\nlocation: {loc}\nmessage: {message}\nbacktrace:\n{backtrace}\n"
    )
}

fn write_crash_log_to(path: &Path, report: &str) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = file.write_all(report.as_bytes());
    }
}

fn write_crash_log(message: &str) {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let bt = Backtrace::force_capture().to_string();
    let report = format_panic_report(ts, message, None, &bt);
    write_crash_log_to(&crash_log_path(), &report);
}

fn install_panic_hook() {
    let prev = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let message = info
            .payload()
            .downcast_ref::<&str>()
            .copied()
            .or_else(|| info.payload().downcast_ref::<String>().map(String::as_str))
            .unwrap_or("panic");
        let location = info
            .location()
            .map(|loc| (loc.file(), loc.line(), loc.column()));
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let bt = Backtrace::force_capture().to_string();
        let report = format_panic_report(ts, message, location, &bt);
        write_crash_log_to(&crash_log_path(), &report);
        prev(info);
    }));
}

fn main() {
    install_panic_hook();
    let prefs_path = prefs::default_path();
    let initial_filter = prefs_path
        .as_deref()
        .and_then(prefs::load_filter_key)
        .and_then(|key| HeaderFilter::from_key(&key))
        .unwrap_or(HeaderFilter::All);
    Application::new().run(move |cx: &mut App| {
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
            KeyBinding::new("ctrl-c", CopyGalleryPhotos, Some("Desk")),
            KeyBinding::new("cmd-c", CopyGalleryPhotos, Some("Desk")),
            KeyBinding::new("ctrl-x", CutGalleryPhotos, Some("Desk")),
            KeyBinding::new("cmd-x", CutGalleryPhotos, Some("Desk")),
            KeyBinding::new("ctrl-v", PasteGalleryPhotos, Some("Desk")),
            KeyBinding::new("cmd-v", PasteGalleryPhotos, Some("Desk")),
            KeyBinding::new("delete", DeleteGalleryPhotos, Some("Desk")),
            KeyBinding::new("backspace", DeleteGalleryPhotos, Some("Desk")),
            KeyBinding::new("cmd-backspace", DeleteGalleryPhotos, Some("Desk")),
            KeyBinding::new("escape", ClearGallerySelection, Some("Desk")),
            KeyBinding::new("c", ToggleCompare, Some("Desk")),
            KeyBinding::new("c", ToggleCompare, Some("Compare")),
            KeyBinding::new("escape", ExitCompare, Some("Compare")),
            KeyBinding::new("right", NextPhoto, Some("Compare")),
            KeyBinding::new("left", PrevPhoto, Some("Compare")),
            KeyBinding::new("e", NextPhoto, Some("Compare")),
            KeyBinding::new("q", PrevPhoto, Some("Compare")),
        ]);

        let bounds = Bounds::centered(None, size(px(1440.), px(900.)), cx);
        if let Err(err) = cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                titlebar: Some(TitlebarOptions {
                    title: Some("PudduPics Desk".into()),
                    ..Default::default()
                }),
                window_min_size: Some(size(px(960.), px(640.))),
                focus: true,
                ..Default::default()
            },
            move |window, cx| {
                let root = cx.new(|cx| DeskRoot::with_prefs(prefs_path, initial_filter, cx));
                window.focus(&root.focus_handle(cx));
                root
            },
        ) {
            write_crash_log(&format!("open main window failed: {err}"));
            cx.quit();
            return;
        }

        cx.activate(true);
    });
}

#[cfg(test)]
mod ui_harness;

#[cfg(test)]
mod tests {
    use super::*;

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
}
