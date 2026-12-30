mod jpeg_read;
mod jpeg_write;
#[cfg(test)]
mod tests;
mod xmp_png;

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use little_exif::exif_tag::ExifTag;
use little_exif::filetype::FileExtension;
use little_exif::ifd::ExifTagGroup;
use little_exif::metadata::Metadata;

use crate::index::PhotoKind;
use crate::scan::RAW_EXTENSIONS;
use jpeg_read::read_jpeg_header_rating;
use jpeg_write::write_jpeg_rating;
use xmp_png::{
    read_png_metadata_prefix, read_sidecar_xmp_rating, read_xmp_rating_from_bytes,
    write_sidecar_xmp_rating,
};

pub(super) const RATING_TAG: u16 = 0x4746;
pub(super) const MAX_JPEG_HEADER_BYTES: usize = 4 * 1024 * 1024;

pub fn read_rating(path: &Path) -> io::Result<Option<u8>> {
    if is_raw_path(path) {
        return read_sidecar_xmp_rating(path);
    }
    match extension_for_path(path)? {
        FileExtension::JPEG => read_jpeg_header_rating(path),
        file_type @ FileExtension::PNG { .. } => {
            let (data, complete) = read_png_metadata_prefix(path)?;
            if let Some(rating) = read_exif_rating_from_bytes(&data, file_type)? {
                return Ok(Some(rating));
            }
            if let Some(rating) = read_xmp_rating_from_bytes(&data) {
                return Ok(Some(rating));
            }
            if complete {
                return Ok(None);
            }
            let data = fs::read(path)?;
            if let Some(rating) = read_exif_rating_from_bytes(&data, file_type)? {
                return Ok(Some(rating));
            }
            Ok(read_xmp_rating_from_bytes(&data))
        }
        _ => Ok(None),
    }
}

pub fn write_rating(path: &Path, kind: PhotoKind, rating: Option<u8>) -> io::Result<()> {
    match kind {
        PhotoKind::Jpeg => write_jpeg_rating(path, rating),
        PhotoKind::Png => write_container_rating(
            path,
            FileExtension::PNG {
                as_zTXt_chunk: true,
            },
            rating,
        ),
        PhotoKind::Raw => write_sidecar_xmp_rating(path, rating),
    }
}

fn is_raw_path(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .is_some_and(|e| RAW_EXTENSIONS.contains(&e.as_str()))
}

pub(super) fn read_exif_rating_from_bytes(
    data: &Vec<u8>,
    file_type: FileExtension,
) -> io::Result<Option<u8>> {
    let Some(metadata) = load_metadata(data, file_type)? else {
        return Ok(None);
    };
    for tag in metadata.get_tag_by_hex(RATING_TAG, Some(ExifTagGroup::GENERIC)) {
        if let Some(value) = rating_from_tag(tag) {
            return Ok(Some(value));
        }
    }
    for tag in metadata.get_tag_by_hex(RATING_TAG, None) {
        if let Some(value) = rating_from_tag(tag) {
            return Ok(Some(value));
        }
    }
    Ok(None)
}

pub(super) fn write_container_rating(
    path: &Path,
    file_type: FileExtension,
    rating: Option<u8>,
) -> io::Result<()> {
    let mut data = fs::read(path)?;
    let mut metadata = match load_metadata(&data, file_type)? {
        Some(metadata) => metadata,
        None => Metadata::new(),
    };

    let removed = metadata.remove_tag_by_hex_group(RATING_TAG, ExifTagGroup::GENERIC);
    match rating {
        Some(stars) => {
            let stars = stars.clamp(1, 5);
            metadata.set_tag(ExifTag::UnknownINT16U(
                vec![u16::from(stars)],
                RATING_TAG,
                ExifTagGroup::GENERIC,
            ));
        }
        None if removed == 0 => return Ok(()),
        None => {}
    }

    metadata
        .write_to_vec(&mut data, file_type)
        .map_err(|err| io::Error::new(io::ErrorKind::Other, err))?;
    atomic_replace(path, &data)
}

pub(super) fn load_metadata(
    data: &Vec<u8>,
    file_type: FileExtension,
) -> io::Result<Option<Metadata>> {
    match Metadata::new_from_vec(data, file_type) {
        Ok(metadata) => Ok(Some(metadata)),
        Err(err) => {
            let message = err.to_string();
            if message.contains("No EXIF data found") || message.contains("No metadata found") {
                Ok(None)
            } else {
                Err(io::Error::new(io::ErrorKind::InvalidData, err))
            }
        }
    }
}

fn rating_from_tag(tag: &ExifTag) -> Option<u8> {
    match tag {
        ExifTag::UnknownINT16U(values, hex, _) if *hex == RATING_TAG => {
            values.first().copied().and_then(normalize_rating)
        }
        ExifTag::UnknownINT32U(values, hex, _) if *hex == RATING_TAG => values
            .first()
            .copied()
            .and_then(|v| normalize_rating(v as u16)),
        ExifTag::UnknownINT8U(values, hex, _) if *hex == RATING_TAG => values
            .first()
            .copied()
            .and_then(|v| normalize_rating(u16::from(v))),
        _ => None,
    }
}

pub(super) fn normalize_rating(value: u16) -> Option<u8> {
    match value {
        0 => None,
        1..=5 => Some(value as u8),
        6..=99 => Some(((value as u32 * 5 + 49) / 99).clamp(1, 5) as u8),
        _ => None,
    }
}

fn extension_for_path(path: &Path) -> io::Result<FileExtension> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "jpg" | "jpeg" => Ok(FileExtension::JPEG),
        "png" => Ok(FileExtension::PNG {
            as_zTXt_chunk: true,
        }),
        _ => Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "unsupported image type for rating",
        )),
    }
}

pub(super) fn atomic_replace(path: &Path, data: &[u8]) -> io::Result<()> {
    let tmp = temp_path(path);
    fs::write(&tmp, data)?;
    match replace_path(&tmp, path) {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = fs::remove_file(&tmp);
            Err(err)
        }
    }
}

pub(super) fn replace_path(from: &Path, to: &Path) -> io::Result<()> {
    match fs::rename(from, to) {
        Ok(()) => Ok(()),
        Err(first) => {
            if to.exists() {
                fs::remove_file(to)?;
                fs::rename(from, to)
            } else {
                Err(first)
            }
        }
    }
}

pub(super) fn temp_path(path: &Path) -> PathBuf {
    let mut tmp = path.as_os_str().to_os_string();
    tmp.push(".puddu-tmp");
    PathBuf::from(tmp)
}
