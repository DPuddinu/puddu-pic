use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use little_exif::exif_tag::ExifTag;
use little_exif::filetype::FileExtension;
use little_exif::ifd::ExifTagGroup;
use little_exif::metadata::Metadata;

use crate::index::PhotoKind;

const RATING_TAG: u16 = 0x4746;

pub fn read_rating(path: &Path) -> io::Result<Option<u8>> {
    if let Some(rating) = read_exif_rating(path)? {
        return Ok(Some(rating));
    }
    Ok(read_xmp_rating(path)?)
}

pub fn write_rating(path: &Path, kind: PhotoKind, rating: Option<u8>) -> io::Result<()> {
    match kind {
        PhotoKind::Jpeg => write_container_rating(path, FileExtension::JPEG, rating),
        PhotoKind::Png => write_container_rating(
            path,
            FileExtension::PNG {
                as_zTXt_chunk: true,
            },
            rating,
        ),
    }
}

fn read_exif_rating(path: &Path) -> io::Result<Option<u8>> {
    let data = fs::read(path)?;
    let file_type = extension_for_path(path)?;
    let Some(metadata) = load_metadata(&data, file_type)? else {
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

fn write_container_rating(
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

fn load_metadata(data: &Vec<u8>, file_type: FileExtension) -> io::Result<Option<Metadata>> {
    match Metadata::new_from_vec(data, file_type) {
        Ok(metadata) => Ok(Some(metadata)),
        Err(err) => {
            let message = err.to_string();
            if message.contains("No EXIF data found") {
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
        ExifTag::UnknownINT32U(values, hex, _) if *hex == RATING_TAG => {
            values
                .first()
                .copied()
                .and_then(|v| normalize_rating(v as u16))
        }
        ExifTag::UnknownINT8U(values, hex, _) if *hex == RATING_TAG => values
            .first()
            .copied()
            .and_then(|v| normalize_rating(u16::from(v))),
        _ => None,
    }
}

fn normalize_rating(value: u16) -> Option<u8> {
    match value {
        0 => None,
        1..=5 => Some(value as u8),
        6..=99 => Some(((value as u32 * 5 + 49) / 99).clamp(1, 5) as u8),
        _ => None,
    }
}

fn read_xmp_rating(path: &Path) -> io::Result<Option<u8>> {
    let data = fs::read(path)?;
    let text = String::from_utf8_lossy(&data);
    for key in ["xmp:Rating=\"", "xmp:Rating='", ">xmp:Rating<", "xmp:Rating>"] {
        if let Some(rating) = extract_xmp_rating(&text, key) {
            return Ok(Some(rating));
        }
    }
    Ok(None)
}

fn extract_xmp_rating(text: &str, marker: &str) -> Option<u8> {
    let start = text.find(marker)? + marker.len();
    let slice = text.get(start..start.saturating_add(8))?;
    let digits: String = slice
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '-')
        .collect();
    let value: i32 = digits.parse().ok()?;
    if (1..=5).contains(&value) {
        Some(value as u8)
    } else {
        None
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

fn atomic_replace(path: &Path, data: &[u8]) -> io::Result<()> {
    let tmp = temp_path(path);
    fs::write(&tmp, data)?;
    match fs::rename(&tmp, path) {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = fs::remove_file(&tmp);
            Err(err)
        }
    }
}

fn temp_path(path: &Path) -> PathBuf {
    let mut tmp = path.as_os_str().to_os_string();
    tmp.push(".puddu-tmp");
    PathBuf::from(tmp)
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::codecs::jpeg::JpegEncoder;
    use image::{ColorType, ImageEncoder};

    #[test]
    fn jpeg_rating_round_trip() {
        let dir = std::env::temp_dir().join("puddupic-rate-test");
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("sample.jpg");
        let mut jpeg = Vec::new();
        JpegEncoder::new_with_quality(&mut jpeg, 80)
            .write_image(&[0u8; 8 * 8 * 3], 8, 8, ColorType::Rgb8.into())
            .unwrap();
        fs::write(&path, &jpeg).unwrap();

        write_rating(&path, PhotoKind::Jpeg, Some(4)).unwrap();
        assert_eq!(read_rating(&path).unwrap(), Some(4));

        write_rating(&path, PhotoKind::Jpeg, None).unwrap();
        assert_eq!(read_rating(&path).unwrap(), None);
    }
}
