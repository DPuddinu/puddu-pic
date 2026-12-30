mod models;

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use gpui::{Pixels, Point, RenderImage, SharedString};
use puddupic_core::{PhotoId, PhotoIndex};

use crate::api::{self, ApiClient, GalleryMode};
use crate::galleries::GalleryBrowser;
use crate::text_field::TextFieldState;
use crate::toast::ToastHost;
use crate::upload::UploadProgress;

pub(crate) use models::{
    CompareSession, CompareSlot, CompressRunState, CompressSession, CompressSidebarInfo,
    CullRunState, CullSession, CullSidebarInfo, GalleryField, GalleryImageWindow, GalleryUi,
    HeaderFilter, Mode, PickerOutcome, UploadSidebarInfo,
};

pub(crate) const PREVIEW_MAX_EDGE: u32 = 2560;
pub(crate) const PREVIEW_CACHE_CAP: usize = 5;
pub(crate) const THUMB_MAX_EDGE: u32 = 160;
pub(crate) const GALLERY_THUMB_MAX_EDGE: u32 = 512;
pub(crate) const FILMSTRIP_VISIBLE: usize = 16;
pub(crate) const THUMB_PREFETCH_HALF: usize = 16;
pub(crate) const MAX_THUMBS_IN_FLIGHT: usize = 4;
pub(crate) const MAX_RATING_WORKERS: usize = 4;
pub(crate) const THUMB_MEM_CAP: usize = 96;
pub(crate) const THUMB_W: f32 = 96.0;
pub(crate) const THUMB_H: f32 = 72.0;

pub(crate) struct AppState {
    pub(crate) mode: Mode,
    pub(crate) index: PhotoIndex,
    pub(crate) visible: Vec<usize>,
    pub(crate) cursor: usize,
    pub(crate) strip_offset: usize,
    pub(crate) status: SharedString,
    pub(crate) folder_gen: u64,
    pub(crate) preview: Option<Arc<RenderImage>>,
    pub(crate) preview_gen: u64,
    pub(crate) previews: HashMap<PhotoId, Arc<RenderImage>>,
    pub(crate) preview_order: VecDeque<PhotoId>,
    pub(crate) preview_prefetching: HashSet<PhotoId>,
    pub(crate) thumbs: HashMap<PhotoId, Arc<RenderImage>>,
    pub(crate) thumb_order: VecDeque<PhotoId>,
    pub(crate) thumbs_in_flight: HashSet<PhotoId>,
    pub(crate) thumb_failed: HashSet<PhotoId>,
    pub(crate) pending_drops: Vec<Arc<RenderImage>>,
    pub(crate) folder_label: SharedString,
    pub(crate) rate_gen: HashMap<PhotoId, u64>,
    pub(crate) compare: Option<CompareSession>,
    pub(crate) cull: Option<CullSession>,
    pub(crate) compress: Option<CompressSession>,
    pub(crate) header_filter: HeaderFilter,
    pub(crate) pair_sync: bool,
    pub(crate) zoom: f32,
    pub(crate) pan_x: f32,
    pub(crate) pan_y: f32,
    pub(crate) dragging: bool,
    pub(crate) drag_last: Option<Point<Pixels>>,
    pub(crate) gallery_name: TextFieldState,
    pub(crate) upload_gallery_mode: Option<GalleryMode>,
    pub(crate) gallery_create_mode: Option<GalleryMode>,
    pub(crate) toast: ToastHost,
    pub(crate) api_token: Option<String>,
    pub(crate) api_client: Option<ApiClient>,
    pub(crate) upload_running: bool,
    pub(crate) upload_progress: Option<Arc<Mutex<UploadProgress>>>,
    pub(crate) upload_message: Option<String>,
    pub(crate) galleries: GalleryBrowser,
    pub(crate) gallery_image_queue: VecDeque<(String, String, Option<String>)>,
    pub(crate) gallery_image_window: Option<GalleryImageWindow>,
    pub(crate) selection_save_gen: u64,
    pub(crate) ratings_gen: u64,
    pub(crate) rating_cancel: Arc<AtomicBool>,
    pub(crate) picker_open: bool,
}

impl AppState {
    pub(crate) fn new() -> Self {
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

    pub(crate) fn cloned_api_client(&mut self) -> Result<ApiClient, api::ApiError> {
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

    pub(crate) fn remember_api_token(&mut self, token: Option<String>) {
        let Some(token) = token else {
            return;
        };
        self.api_token = Some(token.clone());
        if let Some(client) = self.api_client.as_mut() {
            client.set_token(Some(token));
        }
    }

    pub(crate) fn begin_picker(&mut self) -> bool {
        if self.picker_open {
            return false;
        }
        self.picker_open = true;
        true
    }

    pub(crate) fn finish_picker<C, E>(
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

    pub(crate) fn reset_zoom(&mut self) {
        self.zoom = 1.0;
        self.pan_x = 0.0;
        self.pan_y = 0.0;
        self.dragging = false;
        self.drag_last = None;
    }

    pub(crate) fn rebuild_visible(&mut self) {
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

    pub(crate) fn visible_meta(&self, vis_pos: usize) -> Option<&puddupic_core::PhotoMeta> {
        let raw_idx = *self.visible.get(vis_pos)?;
        self.index.get_index(raw_idx)
    }

    pub(crate) fn visible_pos_of(&self, id: PhotoId) -> Option<usize> {
        let raw_idx = self.index.position_of(id)?;
        self.visible.binary_search(&raw_idx).ok()
    }

    pub(crate) fn queue_all_drops(&mut self) {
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

    pub(crate) fn touch_preview(&mut self, id: PhotoId) -> Option<Arc<RenderImage>> {
        let img = self.previews.get(&id).cloned()?;
        if let Some(pos) = self.preview_order.iter().position(|&x| x == id) {
            self.preview_order.remove(pos);
        }
        self.preview_order.push_back(id);
        Some(img)
    }

    pub(crate) fn insert_preview(&mut self, id: PhotoId, image: Arc<RenderImage>) {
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
