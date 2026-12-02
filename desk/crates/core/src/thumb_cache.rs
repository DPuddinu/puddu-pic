use std::fs::{self, File};
use std::hash::{Hash, Hasher};
use std::io::{self, BufReader, Write};
use std::path::{Path, PathBuf};
use std::time::SystemTime;

use kamadak_exif::{In, Reader as ExifReader, Tag};
use rayon::prelude::*;

use crate::decode::{Raster, decode_fit, decode_jpeg_bytes};
use crate::index::PhotoId;

const CACHE_VERSION: u32 = 2;

pub fn cache_dir() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("XDG_CACHE_HOME").map(PathBuf::from))
        .unwrap_or_else(|| std::env::temp_dir());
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
    decode_jpeg_bytes(jpeg, max_edge).ok()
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
    if bytes.len() < 12 {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "short cache"));
    }
    let width = u32::from_le_bytes(bytes[0..4].try_into().unwrap());
    let height = u32::from_le_bytes(bytes[4..8].try_into().unwrap());
    let version = u32::from_le_bytes(bytes[8..12].try_into().unwrap());
    if version != CACHE_VERSION {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "version"));
    }
    let rgba = bytes[12..].to_vec();
    if rgba.len() != (width as usize) * (height as usize) * 4 {
        return Err(io::Error::new(io::ErrorKind::InvalidData, "size mismatch"));
    }
    Ok(Raster {
        width,
        height,
        rgba,
    })
}

fn write_cache(path: &Path, raster: &Raster) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let mut file = fs::File::create(path)?;
    file.write_all(&raster.width.to_le_bytes())?;
    file.write_all(&raster.height.to_le_bytes())?;
    file.write_all(&CACHE_VERSION.to_le_bytes())?;
    file.write_all(&raster.rgba)?;
    Ok(())
}
