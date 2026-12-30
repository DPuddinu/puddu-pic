use super::thumbs::write_image_in;
use super::*;
use crate::api::GalleryPhoto;

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("puddupic-gallery-cache-{name}-{}", now_secs()));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn gallery(id: &str) -> GallerySummary {
    GallerySummary {
        id: id.to_string(),
        name: "Wedding".into(),
        slug: "wedding".into(),
        photo_count: 2,
        preview_url: Some("https://cdn.example/preview.jpg".into()),
    }
}

fn photo(id: &str) -> GalleryPhoto {
    GalleryPhoto {
        id: id.to_string(),
        url: Some(format!("https://cdn.example/{id}.jpg")),
        thumb_url: Some(format!("https://cdn.example/{id}-thumb.jpg")),
        avg_rating: 4.0,
        total_ratings: 1,
        color: Some("green".into()),
        filename: Some(format!("{id}.jpg")),
    }
}

fn query() -> PhotoListQuery {
    PhotoListQuery {
        offset: 0,
        limit: 12,
        sort: "newest".into(),
        rating: None,
        color: None,
        file_name: None,
    }
}

#[test]
fn list_round_trip_and_expiry() {
    let dir = temp_dir("list");
    let now = 1_000_000;
    write_list_in(&dir, &[gallery("g1")], now).unwrap();
    let cached = read_list_in(&dir, now + 60).unwrap();
    assert_eq!(cached[0].id, "g1");
    assert!(read_list_in(&dir, now + CACHE_TTL_SECS).is_none());
    clear_in(&dir);
}

#[test]
fn photos_round_trip_and_query_key() {
    let dir = temp_dir("photos");
    let now = 2_000_000;
    let mut filtered = query();
    filtered.rating = Some(4);
    write_photos_in(&dir, "g1", &query(), &[photo("p1")], 1, now).unwrap();
    write_photos_in(&dir, "g1", &filtered, &[photo("p2")], 1, now).unwrap();
    let cached = read_photos_in(&dir, "g1", &query(), now + 10).unwrap();
    assert_eq!(cached.photos[0].id, "p1");
    let filtered_cached = read_photos_in(&dir, "g1", &filtered, now + 10).unwrap();
    assert_eq!(filtered_cached.photos[0].id, "p2");
    assert!(read_photos_in(&dir, "g1", &query(), now + CACHE_TTL_SECS).is_none());
    clear_in(&dir);
}

#[test]
fn image_round_trip_and_clear() {
    let dir = temp_dir("images");
    let now = 3_000_000;
    write_image_in(&dir, "p1", &[0xff, 0xd8, 0xff, 0xd9], now).unwrap();
    assert_eq!(read_image_in(&dir, "p1").unwrap(), [0xff, 0xd8, 0xff, 0xd9]);
    clear_in(&dir);
    assert!(read_image_in(&dir, "p1").is_none());
}

#[test]
fn thumb_round_trip_replaces_legacy_bytes() {
    let dir = temp_dir("thumbs");
    let now = 4_000_000;
    write_image_in(&dir, "gallery-g1", &[0xff, 0xd8, 0xff, 0xd9], now).unwrap();
    assert!(read_thumb_in(&dir, "gallery-g1").is_none());
    let raster = Raster {
        width: 2,
        height: 1,
        bgra: vec![1, 2, 3, 4, 5, 6, 7, 8],
    };
    write_thumb_in(&dir, "gallery-g1", &raster).unwrap();
    let cached = read_thumb_in(&dir, "gallery-g1").unwrap();
    assert_eq!((cached.width, cached.height), (2, 1));
    assert_eq!(cached.bgra, raster.bgra);
    assert!(read_image_in(&dir, "gallery-g1").is_none());
    write_gallery_thumb_in(&dir, "g1", &raster).unwrap();
    let gallery_cached = read_gallery_thumb_in(&dir, "g1").unwrap();
    assert_eq!(gallery_cached.bgra, raster.bgra);
    clear_in(&dir);
}

#[test]
fn photo_thumbs_persist_while_gallery_exists() {
    let dir = temp_dir("photo-thumbs");
    let raster = Raster {
        width: 2,
        height: 1,
        bgra: vec![1, 2, 3, 4, 5, 6, 7, 8],
    };
    write_photo_thumb_in(&dir, "g1", "p1", &raster).unwrap();
    let cached = read_photo_thumb_in(&dir, "g1", "p1").unwrap();
    assert_eq!((cached.width, cached.height), (2, 1));
    assert_eq!(cached.bgra, raster.bgra);
    assert!(read_photo_thumb_in(&dir, "g2", "p1").is_none());
    clear_in(&dir);
}

#[test]
fn prune_deletes_thumbs_for_missing_galleries() {
    let dir = temp_dir("prune-thumbs");
    let raster = Raster {
        width: 1,
        height: 1,
        bgra: vec![9, 8, 7, 6],
    };
    write_photo_thumb_in(&dir, "g1", "p1", &raster).unwrap();
    write_photo_thumb_in(&dir, "g2", "p2", &raster).unwrap();
    write_gallery_thumb_in(&dir, "g2", &raster).unwrap();
    write_photos_in(&dir, "g2", &query(), &[photo("p2")], 1, 6_000_000).unwrap();
    write_list_in(&dir, &[gallery("g1"), gallery("g2")], 6_000_000).unwrap();
    prune_missing_galleries_in(&dir, &[gallery("g1")]);
    assert!(read_photo_thumb_in(&dir, "g1", "p1").is_some());
    assert!(read_photo_thumb_in(&dir, "g2", "p2").is_none());
    assert!(read_gallery_thumb_in(&dir, "g2").is_none());
    assert!(read_photos_in(&dir, "g2", &query(), 6_000_000).is_none());
    clear_in(&dir);
}
