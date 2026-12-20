use std::fs::{self, File, OpenOptions};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use little_exif::exif_tag::ExifTag;
use little_exif::filetype::FileExtension;
use little_exif::ifd::ExifTagGroup;
use little_exif::metadata::Metadata;

use crate::index::PhotoKind;
use crate::scan::RAW_EXTENSIONS;

const RATING_TAG: u16 = 0x4746;
const MAX_HEADER_APP1_BYTES: usize = 2 * 1024 * 1024;
const MAX_JPEG_HEADER_BYTES: usize = 4 * 1024 * 1024;
const PNG_IEND_CRC: [u8; 4] = [0xae, 0x42, 0x60, 0x82];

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

fn read_png_metadata_prefix(path: &Path) -> io::Result<(Vec<u8>, bool)> {
    let file = File::open(path)?;
    let mut reader = BufReader::new(file);
    let mut signature = [0u8; 8];
    reader.read_exact(&mut signature)?;
    if signature != [137, 80, 78, 71, 13, 10, 26, 10] {
        return Ok((fs::read(path)?, true));
    }
    let mut out = signature.to_vec();
    let mut saw_iend = false;
    loop {
        let mut len_buf = [0u8; 4];
        if reader.read_exact(&mut len_buf).is_err() {
            break;
        }
        let len = u32::from_be_bytes(len_buf) as usize;
        let mut chunk_type = [0u8; 4];
        if reader.read_exact(&mut chunk_type).is_err() {
            break;
        }
        if &chunk_type == b"IDAT" {
            if reader.seek(SeekFrom::Current(len as i64 + 4)).is_err() {
                break;
            }
            continue;
        }
        if len > 2 * 1024 * 1024 || out.len() > 2 * 1024 * 1024 {
            return Ok((fs::read(path)?, true));
        }
        let mut payload = vec![0u8; len + 4];
        if reader.read_exact(&mut payload).is_err() {
            break;
        }
        out.extend_from_slice(&len_buf);
        out.extend_from_slice(&chunk_type);
        out.extend_from_slice(&payload);
        if &chunk_type == b"IEND" {
            saw_iend = true;
            break;
        }
    }
    if !saw_iend {
        out.extend_from_slice(&0u32.to_be_bytes());
        out.extend_from_slice(b"IEND");
        out.extend_from_slice(&PNG_IEND_CRC);
    }
    Ok((out, saw_iend))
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
    let header = read_jpeg_header_bytes(path)?;
    if header.len() < 2 || header[0] != 0xff || header[1] != 0xd8 {
        return Ok(None);
    }

    let mut i = 2usize;
    let mut exif_payload: Option<&[u8]> = None;
    let mut xmp_rating = None;
    let mut total_app1 = 0usize;
    while i + 1 < header.len() {
        if header[i] != 0xff {
            break;
        }
        while i < header.len() && header[i] == 0xff {
            i += 1;
        }
        if i >= header.len() {
            break;
        }
        let marker = header[i];
        i += 1;
        if marker == 0xda || marker == 0xd9 {
            break;
        }
        if marker == 0x00 || marker == 0x01 || (0xd0..=0xd8).contains(&marker) {
            continue;
        }
        if i + 2 > header.len() {
            break;
        }
        let seg_len = u16::from_be_bytes([header[i], header[i + 1]]) as usize;
        if seg_len < 2 || i + seg_len > header.len() {
            break;
        }
        let payload = &header[i + 2..i + seg_len];
        if marker == 0xe1 && total_app1 + payload.len() <= MAX_HEADER_APP1_BYTES {
            total_app1 += payload.len();
            if payload.starts_with(b"Exif\0\0") && exif_payload.is_none() {
                exif_payload = Some(payload);
            } else if xmp_rating.is_none() && payload.starts_with(b"http://ns.adobe.com/xap/1.0/\0")
            {
                xmp_rating = read_xmp_rating_from_bytes(payload);
            }
        }
        i += seg_len;
    }

    if let Some(payload) = exif_payload {
        match jpeg_exif_rating(payload) {
            Some(rating) => return Ok(rating),
            None => {
                let mut exif_container = vec![0xff, 0xd8, 0xff, 0xe1];
                let seg_len = (payload.len() + 2) as u16;
                exif_container.extend_from_slice(&seg_len.to_be_bytes());
                exif_container.extend_from_slice(payload);
                exif_container.extend_from_slice(&[0xff, 0xd9]);
                if let Some(rating) =
                    read_exif_rating_from_bytes(&exif_container, FileExtension::JPEG)?
                {
                    return Ok(Some(rating));
                }
            }
        }
    }
    Ok(xmp_rating)
}

