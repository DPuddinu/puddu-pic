use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use gpui::RenderImage;

use crate::api::{GalleryPhoto, GallerySummary, PhotoListQuery};
use crate::text_field::TextFieldState;

pub const PHOTO_PAGE_LIMIT: u32 = 12;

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
}

impl ConfirmDelete {
    pub fn title(&self) -> &'static str {
        match self {
            Self::Gallery { .. } => "Delete gallery?",
            Self::Photo { .. } => "Delete photo?",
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
        }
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
    pub renaming: bool,
    pub request_gen: u64,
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
            renaming: false,
            request_gen: 0,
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
}
