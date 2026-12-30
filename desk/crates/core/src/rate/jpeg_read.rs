use std::fs::File;
use std::io::{self, Read};
use std::path::Path;

use little_exif::filetype::FileExtension;

use super::xmp_png::read_xmp_rating_from_bytes;
use super::{
    MAX_JPEG_HEADER_BYTES, RATING_TAG, normalize_rating, read_exif_rating_from_bytes,
};

const MAX_HEADER_APP1_BYTES: usize = 2 * 1024 * 1024;

/// Reads only JPEG APP1 segments before SOS (0xFF 0xDA) so inspecting ratings
/// on large JPEGs performs ~16–64 KB of I/O instead of reading the entire file.
pub(super) fn read_jpeg_header_rating(path: &Path) -> io::Result<Option<u8>> {
    let header = read_jpeg_header_bytes(path)?;
    let (exif_payload, xmp_rating) = extract_header_app1(&header);
    if let Some(payload) = exif_payload {
        match jpeg_exif_rating(payload) {
            Some(rating) => return Ok(rating),
            None => {
                if let Some(rating) = read_exif_fallback_rating(payload)? {
                    return Ok(Some(rating));
                }
            }
        }
    }
    Ok(xmp_rating)
}

fn extract_header_app1(header: &[u8]) -> (Option<&[u8]>, Option<u8>) {
    if header.len() < 2 || header[0] != 0xff || header[1] != 0xd8 {
        return (None, None);
    }
    let mut i = 2usize;
    let mut exif_payload: Option<&[u8]> = None;
    let mut xmp_rating = None;
    let mut total_app1 = 0usize;
    while let Some((marker, payload)) = next_header_segment(header, &mut i) {
        if marker == 0xe1 && total_app1 + payload.len() <= MAX_HEADER_APP1_BYTES {
            total_app1 += payload.len();
            if payload.starts_with(b"Exif\0\0") && exif_payload.is_none() {
                exif_payload = Some(payload);
            } else if xmp_rating.is_none() && payload.starts_with(b"http://ns.adobe.com/xap/1.0/\0")
            {
                xmp_rating = read_xmp_rating_from_bytes(payload);
            }
        }
    }
    (exif_payload, xmp_rating)
}

fn next_header_segment<'a>(header: &'a [u8], i: &mut usize) -> Option<(u8, &'a [u8])> {
    while *i + 1 < header.len() {
        if header[*i] != 0xff {
            return None;
        }
        while *i < header.len() && header[*i] == 0xff {
            *i += 1;
        }
        if *i >= header.len() {
            return None;
        }
        let marker = header[*i];
        *i += 1;
        if marker == 0xda || marker == 0xd9 {
            return None;
        }
        if marker == 0x00 || marker == 0x01 || (0xd0..=0xd8).contains(&marker) {
            continue;
        }
        if *i + 2 > header.len() {
            return None;
        }
        let seg_len = u16::from_be_bytes([header[*i], header[*i + 1]]) as usize;
        if seg_len < 2 || *i + seg_len > header.len() {
            return None;
        }
        let payload = &header[*i + 2..*i + seg_len];
        *i += seg_len;
        return Some((marker, payload));
    }
    None
}

fn read_exif_fallback_rating(payload: &[u8]) -> io::Result<Option<u8>> {
    let mut exif_container = vec![0xff, 0xd8, 0xff, 0xe1];
    let seg_len = (payload.len() + 2) as u16;
    exif_container.extend_from_slice(&seg_len.to_be_bytes());
    exif_container.extend_from_slice(payload);
    exif_container.extend_from_slice(&[0xff, 0xd9]);
    read_exif_rating_from_bytes(&exif_container, FileExtension::JPEG)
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

enum IfdScan {
    Found(Option<u8>),
    Next { next_ifd: usize, extra_ifd: usize },
}

fn scan_exif_ifd(tiff: &[u8], ifd: usize, le: bool) -> Option<IfdScan> {
    let count = read_u16(tiff, ifd, le)? as usize;
    if count > 256 {
        return None;
    }
    let entries = ifd.checked_add(2)?;
    let mut extra_ifd = 0usize;
    for n in 0..count {
        let entry = entries.checked_add(n.checked_mul(12)?)?;
        let tag = read_u16(tiff, entry, le)?;
        if tag == 0x8769 {
            extra_ifd = read_u32(tiff, entry + 8, le)? as usize;
        }
        if tag == RATING_TAG {
            return Some(IfdScan::Found(read_rating_entry(tiff, entry, le)?));
        }
    }
    let next = entries.checked_add(count.checked_mul(12)?)?;
    Some(IfdScan::Next {
        next_ifd: read_u32(tiff, next, le)? as usize,
        extra_ifd,
    })
}

fn read_rating_entry(tiff: &[u8], entry: usize, le: bool) -> Option<Option<u8>> {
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
    Some(normalize_rating(raw))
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
            ifd = std::mem::take(&mut extra_ifd);
            if ifd == 0 {
                return Some(None);
            }
        }
        match scan_exif_ifd(tiff, ifd, le)? {
            IfdScan::Found(rating) => return Some(rating),
            IfdScan::Next {
                next_ifd,
                extra_ifd: found_extra,
            } => {
                if found_extra != 0 {
                    extra_ifd = found_extra;
                }
                ifd = next_ifd;
            }
        }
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