fn read_jpeg_header_bytes(path: &Path) -> io::Result<Vec<u8>> {
    let mut file = File::open(path)?;
    let mut buf = Vec::with_capacity(128 * 1024);
    let mut chunk = [0u8; 64 * 1024];
    loop {
        let n = file.read(&mut chunk)?;
        if n == 0 {
            break;
        }
        buf.extend_from_slice(&chunk[..n]);
        if let Some(end) = jpeg_header_end(&buf) {
            buf.truncate(end);
            break;
        }
        if buf.len() >= MAX_JPEG_HEADER_BYTES {
            buf.truncate(MAX_JPEG_HEADER_BYTES);
            break;
        }
    }
    Ok(buf)
}

fn jpeg_header_end(bytes: &[u8]) -> Option<usize> {
    if bytes.len() < 2 || bytes[0] != 0xff || bytes[1] != 0xd8 {
        return Some(bytes.len().min(2));
    }
    let mut i = 2usize;
    while i + 1 < bytes.len() {
        if bytes[i] != 0xff {
            return Some(i);
        }
        while i < bytes.len() && bytes[i] == 0xff {
            i += 1;
        }
        if i >= bytes.len() {
            return None;
        }
        let marker = bytes[i];
        i += 1;
        if marker == 0xda || marker == 0xd9 {
            return Some(i - 2);
        }
        if marker == 0x00 || marker == 0x01 || (0xd0..=0xd8).contains(&marker) {
            continue;
        }
        if i + 2 > bytes.len() {
            return None;
        }
        let seg_len = u16::from_be_bytes([bytes[i], bytes[i + 1]]) as usize;
        if seg_len < 2 {
            return Some(i);
        }
        if i + seg_len > bytes.len() {
            return None;
        }
        i += seg_len;
    }
    None
}

fn jpeg_exif_rating(payload: &[u8]) -> Option<Option<u8>> {
    if payload.len() < 14 || !payload.starts_with(b"Exif\0\0") {
        return None;
    }
    let tiff = &payload[6..];
    let le = match tiff.get(0..2)? {
        b"II" => true,
        b"MM" => false,
        _ => return None,
    };
    if read_u16(tiff, 2, le)? != 42 {
        return None;
    }
    let mut ifd = read_u32(tiff, 4, le)? as usize;
    let mut extra_ifd = 0usize;
    for _ in 0..4 {
        if ifd == 0 {
            ifd = extra_ifd;
            extra_ifd = 0;
            if ifd == 0 {
                return Some(None);
            }
        }
        let count = read_u16(tiff, ifd, le)? as usize;
        if count > 256 {
            return None;
        }
        let entries = ifd.checked_add(2)?;
        for n in 0..count {
            let entry = entries.checked_add(n.checked_mul(12)?)?;
            let tag = read_u16(tiff, entry, le)?;
            if tag == 0x8769 {
                extra_ifd = read_u32(tiff, entry + 8, le)? as usize;
            }
            if tag == RATING_TAG {
                let typ = read_u16(tiff, entry + 2, le)?;
                let values = read_u32(tiff, entry + 4, le)?;
                if values == 0 {
                    return Some(None);
                }
                let raw = match typ {
                    1 | 7 => *tiff.get(entry + 8)? as u16,
                    3 => read_u16(tiff, entry + 8, le)?,
                    4 => read_u32(tiff, entry + 8, le)? as u16,
                    _ => return None,
                };
                return Some(normalize_rating(raw));
            }
        }
        let next = entries.checked_add(count.checked_mul(12)?)?;
        ifd = read_u32(tiff, next, le)? as usize;
    }
    Some(None)
}

fn read_u16(data: &[u8], offset: usize, le: bool) -> Option<u16> {
    let bytes = data.get(offset..offset + 2)?;
    Some(if le {
        u16::from_le_bytes([bytes[0], bytes[1]])
    } else {
        u16::from_be_bytes([bytes[0], bytes[1]])
    })
}

fn read_u32(data: &[u8], offset: usize, le: bool) -> Option<u32> {
    let bytes = data.get(offset..offset + 4)?;
    Some(if le {
        u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])
    } else {
        u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])
    })
}

