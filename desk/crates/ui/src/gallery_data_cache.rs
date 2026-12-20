use std::collections::HashSet;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use puddupic_core::Raster;
use serde::{Deserialize, Serialize};

use crate::api::{GalleryPhoto, GallerySummary, PhotoListQuery};

const CACHE_TTL_SECS: u64 = 7 * 24 * 60 * 60;
const THUMB_CACHE_VERSION: u32 = 1;

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CachedList {
    fetched_at: u64,
    galleries: Vec<GallerySummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CachedPhotos {
    fetched_at: u64,
    pub photos: Vec<GalleryPhoto>,
    pub total_count: u32,
}

pub fn cache_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("XDG_CACHE_HOME").map(PathBuf::from))
        .unwrap_or_else(std::env::temp_dir);
    base.join("PudduPicDesk").join("galleries")
}

pub fn read_list() -> Option<Vec<GallerySummary>> {
    read_list_in(&cache_dir(), now_secs())
}

pub fn write_list(galleries: &[GallerySummary]) {
    let _ = write_list_in(&cache_dir(), galleries, now_secs());
}

pub fn read_photos(gallery_id: &str, query: &PhotoListQuery) -> Option<CachedPhotos> {
    read_photos_in(&cache_dir(), gallery_id, query, now_secs())
}

pub fn write_photos(
    gallery_id: &str,
    query: &PhotoListQuery,
    photos: &[GalleryPhoto],
    total_count: u32,
) {
    let _ = write_photos_in(
        &cache_dir(),
        gallery_id,
        query,
        photos,
        total_count,
        now_secs(),
    );
}

pub fn read_thumb(key: &str) -> Option<Raster> {
    read_thumb_in(&cache_dir(), key)
}

pub fn write_thumb(key: &str, raster: &Raster) {
    let _ = write_thumb_in(&cache_dir(), key, raster);
}

pub fn read_gallery_thumb(gallery_id: &str) -> Option<Raster> {
    read_gallery_thumb_in(&cache_dir(), gallery_id)
}

pub fn write_gallery_thumb(gallery_id: &str, raster: &Raster) {
    let _ = write_gallery_thumb_in(&cache_dir(), gallery_id, raster);
}

pub fn read_photo_thumb(gallery_id: &str, photo_id: &str) -> Option<Raster> {
    read_photo_thumb_in(&cache_dir(), gallery_id, photo_id)
}

pub fn write_photo_thumb(gallery_id: &str, photo_id: &str, raster: &Raster) {
    let _ = write_photo_thumb_in(&cache_dir(), gallery_id, photo_id, raster);
}

pub fn read_image(key: &str) -> Option<Vec<u8>> {
    read_image_in(&cache_dir(), key)
}

pub fn invalidate_list() {
    let _ = fs::remove_file(list_path(&cache_dir()));
}

pub fn invalidate_gallery_photos(gallery_id: &str) {
    let _ = fs::remove_dir_all(photos_dir(&cache_dir(), gallery_id));
}

pub fn invalidate_gallery_thumbs(gallery_id: &str) {
    invalidate_gallery_thumbs_in(&cache_dir(), gallery_id);
}

pub fn prune_missing_galleries(galleries: &[GallerySummary]) {
    prune_missing_galleries_in(&cache_dir(), galleries);
}

