use std::fs::{self, File};
use std::io::{self, BufReader, Read};
use std::path::{Path, PathBuf};

use little_exif::exif_tag::ExifTag;
use little_exif::filetype::FileExtension;
use little_exif::ifd::ExifTagGroup;
use little_exif::metadata::Metadata;

use crate::index::PhotoKind;
use crate::scan::RAW_EXTENSIONS;

const RATING_TAG: u16 = 0x4746;
const MAX_HEADER_APP1_BYTES: usize = 2 * 1024 * 1024;

pub fn read_rating(path: &Path) -> io::Result<Option<u8>> {
    if is_raw_path(path) {
        return read_sidecar_xmp_rating(path);
    }
    match extension_for_path(path)? {
        FileExtension::JPEG => read_jpeg_header_rating(path),
        file_type @ FileExtension::PNG { .. } => {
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
        PhotoKind::Jpeg => write_container_rating(path, FileExtension::JPEG, rating),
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

fn sidecar_xmp_path(path: &Path) -> PathBuf {
    path.with_extension("xmp")
}

fn read_sidecar_xmp_rating(path: &Path) -> io::Result<Option<u8>> {
    let xmp_path = sidecar_xmp_path(path);
    if !xmp_path.exists() {
        return Ok(None);
    }
    let data = fs::read(xmp_path)?;
    Ok(read_xmp_rating_from_bytes(&data))
}

fn write_sidecar_xmp_rating(path: &Path, rating: Option<u8>) -> io::Result<()> {
    let xmp_path = sidecar_xmp_path(path);
    match rating {
        Some(stars) => {
            let stars = stars.clamp(1, 5);
            let xml = format!(
                "<x:xmpmeta xmlns:x=\"adobe:ns:meta/\">\n <rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">\n  <rdf:Description rdf:about=\"\" xmlns:xmp=\"http://ns.adobe.com/xap/1.0/\" xmp:Rating=\"{stars}\"/>\n </rdf:RDF>\n</x:xmpmeta>\n"
            );
            atomic_replace(&xmp_path, xml.as_bytes())
        }
        None => {
            if xmp_path.exists() {
                fs::remove_file(xmp_path)?;
            }
            Ok(())
        }
    }
}

/// Reads only JPEG APP1 segments before SOS (0xFF 0xDA) so inspecting ratings
/// on large JPEGs performs ~16–64 KB of I/O instead of reading the entire file.
fn read_jpeg_header_rating(path: &Path) -> io::Result<Option<u8>> {
    let file = File::open(path)?;
    let mut reader = BufReader::with_capacity(16 * 1024, file);
    let mut soi = [0u8; 2];
    if reader.read_exact(&mut soi).is_err() || soi != [0xff, 0xd8] {
        return Ok(None);
    }

    let mut exif_container = vec![0xff, 0xd8];
    let mut has_exif = false;
    let mut xmp_rating = None;
    let mut total_app1 = 0usize;

    loop {
        let mut byte = [0u8; 1];
        if reader.read_exact(&mut byte).is_err() {
            break;
        }
        if byte[0] != 0xff {
            break;
        }
        let mut marker = [0u8; 1];
        loop {
            if reader.read_exact(&mut marker).is_err() {
                marker[0] = 0xd9;
                break;
            }
            if marker[0] != 0xff {
                break;
            }
        }
        let m = marker[0];
        if m == 0xda || m == 0xd9 {
            // SOS or EOI: image scan starts here, no more metadata headers.
            break;
        }
        if m == 0x00 || m == 0x01 || (0xd0..=0xd8).contains(&m) {
            continue;
        }

        let mut len_bytes = [0u8; 2];
        if reader.read_exact(&mut len_bytes).is_err() {
            break;
        }
        let seg_len = u16::from_be_bytes(len_bytes) as usize;
        if seg_len < 2 {
            break;
        }
        let payload_len = seg_len - 2;
        if m == 0xe1 && total_app1 + payload_len <= MAX_HEADER_APP1_BYTES {
            total_app1 += payload_len;
            let mut payload = vec![0u8; payload_len];
            if reader.read_exact(&mut payload).is_err() {
                break;
            }
            if payload.starts_with(b"Exif\0\0") && !has_exif {
                has_exif = true;
                exif_container.extend_from_slice(&[0xff, 0xe1]);
                exif_container.extend_from_slice(&len_bytes);
                exif_container.extend_from_slice(&payload);
            } else if xmp_rating.is_none()
                && payload.starts_with(b"http://ns.adobe.com/xap/1.0/\0")
            {
                xmp_rating = read_xmp_rating_from_bytes(&payload);
            }
        } else if reader.seek_relative(payload_len as i64).is_err() {
            break;
        }
    }

    if has_exif {
        exif_container.extend_from_slice(&[0xff, 0xd9]);
        if let Some(rating) = read_exif_rating_from_bytes(&exif_container, FileExtension::JPEG)? {
            return Ok(Some(rating));
        }
    }
    Ok(xmp_rating)
}

fn read_exif_rating_from_bytes(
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

fn read_xmp_rating_from_bytes(data: &[u8]) -> Option<u8> {
    let text = String::from_utf8_lossy(data);
    for key in ["xmp:Rating=\"", "xmp:Rating='", ">xmp:Rating<", "xmp:Rating>"] {
        if let Some(rating) = extract_xmp_rating(&text, key) {
            return Some(rating);
        }
    }
    None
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

    #[test]
    fn jpeg_xmp_rating_in_app1_header() {
        let dir = std::env::temp_dir().join("puddupic-rate-xmp-test");
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("xmp.jpg");
        let xmp = b"http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:RDF><rdf:Description xmp:Rating=\"5\"/></rdf:RDF></x:xmpmeta>";
        let seg_len = (xmp.len() + 2) as u16;
        let mut bytes = vec![0xff, 0xd8, 0xff, 0xe1];
        bytes.extend_from_slice(&seg_len.to_be_bytes());
        bytes.extend_from_slice(xmp);
        bytes.extend_from_slice(&[0xff, 0xda, 0x00, 0x08, 0x00, 0xff, 0xd9]);
        fs::write(&path, &bytes).unwrap();

        assert_eq!(read_rating(&path).unwrap(), Some(5));
    }

    #[test]
    fn raw_xmp_sidecar_rating_round_trip() {
        let dir = std::env::temp_dir().join("puddupic-rate-raw-test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let raw_path = dir.join("DSC0001.CR3");
        fs::write(&raw_path, b"raw").unwrap();

        write_rating(&raw_path, PhotoKind::Raw, Some(3)).unwrap();
        assert_eq!(read_rating(&raw_path).unwrap(), Some(3));
        assert!(dir.join("DSC0001.xmp").exists());

        write_rating(&raw_path, PhotoKind::Raw, None).unwrap();
        assert_eq!(read_rating(&raw_path).unwrap(), None);
        let _ = fs::remove_dir_all(&dir);
    }
}