fn read_exif_rating_from_bytes(data: &Vec<u8>, file_type: FileExtension) -> io::Result<Option<u8>> {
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

fn write_jpeg_rating(path: &Path, rating: Option<u8>) -> io::Result<()> {
    let Some(layout) = parse_jpeg_header_layout(path)? else {
        return write_container_rating(path, FileExtension::JPEG, rating);
    };

    let mut metadata = match layout.exif_segment.as_ref() {
        Some(segment) => {
            let mut container = vec![0xff, 0xd8];
            container.extend_from_slice(segment);
            container.extend_from_slice(&[0xff, 0xd9]);
            match load_metadata(&container, FileExtension::JPEG)? {
                Some(metadata) => metadata,
                None => Metadata::new(),
            }
        }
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

    let new_app1 = match metadata.as_u8_vec(FileExtension::JPEG) {
        Ok(bytes) if bytes.len() >= 4 && bytes[0] == 0xff && bytes[1] == 0xe1 => bytes,
        _ => return write_container_rating(path, FileExtension::JPEG, rating),
    };
    if new_app1.len() > u16::MAX as usize + 2 {
        return write_container_rating(path, FileExtension::JPEG, rating);
    }

    if let (Some(start), Some(segment)) = (layout.exif_start, layout.exif_segment.as_ref()) {
        if segment.len() == new_app1.len() {
            if patch_jpeg_app1_in_place(path, start as u64, &new_app1).is_ok() {
                return Ok(());
            }
        }
    }

    splice_jpeg_app1(path, &layout, &new_app1)
}

struct JpegHeaderLayout {
    header: Vec<u8>,
    sos_offset: u64,
    exif_start: Option<usize>,
    exif_segment: Option<Vec<u8>>,
}

fn parse_jpeg_header_layout(path: &Path) -> io::Result<Option<JpegHeaderLayout>> {
    let file = File::open(path)?;
    let mut reader = BufReader::with_capacity(16 * 1024, file);
    let mut header = Vec::new();
    let mut soi = [0u8; 2];
    if reader.read_exact(&mut soi).is_err() || soi != [0xff, 0xd8] {
        return Ok(None);
    }
    header.extend_from_slice(&soi);

    let mut exif_start = None;
    let mut exif_segment = None;

    loop {
        if header.len() > MAX_JPEG_HEADER_BYTES {
            return Ok(None);
        }
        let mut byte = [0u8; 1];
        if reader.read_exact(&mut byte).is_err() {
            return Ok(None);
        }
        if byte[0] != 0xff {
            return Ok(None);
        }
        header.push(0xff);
        let mut marker = [0u8; 1];
        loop {
            if reader.read_exact(&mut marker).is_err() {
                return Ok(None);
            }
            header.push(marker[0]);
            if marker[0] != 0xff {
                break;
            }
        }
        let m = marker[0];
        if m == 0xda {
            let sos_offset = header.len() as u64 - 2;
            header.truncate(header.len() - 2);
            return Ok(Some(JpegHeaderLayout {
                header,
                sos_offset,
                exif_start,
                exif_segment,
            }));
        }
        if m == 0xd9 {
            let sos_offset = header.len() as u64 - 2;
            header.truncate(header.len() - 2);
            return Ok(Some(JpegHeaderLayout {
                header,
                sos_offset,
                exif_start,
                exif_segment,
            }));
        }
        if m == 0x00 || m == 0x01 || (0xd0..=0xd8).contains(&m) {
            continue;
        }

        let mut len_bytes = [0u8; 2];
        if reader.read_exact(&mut len_bytes).is_err() {
            return Ok(None);
        }
        let seg_len = u16::from_be_bytes(len_bytes) as usize;
        if seg_len < 2 {
            return Ok(None);
        }
        let payload_len = seg_len - 2;
        let mut payload = vec![0u8; payload_len];
        if reader.read_exact(&mut payload).is_err() {
            return Ok(None);
        }
        let segment_start = header.len() - 2;
        header.extend_from_slice(&len_bytes);
        header.extend_from_slice(&payload);
        if m == 0xe1 && payload.starts_with(b"Exif\0\0") && exif_segment.is_none() {
            exif_start = Some(segment_start);
            let mut segment = Vec::with_capacity(4 + payload_len);
            segment.extend_from_slice(&[0xff, 0xe1]);
            segment.extend_from_slice(&len_bytes);
            segment.extend_from_slice(&payload);
            exif_segment = Some(segment);
        }
    }
}

fn patch_jpeg_app1_in_place(path: &Path, offset: u64, app1: &[u8]) -> io::Result<()> {
    let mut file = OpenOptions::new().write(true).open(path)?;
    file.seek(SeekFrom::Start(offset))?;
    file.write_all(app1)?;
    file.flush()?;
    Ok(())
}

fn splice_jpeg_app1(path: &Path, layout: &JpegHeaderLayout, new_app1: &[u8]) -> io::Result<()> {
    let mut header = Vec::with_capacity(layout.header.len() + new_app1.len());
    if let (Some(start), Some(segment)) = (layout.exif_start, layout.exif_segment.as_ref()) {
        let end = start + segment.len();
        if end > layout.header.len() {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "jpeg exif segment range",
            ));
        }
        header.extend_from_slice(&layout.header[..start]);
        header.extend_from_slice(new_app1);
        header.extend_from_slice(&layout.header[end..]);
    } else {
        header.extend_from_slice(&layout.header[..2.min(layout.header.len())]);
        header.extend_from_slice(new_app1);
        if layout.header.len() > 2 {
            header.extend_from_slice(&layout.header[2..]);
        }
    }

    let tmp = temp_path(path);
    {
        let mut out = File::create(&tmp)?;
        out.write_all(&header)?;
        let mut src = File::open(path)?;
        src.seek(SeekFrom::Start(layout.sos_offset))?;
        io::copy(&mut src, &mut out)?;
        out.flush()?;
    }
    match replace_path(&tmp, path) {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = fs::remove_file(&tmp);
            Err(err)
        }
    }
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
    for key in [
        "xmp:Rating=\"",
        "xmp:Rating='",
        ">xmp:Rating<",
        "xmp:Rating>",
    ] {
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
    match replace_path(&tmp, path) {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = fs::remove_file(&tmp);
            Err(err)
        }
    }
}

