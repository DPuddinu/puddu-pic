use std::fs;
use std::path::{Path, PathBuf};

use puddupic_core::Raster;
#[cfg(test)]
use serde::{Deserialize, Serialize};

use super::{hashed_name, write_bytes};
#[cfg(test)]
use super::write_json;

const THUMB_CACHE_VERSION: u32 = 1;

#[cfg(test)]
#[derive(Debug, Serialize, Deserialize)]
struct CachedImageMeta {
    fetched_at: u64,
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

fn image_path(dir: &Path, key: &str) -> PathBuf {
    dir.join("images").join(format!("{}.bin", hashed_name(key)))
}

fn image_meta_path(dir: &Path, key: &str) -> PathBuf {
    dir.join("images")
        .join(format!("{}.json", hashed_name(key)))
}

fn read_cached_image_bytes(dir: &Path, key: &str) -> Option<Vec<u8>> {
    fs::read(image_path(dir, key)).ok()
}

pub(super) fn read_thumb_in(dir: &Path, key: &str) -> Option<Raster> {
    let bytes = read_cached_image_bytes(dir, key)?;
    decode_thumb_bytes(&bytes)
}

pub(super) fn write_thumb_in(dir: &Path, key: &str, raster: &Raster) -> std::io::Result<()> {
    let images_dir = dir.join("images");
    fs::create_dir_all(&images_dir)?;
    write_bytes(&image_path(dir, key), &encode_thumb_bytes(raster)?)
}

pub(super) fn read_gallery_thumb_in(dir: &Path, gallery_id: &str) -> Option<Raster> {
    if let Ok(bytes) = fs::read(gallery_preview_thumb_path(dir, gallery_id)) {
        if let Some(raster) = decode_thumb_bytes(&bytes) {
            return Some(raster);
        }
    }
    let raster = read_thumb_in(dir, &format!("gallery-{gallery_id}"))?;
    let _ = write_gallery_thumb_in(dir, gallery_id, &raster);
    Some(raster)
}

pub(super) fn write_gallery_thumb_in(
    dir: &Path,
    gallery_id: &str,
    raster: &Raster,
) -> std::io::Result<()> {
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

pub(super) fn read_photo_thumb_in(dir: &Path, gallery_id: &str, photo_id: &str) -> Option<Raster> {
    if let Ok(bytes) = fs::read(photo_thumb_path(dir, gallery_id, photo_id)) {
        if let Some(raster) = decode_thumb_bytes(&bytes) {
            return Some(raster);
        }
    }
    let raster = read_thumb_in(dir, photo_id)?;
    let _ = write_photo_thumb_in(dir, gallery_id, photo_id, &raster);
    Some(raster)
}

pub(super) fn write_photo_thumb_in(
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

pub(super) fn read_image_in(dir: &Path, key: &str) -> Option<Vec<u8>> {
    let bytes = read_cached_image_bytes(dir, key)?;
    if is_encoded_image(&bytes) {
        Some(bytes)
    } else {
        None
    }
}

#[cfg(test)]
pub(super) fn write_image_in(
    dir: &Path,
    key: &str,
    bytes: &[u8],
    now: u64,
) -> std::io::Result<()> {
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

pub(super) fn invalidate_gallery_thumbs_in(dir: &Path, gallery_id: &str) {
    let _ = fs::remove_dir_all(gallery_thumbs_dir(dir, gallery_id));
    let preview_key = format!("gallery-{gallery_id}");
    let _ = fs::remove_file(image_path(dir, &preview_key));
    let _ = fs::remove_file(image_meta_path(dir, &preview_key));
}