pub fn clear() {
    clear_in(&cache_dir());
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

fn is_fresh(fetched_at: u64, now: u64) -> bool {
    now.saturating_sub(fetched_at) < CACHE_TTL_SECS
}

fn list_path(dir: &Path) -> PathBuf {
    dir.join("list.json")
}

fn photos_dir(dir: &Path, gallery_id: &str) -> PathBuf {
    dir.join("photos").join(hashed_name(gallery_id))
}

fn gallery_thumbs_dir(dir: &Path, gallery_id: &str) -> PathBuf {
    dir.join("thumbs").join(hashed_name(gallery_id))
}

fn gallery_thumbs_id_path(dir: &Path, gallery_id: &str) -> PathBuf {
    gallery_thumbs_dir(dir, gallery_id).join("id")
}

fn photo_thumb_path(dir: &Path, gallery_id: &str, photo_id: &str) -> PathBuf {
    gallery_thumbs_dir(dir, gallery_id).join(format!("{}.bin", hashed_name(photo_id)))
}

fn gallery_preview_thumb_path(dir: &Path, gallery_id: &str) -> PathBuf {
    gallery_thumbs_dir(dir, gallery_id).join("preview.bin")
}

fn photos_path(dir: &Path, gallery_id: &str, query: &PhotoListQuery) -> PathBuf {
    photos_dir(dir, gallery_id).join(format!("{}.json", photo_query_key(gallery_id, query)))
}

fn image_path(dir: &Path, key: &str) -> PathBuf {
    dir.join("images").join(format!("{}.bin", hashed_name(key)))
}

fn image_meta_path(dir: &Path, key: &str) -> PathBuf {
    dir.join("images")
        .join(format!("{}.json", hashed_name(key)))
}

fn hashed_name(value: &str) -> String {
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    value.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn photo_query_key(gallery_id: &str, query: &PhotoListQuery) -> String {
    hashed_name(&format!(
        "{}|{}|{}|{}|{}",
        gallery_id,
        query.sort,
        query
            .rating
            .map(|rating| rating.to_string())
            .unwrap_or_default(),
        query.color.as_deref().unwrap_or(""),
        query.file_name.as_deref().unwrap_or(""),
    ))
}

fn read_list_in(dir: &Path, now: u64) -> Option<Vec<GallerySummary>> {
    let bytes = fs::read(list_path(dir)).ok()?;
    let cached: CachedList = serde_json::from_slice(&bytes).ok()?;
    if !is_fresh(cached.fetched_at, now) {
        return None;
    }
    Some(cached.galleries)
}

fn write_list_in(dir: &Path, galleries: &[GallerySummary], now: u64) -> std::io::Result<()> {
    fs::create_dir_all(dir)?;
    let cached = CachedList {
        fetched_at: now,
        galleries: galleries.to_vec(),
    };
    write_json(&list_path(dir), &cached)
}

fn read_photos_in(
    dir: &Path,
    gallery_id: &str,
    query: &PhotoListQuery,
    now: u64,
) -> Option<CachedPhotos> {
    let bytes = fs::read(photos_path(dir, gallery_id, query)).ok()?;
    let cached: CachedPhotos = serde_json::from_slice(&bytes).ok()?;
    if !is_fresh(cached.fetched_at, now) {
        return None;
    }
    Some(cached)
}

fn write_photos_in(
    dir: &Path,
    gallery_id: &str,
    query: &PhotoListQuery,
    photos: &[GalleryPhoto],
    total_count: u32,
    now: u64,
) -> std::io::Result<()> {
    let path = photos_path(dir, gallery_id, query);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let cached = CachedPhotos {
        fetched_at: now,
        photos: photos.to_vec(),
        total_count,
    };
    write_json(&path, &cached)
}

#[cfg(test)]
#[derive(Debug, Serialize, Deserialize)]
struct CachedImageMeta {
    fetched_at: u64,
}

fn read_cached_image_bytes(dir: &Path, key: &str) -> Option<Vec<u8>> {
    fs::read(image_path(dir, key)).ok()
}

fn read_thumb_in(dir: &Path, key: &str) -> Option<Raster> {
    let bytes = read_cached_image_bytes(dir, key)?;
    decode_thumb_bytes(&bytes)
}

fn write_thumb_in(dir: &Path, key: &str, raster: &Raster) -> std::io::Result<()> {
    let images_dir = dir.join("images");
    fs::create_dir_all(&images_dir)?;
    write_bytes(&image_path(dir, key), &encode_thumb_bytes(raster)?)
}

fn read_gallery_thumb_in(dir: &Path, gallery_id: &str) -> Option<Raster> {
    if let Ok(bytes) = fs::read(gallery_preview_thumb_path(dir, gallery_id)) {
        if let Some(raster) = decode_thumb_bytes(&bytes) {
            return Some(raster);
        }
    }
    let raster = read_thumb_in(dir, &format!("gallery-{gallery_id}"))?;
    let _ = write_gallery_thumb_in(dir, gallery_id, &raster);
    Some(raster)
}

fn write_gallery_thumb_in(dir: &Path, gallery_id: &str, raster: &Raster) -> std::io::Result<()> {
    let thumbs_dir = gallery_thumbs_dir(dir, gallery_id);
    fs::create_dir_all(&thumbs_dir)?;
    write_bytes(
        &gallery_thumbs_id_path(dir, gallery_id),
        gallery_id.as_bytes(),
    )?;
    write_bytes(
        &gallery_preview_thumb_path(dir, gallery_id),
        &encode_thumb_bytes(raster)?,
    )
}

fn read_photo_thumb_in(dir: &Path, gallery_id: &str, photo_id: &str) -> Option<Raster> {
    if let Ok(bytes) = fs::read(photo_thumb_path(dir, gallery_id, photo_id)) {
        if let Some(raster) = decode_thumb_bytes(&bytes) {
            return Some(raster);
        }
    }
    let raster = read_thumb_in(dir, photo_id)?;
    let _ = write_photo_thumb_in(dir, gallery_id, photo_id, &raster);
    Some(raster)
}

fn write_photo_thumb_in(
    dir: &Path,
    gallery_id: &str,
    photo_id: &str,
    raster: &Raster,
) -> std::io::Result<()> {
    let thumbs_dir = gallery_thumbs_dir(dir, gallery_id);
    fs::create_dir_all(&thumbs_dir)?;
    write_bytes(
        &gallery_thumbs_id_path(dir, gallery_id),
        gallery_id.as_bytes(),
    )?;
    write_bytes(
        &photo_thumb_path(dir, gallery_id, photo_id),
        &encode_thumb_bytes(raster)?,
    )
}

fn read_image_in(dir: &Path, key: &str) -> Option<Vec<u8>> {
    let bytes = read_cached_image_bytes(dir, key)?;
    if is_encoded_image(&bytes) {
        Some(bytes)
    } else {
        None
    }
}

#[cfg(test)]
fn write_image_in(dir: &Path, key: &str, bytes: &[u8], now: u64) -> std::io::Result<()> {
    let images_dir = dir.join("images");
    fs::create_dir_all(&images_dir)?;
    write_bytes(&image_path(dir, key), bytes)?;
    write_json(
        &image_meta_path(dir, key),
        &CachedImageMeta { fetched_at: now },
    )
}

fn encode_thumb_bytes(raster: &Raster) -> std::io::Result<Vec<u8>> {
    let expected = (raster.width as usize)
        .saturating_mul(raster.height as usize)
        .saturating_mul(4);
    if raster.width == 0 || raster.height == 0 || raster.bgra.len() != expected {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "thumb size mismatch",
        ));
    }
    let mut bytes = Vec::with_capacity(12 + raster.bgra.len());
    bytes.extend_from_slice(&raster.width.to_le_bytes());
    bytes.extend_from_slice(&raster.height.to_le_bytes());
    bytes.extend_from_slice(&THUMB_CACHE_VERSION.to_le_bytes());
    bytes.extend_from_slice(&raster.bgra);
    Ok(bytes)
}

