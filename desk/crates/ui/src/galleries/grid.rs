use std::collections::{HashMap, HashSet};
use std::ops::Range;

use crate::api::{GalleryPhoto, GallerySummary};

use super::{
    CardRect, GALLERY_CARD_WIDTH, GALLERY_GRID_FALLBACK_WIDTH, GALLERY_GRID_GAP,
    GALLERY_ROW_HEIGHT_ESTIMATE, MARQUEE_DRAG_THRESHOLD, OpenGallery,
};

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
