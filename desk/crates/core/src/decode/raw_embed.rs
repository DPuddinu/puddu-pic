use std::fs::File;
use std::io::{self, Cursor, Read};
use std::path::Path;

use exif::{In, Reader as ExifReader, Tag};

use super::color::orientation_from_jpeg;
use super::jpeg_scan::{find_jpeg_soi, jpeg_preview_headers_ok, scan_jpeg_end};
use super::tiff::{collect_tiff_jpegs, tiff_layout, tiff_orientation};
use super::{Raster, decode_jpeg_bytes_with_orientation};

const MAX_RAW_SCAN_BYTES: usize = 16 * 1024 * 1024;

pub(crate) fn read_raw_scan_bytes(path: &Path) -> io::Result<Vec<u8>> {
    let file = File::open(path)?;
    let mut buf = Vec::new();
    file.take(MAX_RAW_SCAN_BYTES as u64).read_to_end(&mut buf)?;
    Ok(buf)
}

pub(super) fn decode_raw_embedded_path(path: &Path, max_edge: u32) -> io::Result<Raster> {
    let buf = read_raw_scan_bytes(path)?;
    decode_raw_embedded_bytes(&buf, max_edge)
}

pub(crate) fn decode_raw_embedded_bytes(buf: &[u8], max_edge: u32) -> io::Result<Raster> {
    let mut raw_orientation = orientation_from_jpeg(buf);
    if raw_orientation <= 1
        && let Some(orientation) = tiff_orientation(buf)
    {
        raw_orientation = orientation;
    }

    let mut fallback = None;
    let structured = structured_raw_jpegs(buf);
    let scanned_structured = !structured.is_empty();
    if let Some(raster) =
        decode_structured_candidates(structured, max_edge, raw_orientation, &mut fallback)
    {
        return Ok(raster);
    }

    let scanned_any =
        scan_embedded_candidates(buf, max_edge, raw_orientation, &mut fallback)
            || scanned_structured;
    if let Some(raster) = fallback {
        return Ok(raster);
    }
    let message = if !scanned_any {
        "no embedded jpeg preview in raw"
    } else {
        "failed to decode embedded raw preview"
    };
    Err(io::Error::new(io::ErrorKind::InvalidData, message))
}

fn decode_structured_candidates(
    mut structured: Vec<&[u8]>,
    max_edge: u32,
    raw_orientation: u16,
    fallback: &mut Option<Raster>,
) -> Option<Raster> {
    if structured.is_empty() {
        return None;
    }
    order_raw_jpeg_candidates(&mut structured, max_edge);
    for slice in &structured {
        if let Some(raster) = decode_raw_jpeg_candidate(slice, max_edge, raw_orientation) {
            if raw_preview_sufficient(&raster, max_edge) {
                return Some(raster);
            }
            *fallback = larger_raw_preview(fallback.take(), raster);
        }
    }
    let raster = fallback.take()?;
    if max_edge <= 512 || raster.width.max(raster.height) > 512 {
        return Some(raster);
    }
    *fallback = Some(raster);
    None
}

fn scan_embedded_candidates(
    buf: &[u8],
    max_edge: u32,
    raw_orientation: u16,
    fallback: &mut Option<Raster>,
) -> bool {
    let mut i = 0usize;
    let mut scanned_any = false;
    while let Some(pos) = find_jpeg_soi(buf, i) {
        if pos + 4 > buf.len() {
            break;
        }
        let Some(end) = embedded_jpeg_end(buf, pos) else {
            i = pos + 2;
            continue;
        };
        let slice = &buf[pos..pos + end];
        if slice.len() >= 1024 {
            scanned_any = true;
            if let Some(raster) = decode_raw_jpeg_candidate(slice, max_edge, raw_orientation) {
                if raw_preview_sufficient(&raster, max_edge) {
                    *fallback = Some(raster);
                    return true;
                }
                *fallback = larger_raw_preview(fallback.take(), raster);
            }
        }
        i = pos + end;
    }
    scanned_any
}

fn embedded_jpeg_end(buf: &[u8], pos: usize) -> Option<usize> {
    if buf[pos + 2] != 0xff
        || !matches!(buf[pos + 3], 0xe0..=0xef | 0xdb | 0xc0 | 0xc2 | 0xc4)
        || !jpeg_preview_headers_ok(&buf[pos..])
    {
        return None;
    }
    scan_jpeg_end(&buf[pos..])
}

