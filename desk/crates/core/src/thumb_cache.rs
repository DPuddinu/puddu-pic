use std::fs::{self, File};
use std::hash::{Hash, Hasher};
use std::io::{self, BufReader, Write};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use exif::{In, Reader as ExifReader, Tag};
use rayon::prelude::*;

use crate::decode::{Raster, decode_fit, decode_jpeg_bytes_with_orientation};
use crate::index::PhotoId;

const CACHE_VERSION: u32 = 4;
const MIN_EXIF_THUMB_EDGE: u32 = 96;

pub fn cache_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("XDG_CACHE_HOME").map(PathBuf::from))
        .unwrap_or_else(std::env::temp_dir);
    base.join("PudduPicDesk").join("thumbs")
}

pub fn load_or_decode(
    path: &Path,
    mtime: Option<SystemTime>,
    size: u64,
    max_edge: u32,
) -> io::Result<Raster> {
    let key = cache_key(path, mtime, size, max_edge);
    let cache_path = cache_dir().join(format!("{key}.bin"));
    if let Ok(raster) = read_cache(&cache_path) {
        return Ok(raster);
    }
    let raster = if let Some(raster) = try_exif_thumb(path, max_edge) {
        raster
    } else {
        decode_fit(path, max_edge)?
    };
    let _ = write_cache(&cache_path, &raster);
    Ok(raster)
}

pub fn load_thumbs_parallel(
    jobs: Vec<(PhotoId, PathBuf, Option<SystemTime>, u64)>,
    max_edge: u32,
) -> Vec<(PhotoId, io::Result<Raster>)> {
    jobs.into_par_iter()
        .map(|(id, path, mtime, size)| (id, load_or_decode(&path, mtime, size, max_edge)))
        .collect()
}

fn try_exif_thumb(path: &Path, max_edge: u32) -> Option<Raster> {
    let file = File::open(path).ok()?;
    let mut reader = BufReader::new(file);
    let exif = ExifReader::new().read_from_container(&mut reader).ok()?;
    let offset = exif
        .get_field(Tag::JPEGInterchangeFormat, In::THUMBNAIL)?
        .value
        .get_uint(0)? as usize;
    let len = exif
        .get_field(Tag::JPEGInterchangeFormatLength, In::THUMBNAIL)?
        .value
        .get_uint(0)? as usize;
    let buf = exif.buf();
    let jpeg = buf.get(offset..offset.checked_add(len)?)?;
    if jpeg.len() < 32 || jpeg[0] != 0xff || jpeg[1] != 0xd8 {
        return None;
    }
    let orientation = exif
        .get_field(Tag::Orientation, In::THUMBNAIL)
        .or_else(|| exif.get_field(Tag::Orientation, In::PRIMARY))
        .and_then(|f| f.value.get_uint(0))
        .map(|v| v as u16)
        .unwrap_or(1);
    let raster = decode_jpeg_bytes_with_orientation(jpeg, max_edge, orientation).ok()?;
    if raster.width.max(raster.height) < MIN_EXIF_THUMB_EDGE {
        return None;
    }
    Some(raster)
}

fn cache_key(path: &Path, mtime: Option<SystemTime>, size: u64, max_edge: u32) -> String {
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    path.hash(&mut hasher);
    mtime.hash(&mut hasher);
    size.hash(&mut hasher);
    max_edge.hash(&mut hasher);
    CACHE_VERSION.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
}

fn read_cache(path: &Path) -> io::Result<Raster> {
    let bytes = fs::read(path)?;
    let Some((header, rest)) = bytes.split_at_checked(12) else {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "short cache"));
    };
    let width = u32::from_le_bytes([header[0], header[1], header[2], header[3]]);
    let height = u32::from_le_bytes([header[4], header[5], header[6], header[7]]);
    let version = u32::from_le_bytes([header[8], header[9], header[10], header[11]]);
    if version != CACHE_VERSION {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "version"));
    }
    if width == 0 || height == 0 {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "empty cache"));
    }
    let expected = (width as usize)
        .checked_mul(height as usize)
        .and_then(|n| n.checked_mul(4))
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "size overflow"))?;
    let bgra = rest.to_vec();
    if bgra.len() != expected {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "size mismatch"));
    }
    Ok(Raster {
        width,
        height,
        bgra,
    })
}

fn write_cache(path: &Path, raster: &Raster) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("bin.tmp");
    let mut file = fs::File::create(&tmp)?;
    file.write_all(&raster.width.to_le_bytes())?;
    file.write_all(&raster.height.to_le_bytes())?;
    file.write_all(&CACHE_VERSION.to_le_bytes())?;
    file.write_all(&raster.bgra)?;
    drop(file);
    fs::rename(&tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::codecs::jpeg::JpegEncoder;
    use image::{ColorType, ImageEncoder};

    #[test]
    fn thumb_cache_round_trip_preserves_aspect_and_bgra() {
        let dir = std::env::temp_dir().join("puddupic-thumb-cache-test");
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("landscape.jpg");
        let pixels = vec![42u8; 640 * 320 * 3];
        let mut jpeg = Vec::new();
        JpegEncoder::new_with_quality(&mut jpeg, 85)
            .write_image(&pixels, 640, 320, ColorType::Rgb8.into())
            .unwrap();
        fs::write(&path, &jpeg).unwrap();

        let meta = fs::metadata(&path).unwrap();
        let mtime = meta.modified().ok();
        let size = meta.len();

        let first = load_or_decode(&path, mtime, size, 160).unwrap();
        assert_eq!((first.width, first.height), (160, 80));

        // Second call hits disk cache even if original file were unchanged.
        let cached = load_or_decode(&path, mtime, size, 160).unwrap();
        assert_eq!((cached.width, cached.height), (160, 80));
        assert_eq!(cached.bgra, first.bgra);
    }

    #[test]
    fn read_cache_rejects_zero_dimensions() {
        let dir = std::env::temp_dir().join("puddupic-thumb-cache-zero-test");
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("zero.bin");
        let mut bytes = Vec::new();
        bytes.extend_from_slice(&0u32.to_le_bytes());
        bytes.extend_from_slice(&10u32.to_le_bytes());
        bytes.extend_from_slice(&CACHE_VERSION.to_le_bytes());
        fs::write(&path, &bytes).unwrap();
        assert!(read_cache(&path).is_err());
    }
}
