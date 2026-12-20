use std::collections::{HashMap, HashSet};
use std::ops::Range;
use std::sync::{Arc, Mutex};

use gpui::{RenderImage, UniformListScrollHandle};

use crate::api::{GalleryPhoto, GallerySummary, PhotoListQuery};
use crate::text_field::TextFieldState;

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
    pub galleries: Arc<Vec<GallerySummary>>,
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
            galleries: Arc::new(Vec::new()),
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

    pub fn galleries_mut(&mut self) -> &mut Vec<GallerySummary> {
        Arc::make_mut(&mut self.galleries)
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

pub fn append_unique_photos(existing: &mut Vec<GalleryPhoto>, page: Vec<GalleryPhoto>) {
    let mut seen: HashSet<String> = existing.iter().map(|photo| photo.id.clone()).collect();
    for photo in page {
        if seen.insert(photo.id.clone()) {
            existing.push(photo);
        }
    }
}

pub fn should_load_more(open: &OpenGallery) -> bool {
    open.has_more && !open.loading
}

pub fn marquee_rect(ax: f32, ay: f32, bx: f32, by: f32) -> CardRect {
    let x = ax.min(bx);
    let y = ay.min(by);
    CardRect {
        x,
        y,
        w: (ax - bx).abs(),
        h: (ay - by).abs(),
    }
}

pub fn rects_overlap(a: CardRect, b: CardRect) -> bool {
    a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y
}

pub fn drag_exceeds_threshold(start_x: f32, start_y: f32, x: f32, y: f32) -> bool {
    (x - start_x).abs() > MARQUEE_DRAG_THRESHOLD || (y - start_y).abs() > MARQUEE_DRAG_THRESHOLD
}

pub fn photo_id_at(bounds: &[(String, CardRect)], x: f32, y: f32) -> Option<String> {
    bounds.iter().rev().find_map(|(id, rect)| {
        if x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h {
            Some(id.clone())
        } else {
            None
        }
    })
}

pub fn photo_ids_in_marquee(bounds: &[(String, CardRect)], marquee: CardRect) -> HashSet<String> {
    bounds
        .iter()
        .filter(|(_, rect)| rects_overlap(*rect, marquee))
        .map(|(id, _)| id.clone())
        .collect()
}

pub fn prune_selection(selected: &mut HashSet<String>, photos: &[GalleryPhoto]) {
    let ids: HashSet<&str> = photos.iter().map(|photo| photo.id.as_str()).collect();
    selected.retain(|id| ids.contains(id.as_str()));
}

pub fn gallery_grid_columns(width: f32) -> usize {
    let width = if width > 1.0 {
        width
    } else {
        GALLERY_GRID_FALLBACK_WIDTH
    };
    if width <= GALLERY_CARD_WIDTH {
        return 1;
    }
    (((width + GALLERY_GRID_GAP) / (GALLERY_CARD_WIDTH + GALLERY_GRID_GAP)).floor() as usize).max(1)
}

pub fn gallery_row_count(photo_count: usize, columns: usize) -> usize {
    if photo_count == 0 || columns == 0 {
        0
    } else {
        photo_count.div_ceil(columns)
    }
}

pub fn gallery_row_photo_range(row: usize, columns: usize, photo_count: usize) -> Range<usize> {
    let start = row.saturating_mul(columns).min(photo_count);
    let end = start.saturating_add(columns).min(photo_count);
    start..end
}

pub fn gallery_preview_image_key(gallery_id: &str) -> String {
    format!("gallery-{gallery_id}")
}

pub fn gallery_open_image_keep_ids(
    photos: &[GalleryPhoto],
    window: Range<usize>,
    visible_ids: impl IntoIterator<Item = impl AsRef<str>>,
) -> HashSet<String> {
    let mut keep = HashSet::new();
    let start = window.start.min(photos.len());
    let end = window.end.min(photos.len()).max(start);
    for photo in &photos[start..end] {
        keep.insert(photo.id.clone());
    }
    for id in visible_ids {
        keep.insert(id.as_ref().to_string());
    }
    keep
}

pub fn gallery_list_image_keep_ids(galleries: &[GallerySummary]) -> HashSet<String> {
    galleries
        .iter()
        .map(|gallery| gallery_preview_image_key(&gallery.id))
        .collect()
}

pub fn evict_gallery_image_map<V>(
    images: &mut HashMap<String, V>,
    keep: &HashSet<String>,
    pinned: &HashSet<String>,
    cap: usize,
) {
    images.retain(|key, _| keep.contains(key) || pinned.contains(key));
    if images.len() <= cap {
        return;
    }
    let victims: Vec<String> = images
        .keys()
        .filter(|key| !pinned.contains(key.as_str()))
        .cloned()
        .collect();
    for key in victims {
        if images.len() <= cap {
            break;
        }
        images.remove(&key);
    }
}

pub fn gallery_visible_photo_range(
    photo_count: usize,
    columns: usize,
    scroll_y: f32,
    viewport_h: f32,
    row_h: f32,
    margin_rows: usize,
) -> Range<usize> {
    if photo_count == 0 || columns == 0 {
        return 0..0;
    }
    let rows = gallery_row_count(photo_count, columns);
    let row_h = if row_h > 1.0 {
        row_h
    } else {
        GALLERY_ROW_HEIGHT_ESTIMATE
    };
    let viewport_h = if viewport_h > 1.0 {
        viewport_h
    } else {
        row_h * 4.0
    };
    let scroll_y = scroll_y.max(0.0);
    let first = ((scroll_y / row_h).floor() as usize).saturating_sub(margin_rows);
    let last = (((scroll_y + viewport_h) / row_h).ceil() as usize)
        .saturating_add(margin_rows)
        .min(rows);
    let start = first.saturating_mul(columns).min(photo_count);
    let end = last.saturating_mul(columns).min(photo_count);
    start..end.max(start)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::{GalleryPhoto, GallerySummary};

    fn photo(id: &str) -> GalleryPhoto {
        GalleryPhoto {
            id: id.to_string(),
            url: None,
            thumb_url: None,
            avg_rating: 0.0,
            total_ratings: 0,
            color: None,
            filename: Some(format!("{id}.jpg")),
        }
    }

    #[test]
    fn appends_only_new_photos() {
        let mut photos = vec![photo("a")];
        append_unique_photos(&mut photos, vec![photo("a"), photo("b")]);
        assert_eq!(photos.len(), 2);
        assert_eq!(photos[1].id, "b");
    }

    #[test]
    fn builds_photo_query_from_filters() {
        let mut browser = GalleryBrowser::new();
        browser.sort = GallerySort::RatingHigh;
        browser.min_rating = Some(4);
        browser.color = Some(GalleryColor::Green);
        browser.search.value = "  keep  ".into();
        let query = browser.photo_query(12);
        assert_eq!(query.offset, 12);
        assert_eq!(query.limit, PHOTO_PAGE_LIMIT);
        assert_eq!(query.sort, "rating-high");
        assert_eq!(query.rating, Some(4));
        assert_eq!(query.color.as_deref(), Some("green"));
        assert_eq!(query.file_name.as_deref(), Some("keep"));
    }

    #[test]
    fn resets_filters_to_defaults() {
        let mut browser = GalleryBrowser::new();
        browser.sort = GallerySort::RatingLow;
        browser.min_rating = Some(3);
        browser.color = Some(GalleryColor::Blue);
        browser.search.value = "keep".into();
        browser.reset_filters();
        assert_eq!(browser.sort, GallerySort::Newest);
        assert_eq!(browser.min_rating, None);
        assert_eq!(browser.color, None);
        assert!(browser.search.value.is_empty());
    }

    #[test]
    fn loads_more_only_when_idle_and_available() {
        let mut open = OpenGallery {
            id: "g".into(),
            name: "Wedding".into(),
            photos: Vec::new(),
            has_more: true,
            total_count: 20,
            loading: false,
        };
        assert!(should_load_more(&open));
        open.loading = true;
        assert!(!should_load_more(&open));
        open.loading = false;
        open.has_more = false;
        assert!(!should_load_more(&open));
    }

    #[test]
    fn marquee_selects_overlapping_cards() {
        let rect = marquee_rect(30.0, 40.0, 10.0, 5.0);
        assert_eq!(rect.x, 10.0);
        assert_eq!(rect.y, 5.0);
        assert_eq!(rect.w, 20.0);
        assert_eq!(rect.h, 35.0);
        let bounds = vec![
            (
                "a".into(),
                CardRect {
                    x: 0.0,
                    y: 0.0,
                    w: 20.0,
                    h: 20.0,
                },
            ),
            (
                "b".into(),
                CardRect {
                    x: 25.0,
                    y: 25.0,
                    w: 20.0,
                    h: 20.0,
                },
            ),
        ];
        let hit = photo_ids_in_marquee(&bounds, rect);
        assert!(hit.contains("a"));
        assert!(hit.contains("b"));
        assert_eq!(photo_id_at(&bounds, 5.0, 5.0).as_deref(), Some("a"));
        assert!(photo_id_at(&bounds, 22.0, 22.0).is_none());
        assert!(!drag_exceeds_threshold(0.0, 0.0, 2.0, 2.0));
        assert!(drag_exceeds_threshold(0.0, 0.0, 8.0, 0.0));
    }

    #[test]
    fn gallery_grid_virtual_window_covers_visible_rows() {
        assert_eq!(gallery_grid_columns(196.0), 1);
        assert_eq!(gallery_grid_columns(196.0 * 3.0 + 16.0 * 2.0), 3);
        assert_eq!(gallery_row_count(10, 3), 4);
        assert_eq!(gallery_row_photo_range(1, 3, 10), 3..6);
        assert_eq!(gallery_row_photo_range(3, 3, 10), 9..10);
        let range = gallery_visible_photo_range(100, 4, 0.0, 400.0, 200.0, 1);
        assert_eq!(range.start, 0);
        assert!(range.end >= 12);
        assert!(range.end < 100);
        let scrolled = gallery_visible_photo_range(100, 4, 800.0, 400.0, 200.0, 1);
        assert!(scrolled.start > 0);
        assert!(scrolled.end > scrolled.start);
        assert!(scrolled.end <= 100);
    }

    #[test]
    fn evicts_open_gallery_images_outside_window() {
        let photos: Vec<GalleryPhoto> = (0..8).map(|i| photo(&format!("p{i}"))).collect();
        let keep = gallery_open_image_keep_ids(&photos, 2..5, ["p2"]);
        assert!(keep.contains("p2"));
        assert!(keep.contains("p3"));
        assert!(keep.contains("p4"));
        assert!(!keep.contains("p0"));
        assert!(!keep.contains("p7"));
        let mut images = HashMap::new();
        for i in 0..8 {
            images.insert(format!("p{i}"), i);
        }
        images.insert(gallery_preview_image_key("g1"), 99);
        let pinned: HashSet<String> = ["p2".to_string()].into_iter().collect();
        evict_gallery_image_map(&mut images, &keep, &pinned, 160);
        assert_eq!(images.len(), 3);
        assert!(images.contains_key("p2"));
        assert!(images.contains_key("p3"));
        assert!(images.contains_key("p4"));
        assert!(!images.contains_key("p0"));
        assert!(!images.contains_key(&gallery_preview_image_key("g1")));
    }

    #[test]
    fn keeps_visible_cards_when_over_cap() {
        let mut images = HashMap::new();
        for i in 0..6 {
            images.insert(format!("p{i}"), i);
        }
        let keep: HashSet<String> = (0..6).map(|i| format!("p{i}")).collect();
        let pinned: HashSet<String> = ["p0".to_string(), "p1".to_string()].into_iter().collect();
        evict_gallery_image_map(&mut images, &keep, &pinned, 3);
        assert!(images.contains_key("p0"));
        assert!(images.contains_key("p1"));
        assert_eq!(images.len(), 3);
    }

    #[test]
    fn list_keep_ids_are_collection_previews() {
        let galleries = vec![GallerySummary {
            id: "g1".into(),
            name: "Wedding".into(),
            slug: String::new(),
            photo_count: 4,
            preview_url: Some("https://cdn.example/preview.jpg".into()),
        }];
        let keep = gallery_list_image_keep_ids(&galleries);
        assert!(keep.contains("gallery-g1"));
        assert_eq!(keep.len(), 1);
        let mut images = HashMap::new();
        images.insert("gallery-g1".to_string(), 1);
        images.insert("p0".to_string(), 2);
        evict_gallery_image_map(&mut images, &keep, &keep, 160);
        assert!(images.contains_key("gallery-g1"));
        assert!(!images.contains_key("p0"));
    }
}