fn order_raw_jpeg_candidates(candidates: &mut [&[u8]], max_edge: u32) {
    // For previews pick largest embedded JPEG; for thumbs pick smallest >= 16 KB (or largest).
    if max_edge <= 512 {
        candidates.sort_by_key(|s| s.len());
    } else {
        candidates.sort_by_key(|s| std::cmp::Reverse(s.len()));
    }
}

fn decode_raw_jpeg_candidate(slice: &[u8], max_edge: u32, raw_orientation: u16) -> Option<Raster> {
    let orient = {
        let o = orientation_from_jpeg(slice);
        if o > 1 {
            o
        } else {
            raw_orientation
        }
    };
    let raster = decode_jpeg_bytes_with_orientation(slice, max_edge, orient).ok()?;
    if max_edge > 512 || raster.width.max(raster.height) >= 96 {
        Some(raster)
    } else {
        None
    }
}

fn raw_preview_sufficient(raster: &Raster, max_edge: u32) -> bool {
    let edge = raster.width.max(raster.height);
    if max_edge > 512 {
        edge >= max_edge
    } else {
        edge >= 96
    }
}

fn larger_raw_preview(current: Option<Raster>, next: Raster) -> Option<Raster> {
    match current {
        Some(prev) if prev.width.max(prev.height) >= next.width.max(next.height) => Some(prev),
        _ => Some(next),
    }
}

fn structured_raw_jpegs(buf: &[u8]) -> Vec<&[u8]> {
    let mut found = Vec::new();
    if let Some(jpeg) = raf_embedded_jpeg(buf) {
        found.push(jpeg);
    }
    collect_tiff_jpegs(buf, &mut found);
    if tiff_layout(buf).is_none() {
        if let Some(jpeg) = exif_container_thumbnail(buf) {
            push_unique_jpeg(&mut found, jpeg);
        }
    }
    found
}

pub(super) fn push_unique_jpeg<'a>(found: &mut Vec<&'a [u8]>, jpeg: &'a [u8]) {
    if found.iter().any(|existing| existing.as_ptr() == jpeg.as_ptr()) {
        return;
    }
    found.push(jpeg);
}

fn raf_embedded_jpeg(buf: &[u8]) -> Option<&[u8]> {
    if buf.len() < 92 || !buf.starts_with(b"FUJIFILMCCD-RAW") {
        return None;
    }
    let offset = u32::from_be_bytes(buf[84..88].try_into().ok()?) as usize;
    let len = u32::from_be_bytes(buf[88..92].try_into().ok()?) as usize;
    jpeg_slice_at(buf, offset, len)
}

fn exif_container_thumbnail(buf: &[u8]) -> Option<&[u8]> {
    let mut cursor = Cursor::new(buf);
    let exif = ExifReader::new()
        .continue_on_error(true)
        .read_from_container(&mut cursor)
        .or_else(|err| err.distill_partial_result(|_| {}))
        .ok()?;
    jpeg_from_exif_ifd(&exif, In::THUMBNAIL, buf)
        .or_else(|| jpeg_from_exif_ifd(&exif, In::PRIMARY, buf))
}

fn jpeg_from_exif_ifd<'a>(exif: &exif::Exif, ifd: In, buf: &'a [u8]) -> Option<&'a [u8]> {
    let offset = exif
        .get_field(Tag::JPEGInterchangeFormat, ifd)?
        .value
        .get_uint(0)? as usize;
    let len = exif
        .get_field(Tag::JPEGInterchangeFormatLength, ifd)?
        .value
        .get_uint(0)? as usize;
    jpeg_slice_at(buf, offset, len)
}

pub(super) fn jpeg_slice_at(buf: &[u8], offset: usize, len: usize) -> Option<&[u8]> {
    let start = buf.get(offset..)?;
    if start.len() < 4 || start[0] != 0xff || start[1] != 0xd8 {
        return None;
    }
    if len >= 4 {
        if let Some(slice) = start.get(..len.min(start.len())) {
            if slice.len() >= 32 && slice[0] == 0xff && slice[1] == 0xd8 {
                if slice.len() >= 1024 || len >= 32 {
                    return Some(slice);
                }
            }
        }
    }
    let end = scan_jpeg_end(start)?;
    let slice = start.get(..end)?;
    if slice.len() >= 32 {
        Some(slice)
    } else {
        None
    }
}
