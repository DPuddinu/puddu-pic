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
