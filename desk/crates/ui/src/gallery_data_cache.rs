#[cfg(test)]
mod tests;
mod thumbs;

use std::collections::HashSet;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use puddupic_core::Raster;
use serde::{Deserialize, Serialize};

use crate::api::{GalleryPhoto, GallerySummary, PhotoListQuery};
use thumbs::{
    invalidate_gallery_thumbs_in, read_gallery_thumb_in, read_image_in, read_photo_thumb_in,
    read_thumb_in, write_gallery_thumb_in, write_photo_thumb_in, write_thumb_in,
};

const CACHE_TTL_SECS: u64 = 7 * 24 * 60 * 60;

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

fn photos_path(dir: &Path, gallery_id: &str, query: &PhotoListQuery) -> PathBuf {
    photos_dir(dir, gallery_id).join(format!("{}.json", photo_query_key(gallery_id, query)))
}

pub(super) fn hashed_name(value: &str) -> String {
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

pub(super) fn write_json(path: &Path, value: &impl Serialize) -> std::io::Result<()> {
    let bytes = serde_json::to_vec(value).map_err(std::io::Error::other)?;
    write_bytes(path, &bytes)
}

pub(super) fn write_bytes(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    let _ = fs::remove_file(path);
    fs::rename(&tmp, path)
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