fn decode_thumb_bytes(bytes: &[u8]) -> Option<Raster> {
    if bytes.len() < 12 || is_encoded_image(bytes) {
        return None;
    }
    let width = u32::from_le_bytes(bytes[0..4].try_into().ok()?);
    let height = u32::from_le_bytes(bytes[4..8].try_into().ok()?);
    let version = u32::from_le_bytes(bytes[8..12].try_into().ok()?);
    if version != THUMB_CACHE_VERSION || width == 0 || height == 0 {
        return None;
    }
    let bgra = bytes[12..].to_vec();
    if bgra.len() != (width as usize) * (height as usize) * 4 {
        return None;
    }
    Some(Raster {
        width,
        height,
        bgra,
    })
}

fn is_encoded_image(bytes: &[u8]) -> bool {
    bytes.starts_with(&[0xff, 0xd8]) || bytes.starts_with(&[0x89, b'P', b'N', b'G'])
}

fn write_json(path: &Path, value: &impl Serialize) -> std::io::Result<()> {
    let bytes = serde_json::to_vec(value).map_err(std::io::Error::other)?;
    write_bytes(path, &bytes)
}

fn write_bytes(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    let _ = fs::remove_file(path);
    fs::rename(&tmp, path)
}

fn invalidate_gallery_thumbs_in(dir: &Path, gallery_id: &str) {
    let _ = fs::remove_dir_all(gallery_thumbs_dir(dir, gallery_id));
    let preview_key = format!("gallery-{gallery_id}");
    let _ = fs::remove_file(image_path(dir, &preview_key));
    let _ = fs::remove_file(image_meta_path(dir, &preview_key));
}

fn cached_list_gallery_ids(dir: &Path) -> Vec<String> {
    let Ok(bytes) = fs::read(list_path(dir)) else {
        return Vec::new();
    };
    let Ok(cached) = serde_json::from_slice::<CachedList>(&bytes) else {
        return Vec::new();
    };
    cached
        .galleries
        .into_iter()
        .map(|gallery| gallery.id)
        .collect()
}

fn prune_missing_gallery(dir: &Path, gallery_id: &str, live: &HashSet<&str>) {
    if live.contains(gallery_id) {
        return;
    }
    invalidate_gallery_thumbs_in(dir, gallery_id);
    let _ = fs::remove_dir_all(photos_dir(dir, gallery_id));
}

fn prune_missing_galleries_in(dir: &Path, galleries: &[GallerySummary]) {
    let live: HashSet<&str> = galleries
        .iter()
        .map(|gallery| gallery.id.as_str())
        .collect();
    for gallery_id in cached_list_gallery_ids(dir) {
        prune_missing_gallery(dir, &gallery_id, &live);
    }
    let thumbs_root = dir.join("thumbs");
    let Ok(entries) = fs::read_dir(&thumbs_root) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Ok(gallery_id) = fs::read_to_string(path.join("id")) else {
            continue;
        };
        prune_missing_gallery(dir, gallery_id.trim(), &live);
    }
}

fn clear_in(dir: &Path) {
    let _ = fs::remove_dir_all(dir);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::api::GalleryPhoto;

    fn temp_dir(name: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("puddupic-gallery-cache-{name}-{}", now_secs()));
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
        assert_eq!(
            read_image_in(&dir, "p1").unwrap(),
            [0xff, 0xd8, 0xff, 0xd9]
        );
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
}
