mod grid;
#[cfg(test)]
mod tests;

use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use gpui::{RenderImage, UniformListScrollHandle};

use crate::api::{GalleryPhoto, GallerySummary, PhotoListQuery};
use crate::text_field::TextFieldState;

pub use grid::{
    append_unique_photos, drag_exceeds_threshold, evict_gallery_image_map, gallery_grid_columns,
    gallery_list_image_keep_ids, gallery_open_image_keep_ids, gallery_preview_image_key,
    gallery_row_count, gallery_row_photo_range, gallery_visible_photo_range, marquee_rect,
    photo_id_at, photo_ids_in_marquee, prune_selection, should_load_more,
};

pub const PHOTO_PAGE_LIMIT: u32 = 100;
pub const MAX_GALLERY_IMAGE_FETCHES: usize = 6;
pub const GALLERY_IMAGE_MEM_CAP: usize = 160;
pub const MARQUEE_DRAG_THRESHOLD: f32 = 4.0;
pub const GALLERY_CARD_WIDTH: f32 = 196.0;
pub const GALLERY_GRID_GAP: f32 = 16.0;
pub const GALLERY_GRID_MARGIN_ROWS: usize = 2;
pub const GALLERY_ROW_HEIGHT_ESTIMATE: f32 = 198.0;
pub const GALLERY_GRID_FALLBACK_WIDTH: f32 = 800.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GallerySort {
    Newest,
    RatingHigh,
    RatingLow,
}

impl GallerySort {
    pub fn api_value(self) -> &'static str {
        match self {
            Self::Newest => "newest",
            Self::RatingHigh => "rating-high",
            Self::RatingLow => "rating-low",
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Newest => "Newest",
            Self::RatingHigh => "Rating high",
            Self::RatingLow => "Rating low",
        }
    }

    pub fn all() -> [GallerySort; 3] {
        [Self::Newest, Self::RatingHigh, Self::RatingLow]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GalleryColor {
    Red,
    Orange,
    Yellow,
    Green,
    Blue,
}

impl GalleryColor {
    pub fn api_value(self) -> &'static str {
        match self {
            Self::Red => "red",
            Self::Orange => "orange",
            Self::Yellow => "yellow",
            Self::Green => "green",
            Self::Blue => "blue",
        }
    }

    pub fn rgb(self) -> u32 {
        match self {
            Self::Red => 0xef4444,
            Self::Orange => 0xf97316,
            Self::Yellow => 0xfacc15,
            Self::Green => 0x10b981,
            Self::Blue => 0x3b82f6,
        }
    }

    pub fn all() -> [GalleryColor; 5] {
        [
            Self::Red,
            Self::Orange,
            Self::Yellow,
            Self::Green,
            Self::Blue,
        ]
    }
}

#[derive(Debug, Clone)]
pub enum ConfirmDelete {
    Gallery { id: String, name: String },
    Photo { id: String, filename: String },
    Photos { ids: Vec<String> },
}

