use std::collections::{HashMap, HashSet};
use std::sync::{Arc, Mutex};

use gpui::RenderImage;

use crate::api::{GalleryPhoto, GallerySummary, PhotoListQuery};
use crate::text_field::TextFieldState;

pub const PHOTO_PAGE_LIMIT: u32 = 12;
pub const MARQUEE_DRAG_THRESHOLD: f32 = 4.0;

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
    pub galleries: Vec<GallerySummary>,
    pub open: Option<OpenGallery>,
    pub images: HashMap<String, Arc<RenderImage>>,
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
    pub selected: HashSet<String>,
    pub clipboard: Option<GalleryClipboard>,
    pub marquee: Option<GalleryMarquee>,
    pub card_bounds: Arc<Mutex<Vec<(String, CardRect)>>>,
    pub transfer_running: bool,
}

impl GalleryBrowser {
    pub fn new() -> Self {
        Self {
            galleries: Vec::new(),
            open: None,
            images: HashMap::new(),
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
            selected: HashSet::new(),
            clipboard: None,
            marquee: None,
            card_bounds: Arc::new(Mutex::new(Vec::new())),
            transfer_running: false,
        }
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::GalleryPhoto;

    fn photo(id: &str) -> GalleryPhoto {
        GalleryPhoto {
            id: id.to_string(),
            url: None,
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
}
