use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize};
use std::sync::{Arc, Mutex};

use gpui::{RenderImage, UniformListScrollHandle};
use puddupic_core::{CullMark, PhotoId, PhotoMeta, ViewFilter};

use crate::api::{self, GalleryMode};
use crate::galleries::{
    self, CardRect, ConfirmDelete, GalleryClipboard, GalleryColor, GalleryMarquee, GallerySort,
};
use crate::upload::UploadProgress;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Mode {
    Review,
    Compress,
    Upload,
    Galleries,
}

impl Mode {
    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::Review => "Review",
            Self::Compress => "Compress",
            Self::Upload => "Upload",
            Self::Galleries => "Galleries",
        }
    }

    pub(crate) fn all() -> [Mode; 4] {
        [Self::Review, Self::Compress, Self::Upload, Self::Galleries]
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum HeaderFilter {
    All,
    Jpeg,
    Raw,
    Kept,
    Unrated,
}

impl HeaderFilter {
    pub(crate) fn label(self) -> &'static str {
        match self {
            Self::All => "All",
            Self::Jpeg => "JPEG",
            Self::Raw => "RAW",
            Self::Kept => "Kept",
            Self::Unrated => "Unrated",
        }
    }

    pub(crate) fn all() -> [HeaderFilter; 5] {
        [Self::All, Self::Jpeg, Self::Raw, Self::Kept, Self::Unrated]
    }

    pub(crate) fn key(self) -> &'static str {
        match self {
            Self::All => "all",
            Self::Jpeg => "jpeg",
            Self::Raw => "raw",
            Self::Kept => "kept",
            Self::Unrated => "unrated",
        }
    }

    pub(crate) fn from_key(key: &str) -> Option<Self> {
        match key {
            "all" => Some(Self::All),
            "jpeg" => Some(Self::Jpeg),
            "raw" => Some(Self::Raw),
            "kept" => Some(Self::Kept),
            "unrated" => Some(Self::Unrated),
            _ => None,
        }
    }

    pub(crate) fn matches(self, meta: &PhotoMeta) -> bool {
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
pub(crate) enum CompareSlot {
    A,
    B,
}

pub(crate) struct CompareSession {
    pub(crate) a: PhotoId,
    pub(crate) b: PhotoId,
    pub(crate) locked_a: bool,
    pub(crate) locked_b: bool,
    pub(crate) selected: Option<CompareSlot>,
    pub(crate) preview_a: Option<Arc<RenderImage>>,
    pub(crate) preview_b: Option<Arc<RenderImage>>,
    pub(crate) preview_gen: u64,
}

pub(crate) struct CullRunState {
    pub(crate) is_move: bool,
    pub(crate) done: Arc<AtomicUsize>,
    pub(crate) total: usize,
    pub(crate) cancel: Arc<AtomicBool>,
}

pub(crate) struct CullSession {
    pub(crate) dest_dir: PathBuf,
    pub(crate) pass: u32,
    pub(crate) pool: Option<HashSet<PhotoId>>,
    pub(crate) running: Option<CullRunState>,
}

pub(crate) struct CompressRunState {
    pub(crate) done: Arc<AtomicUsize>,
    pub(crate) total: usize,
    pub(crate) cancel: Arc<AtomicBool>,
}

pub(crate) struct CompressSession {
    pub(crate) quality: u8,
    pub(crate) max_long_edge: u32,
    pub(crate) kept_only: bool,
    pub(crate) dest_dir: PathBuf,
    pub(crate) running: Option<CompressRunState>,
}

#[derive(Clone, PartialEq, Eq)]
pub(crate) enum GalleryImageWindow {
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
pub(crate) enum PickerOutcome {
    Picked(Vec<PathBuf>),
    Cancelled,
    Error(String),
}

pub(crate) struct CullSidebarInfo {
    pub(crate) pass: u32,
    pub(crate) kept_count: usize,
    pub(crate) narrowed: bool,
    pub(crate) dest_label: String,
    pub(crate) running: Option<(bool, usize, usize)>,
}

pub(crate) struct CompressSidebarInfo {
    pub(crate) quality: u8,
    pub(crate) max_long_edge: u32,
    pub(crate) kept_only: bool,
    pub(crate) kept_count: usize,
    pub(crate) dest_label: String,
    pub(crate) running: Option<(usize, usize)>,
}

#[derive(Clone)]
pub(crate) struct UploadSidebarInfo {
    pub(crate) name: String,
    pub(crate) error: Option<String>,
    pub(crate) disabled: bool,
    pub(crate) focused: bool,
    pub(crate) running: bool,
    pub(crate) progress: Option<UploadProgress>,
    pub(crate) message: Option<String>,
    pub(crate) kept_count: usize,
    pub(crate) mode: Option<GalleryMode>,
}

#[derive(Clone)]
pub(crate) struct GalleryUi {
    pub(crate) galleries: Arc<[api::GallerySummary]>,
    pub(crate) open: Option<Arc<galleries::OpenGallery>>,
    pub(crate) images: Arc<HashMap<String, Arc<RenderImage>>>,
    pub(crate) loading: bool,
    pub(crate) error: Option<String>,
    pub(crate) sort: GallerySort,
    pub(crate) min_rating: Option<u8>,
    pub(crate) color: Option<GalleryColor>,
    pub(crate) search: String,
    pub(crate) search_error: Option<String>,
    pub(crate) search_focused: bool,
    pub(crate) rename: String,
    pub(crate) rename_error: Option<String>,
    pub(crate) rename_focused: bool,
    pub(crate) renaming: bool,
    pub(crate) create: String,
    pub(crate) create_error: Option<String>,
    pub(crate) create_focused: bool,
    pub(crate) create_mode: Option<GalleryMode>,
    pub(crate) creating: bool,
    pub(crate) creating_running: bool,
    pub(crate) confirm: Option<ConfirmDelete>,
    pub(crate) uploading: bool,
    pub(crate) upload_progress: Option<UploadProgress>,
    pub(crate) upload_message: Option<String>,
    pub(crate) selected: Arc<HashSet<String>>,
    pub(crate) clipboard: Option<GalleryClipboard>,
    pub(crate) marquee: Option<GalleryMarquee>,
    pub(crate) card_bounds: Arc<Mutex<Vec<(String, CardRect)>>>,
    pub(crate) photo_scroll: UniformListScrollHandle,
    pub(crate) grid_width: f32,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum GalleryField {
    Search,
    Rename,
    Create,
}