impl ConfirmDelete {
    pub fn title(&self) -> &'static str {
        match self {
            Self::Gallery { .. } => "Delete gallery?",
            Self::Photo { .. } => "Delete photo?",
            Self::Photos { ids } if ids.len() == 1 => "Delete photo?",
            Self::Photos { .. } => "Delete photos?",
        }
    }

    pub fn description(&self) -> String {
        match self {
            Self::Gallery { name, .. } => format!(
                "This will permanently delete {name} and all its photos. This cannot be undone."
            ),
            Self::Photo { filename, .. } => {
                format!("{filename} will be permanently deleted. This cannot be undone.")
            }
            Self::Photos { ids } if ids.len() == 1 => {
                "This photo will be permanently deleted. This cannot be undone.".to_string()
            }
            Self::Photos { ids } => format!(
                "{} photos will be permanently deleted. This cannot be undone.",
                ids.len()
            ),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClipboardMode {
    Copy,
    Cut,
}

#[derive(Debug, Clone)]
pub struct GalleryClipboard {
    pub mode: ClipboardMode,
    pub photo_ids: Vec<String>,
    pub source_gallery_id: String,
}

#[derive(Debug, Clone, Copy)]
pub struct CardRect {
    pub x: f32,
    pub y: f32,
    pub w: f32,
    pub h: f32,
}

#[derive(Debug, Clone)]
pub struct GalleryMarquee {
    pub start_x: f32,
    pub start_y: f32,
    pub current_x: f32,
    pub current_y: f32,
    pub additive: bool,
    pub dragging: bool,
    pub origin_id: Option<String>,
    pub base_selection: HashSet<String>,
}

impl GalleryMarquee {
    pub fn rect(&self) -> CardRect {
        marquee_rect(self.start_x, self.start_y, self.current_x, self.current_y)
    }
}

#[derive(Debug, Clone)]
pub struct OpenGallery {
    pub id: String,
    pub name: String,
    pub photos: Vec<GalleryPhoto>,
    pub has_more: bool,
    pub total_count: u32,
    pub loading: bool,
}

pub struct GalleryBrowser {
    pub galleries: Arc<[GallerySummary]>,
    pub open: Option<Arc<OpenGallery>>,
    pub images: Arc<HashMap<String, Arc<RenderImage>>>,
    pub images_in_flight: HashSet<String>,
    pub loading: bool,
    pub error: Option<String>,
    pub confirm: Option<ConfirmDelete>,
    pub sort: GallerySort,
    pub min_rating: Option<u8>,
    pub color: Option<GalleryColor>,
    pub search: TextFieldState,
    pub rename: TextFieldState,
    pub create: TextFieldState,
    pub renaming: bool,
    pub creating: bool,
    pub creating_running: bool,
    pub request_gen: u64,
    pub selected: Arc<HashSet<String>>,
    pub clipboard: Option<GalleryClipboard>,
    pub marquee: Option<GalleryMarquee>,
    pub card_bounds: Arc<Mutex<Vec<(String, CardRect)>>>,
    pub transfer_running: bool,
    pub photo_scroll: UniformListScrollHandle,
    pub grid_width: f32,
}

impl GalleryBrowser {
    pub fn new() -> Self {
        Self {
            galleries: Arc::from([]),
            open: None,
            images: Arc::new(HashMap::new()),
            images_in_flight: HashSet::new(),
            loading: false,
            error: None,
            confirm: None,
            sort: GallerySort::Newest,
            min_rating: None,
            color: None,
            search: TextFieldState::new(),
            rename: TextFieldState::new(),
            create: TextFieldState::new(),
            renaming: false,
            creating: false,
            creating_running: false,
            request_gen: 0,
            selected: Arc::new(HashSet::new()),
            clipboard: None,
            marquee: None,
            card_bounds: Arc::new(Mutex::new(Vec::new())),
            transfer_running: false,
            photo_scroll: UniformListScrollHandle::new(),
            grid_width: 0.0,
        }
    }

    pub fn mutate_galleries(&mut self, f: impl FnOnce(&mut Vec<GallerySummary>)) {
        let mut list = self.galleries.to_vec();
        f(&mut list);
        self.galleries = Arc::from(list);
    }

    pub fn open_mut(&mut self) -> Option<&mut OpenGallery> {
        self.open.as_mut().map(Arc::make_mut)
    }

    pub fn images_mut(&mut self) -> &mut HashMap<String, Arc<RenderImage>> {
        Arc::make_mut(&mut self.images)
    }

    pub fn selected_mut(&mut self) -> &mut HashSet<String> {
        Arc::make_mut(&mut self.selected)
    }

    pub fn reset_filters(&mut self) {
        self.sort = GallerySort::Newest;
        self.min_rating = None;
        self.color = None;
        self.search.value.clear();
        self.search.clear_error();
    }

    pub fn photo_query(&self, offset: u32) -> PhotoListQuery {
        PhotoListQuery {
            offset,
            limit: PHOTO_PAGE_LIMIT,
            sort: self.sort.api_value().to_string(),
            rating: self.min_rating,
            color: self.color.map(|color| color.api_value().to_string()),
            file_name: {
                let term = self.search.value.trim();
                if term.is_empty() {
                    None
                } else {
                    Some(term.to_string())
                }
            },
        }
    }
}