fn replace_path(from: &Path, to: &Path) -> io::Result<()> {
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

    fn jpeg_sos_offset(bytes: &[u8]) -> usize {
        let mut i = 2usize;
        while i + 1 < bytes.len() {
            if bytes[i] != 0xff {
                break;
            }
            while i < bytes.len() && bytes[i] == 0xff {
                i += 1;
            }
            if i >= bytes.len() {
                break;
            }
            let marker = bytes[i];
            i += 1;
            if marker == 0xda {
                return i - 2;
            }
            if marker == 0xd9 || marker == 0x00 || marker == 0x01 || (0xd0..=0xd8).contains(&marker)
            {
                continue;
            }
            if i + 1 >= bytes.len() {
                break;
            }
            let seg_len = u16::from_be_bytes([bytes[i], bytes[i + 1]]) as usize;
            i += seg_len;
        }
        panic!("jpeg sos");
    }

    #[test]
    fn jpeg_rating_write_preserves_entropy() {
        let dir = std::env::temp_dir().join("puddupic-rate-entropy-test");
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("entropy.jpg");
        let mut jpeg = Vec::new();
        JpegEncoder::new_with_quality(&mut jpeg, 80)
            .write_image(&[0u8; 8 * 8 * 3], 8, 8, ColorType::Rgb8.into())
            .unwrap();
        fs::write(&path, &jpeg).unwrap();
        let original_sos = jpeg_sos_offset(&jpeg);

        write_rating(&path, PhotoKind::Jpeg, Some(4)).unwrap();
        let rated = fs::read(&path).unwrap();
        let rated_sos = jpeg_sos_offset(&rated);
        assert_eq!(&jpeg[original_sos..], &rated[rated_sos..]);
        assert_eq!(read_rating(&path).unwrap(), Some(4));

        write_rating(&path, PhotoKind::Jpeg, Some(5)).unwrap();
        let rerated = fs::read(&path).unwrap();
        assert_eq!(rated.len(), rerated.len());
        let rerated_sos = jpeg_sos_offset(&rerated);
        assert_eq!(&rated[rated_sos..], &rerated[rerated_sos..]);
        assert_eq!(read_rating(&path).unwrap(), Some(5));
    }

    #[test]
    fn png_rating_round_trip() {
        use image::codecs::png::PngEncoder;

        let dir = std::env::temp_dir().join("puddupic-rate-png-test");
        let _ = fs::create_dir_all(&dir);
        let path = dir.join("sample.png");
        let mut png = Vec::new();
        PngEncoder::new(&mut png)
            .write_image(&[0u8; 8 * 8 * 3], 8, 8, ColorType::Rgb8.into())
            .unwrap();
        fs::write(&path, &png).unwrap();

        write_rating(&path, PhotoKind::Png, Some(2)).unwrap();
        assert_eq!(read_rating(&path).unwrap(), Some(2));

        write_rating(&path, PhotoKind::Png, None).unwrap();
        assert_eq!(read_rating(&path).unwrap(), None);
    }
}
