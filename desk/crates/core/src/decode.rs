use std::fs::{self, File};
use std::io::{self, Cursor, Read};
use std::path::Path;

use exif::{In, Reader as ExifReader, Tag};
use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView};
use jpeg_decoder::{Decoder as JpegFallbackDecoder, PixelFormat};
use moxcms::{ColorProfile, Layout, RenderingIntent, TransformOptions};
use zune_core::bytestream::ZCursor;
use zune_core::colorspace::ColorSpace;
use zune_core::options::DecoderOptions;
use zune_jpeg::JpegDecoder;
use rayon::prelude::*;

use crate::scan::RAW_EXTENSIONS;

const MAX_RAW_SCAN_BYTES: usize = 16 * 1024 * 1024;

#[derive(Debug, Clone)]
pub struct Raster {
    pub width: u32,
    pub height: u32,
    pub bgra: Vec<u8>,
}

impl Raster {
    pub fn byte_len(&self) -> usize {
        self.bgra.len()
    }
}

pub(crate) fn decode_rgb_fit(path: &Path, max_edge: u32) -> io::Result<(u32, u32, Vec<u8>)> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "jpg" | "jpeg" => {
            let data = fs::read(path)?;
            let (w, h, rgb, icc, orientation) = if max_edge > 0 {
                decode_jpeg_rgb_fallback_with_meta(&data, max_edge)
                    .or_else(|_| decode_jpeg_rgb_zune(&data))?
            } else {
                decode_jpeg_rgb_zune(&data).or_else(|_| {
                    decode_jpeg_rgb_fallback(&data, max_edge)
                        .map(|(w, h, b)| (w, h, b, None, orientation_from_jpeg(&data)))
                })?
            };
            let (w, h, mut rgb) = if max_edge > 0 {
                fit_rgb(w, h, rgb, max_edge)
            } else {
                (w, h, rgb)
            };
            if let Some(icc_bytes) = icc.as_deref() {
                apply_icc_to_srgb(&mut rgb, Layout::Rgb, icc_bytes);
            }
            Ok(apply_orientation_rgb(w, h, rgb, orientation))
        }
        "png" => decode_png_rgb(path, max_edge),
        _ => Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "unsupported image type for compress",
        )),
    }
}

fn decode_jpeg_rgb_zune(data: &[u8]) -> io::Result<(u32, u32, Vec<u8>, Option<Vec<u8>>, u16)> {
    let options = DecoderOptions::default().jpeg_set_out_colorspace(ColorSpace::RGB);
    let mut decoder = JpegDecoder::new_with_options(ZCursor::new(data), options);
    decoder
        .decode_headers()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err.to_string()))?;
    let icc = decoder.icc_profile();
    let orientation = orientation_from_exif(decoder.exif().map(Vec::as_slice));
    let (w, h) = decoder
        .dimensions()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg dimensions"))?;
    let mut rgb = decoder
        .decode()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err.to_string()))?;
    let width = u32::try_from(w)
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "width overflow"))?;
    let height = u32::try_from(h)
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "height overflow"))?;
    let expected = (width as usize)
        .checked_mul(height as usize)
        .and_then(|p| p.checked_mul(3))
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "image too large"))?;
    if rgb.len() < expected {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "short zune-jpeg rgb output",
        ));
    }
    rgb.truncate(expected);
    Ok((width, height, rgb, icc, orientation))
}

fn decode_jpeg_rgb_fallback(data: &[u8], max_edge: u32) -> io::Result<(u32, u32, Vec<u8>)> {
    decode_jpeg_rgb_fallback_with_meta(data, max_edge).map(|(w, h, rgb, _, _)| (w, h, rgb))
}

fn decode_jpeg_rgb_fallback_with_meta(
    data: &[u8],
    max_edge: u32,
) -> io::Result<(u32, u32, Vec<u8>, Option<Vec<u8>>, u16)> {
    let (raster, icc, orientation) =
        decode_jpeg_scaled_with_meta(data, if max_edge > 0 { max_edge } else { u32::MAX })?;
    let mut rgb = Vec::with_capacity((raster.width as usize) * (raster.height as usize) * 3);
    for px in raster.bgra.chunks_exact(4) {
        rgb.extend_from_slice(&[px[2], px[1], px[0]]);
    }
    Ok((raster.width, raster.height, rgb, icc, orientation))
}

fn fit_rgb(mut w: u32, mut h: u32, mut rgb: Vec<u8>, max_edge: u32) -> (u32, u32, Vec<u8>) {
    let (target_w, target_h) = fit_dimensions(w, h, max_edge);
    if target_w == w && target_h == h {
        return (w, h, rgb);
    }
    while w >= target_w.saturating_mul(2) && h >= target_h.saturating_mul(2) && w > 2 && h > 2 {
        let (nw, nh, nrgb) = halve_box_channels(w, h, &rgb, 3);
        w = nw;
        h = nh;
        rgb = nrgb;
    }
    if w == target_w && h == target_h {
        return (w, h, rgb);
    }
    let out = bilinear_downscale_channels(w, h, &rgb, target_w, target_h, 3);
    (target_w, target_h, out)
}

fn apply_orientation_rgb(w: u32, h: u32, rgb: Vec<u8>, orientation: u16) -> (u32, u32, Vec<u8>) {
    let (nw, nh, out) = apply_orientation_channels(w, h, rgb, orientation, 3);
    (nw, nh, out)
}

pub fn decode_fit(path: &Path, max_edge: u32) -> io::Result<Raster> {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "jpg" | "jpeg" => decode_jpeg_path(path, max_edge),
        "png" => decode_png_path(path, max_edge),
        other if RAW_EXTENSIONS.contains(&other) => decode_raw_embedded_path(path, max_edge),
        _ => Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "unsupported image type",
        )),
    }
}

pub fn decode_jpeg_bytes(data: &[u8], max_edge: u32) -> io::Result<Raster> {
    let orientation = orientation_from_jpeg(data);
    decode_jpeg_bytes_with_orientation(data, max_edge, orientation)
}

pub(crate) fn decode_exif_thumb_jpeg(
    data: &[u8],
    max_edge: u32,
    orientation: u16,
) -> io::Result<Raster> {
    let (raw, icc) = decode_jpeg_zune_bgra(data).or_else(|_| {
        let icc = extract_jpeg_icc(data);
        decode_jpeg_scaled_fallback(data, max_edge).map(|raw| (raw, icc))
    })?;
    let mut fitted = fit_bgra(raw, max_edge);
    if let Some(icc_bytes) = icc.as_deref() {
        apply_icc_bgra_to_srgb(&mut fitted.bgra, icc_bytes);
    }
    Ok(apply_orientation(fitted, orientation))
}

pub fn decode_jpeg_bytes_with_orientation(
    data: &[u8],
    max_edge: u32,
    orientation: u16,
) -> io::Result<Raster> {
    if max_edge <= 512 {
        let icc = extract_jpeg_icc(data);
        let raw = decode_jpeg_scaled_fallback(data, max_edge)
            .or_else(|_| decode_jpeg_zune_bgra(data).map(|(r, _)| r))?;
        let mut fitted = fit_bgra(raw, max_edge);
        if let Some(icc_bytes) = icc.as_deref() {
            apply_icc_bgra_to_srgb(&mut fitted.bgra, icc_bytes);
        }
        return Ok(apply_orientation(fitted, orientation));
    }
    let scaled = max_edge > 0 && max_edge != u32::MAX;
    let (raw, icc, parsed_orientation) = if scaled {
        decode_jpeg_scaled_with_meta(data, max_edge)
            .or_else(|_| decode_jpeg_zune_bgra_with_orientation(data))?
    } else {
        match decode_jpeg_zune_bgra_with_orientation(data) {
            Ok((raw, icc, parsed_orientation)) => (raw, icc, parsed_orientation),
            Err(_) => {
                let raw = decode_jpeg_scaled_fallback(data, max_edge)?;
                let parsed_orientation = orientation_from_jpeg(data);
                (raw, None, parsed_orientation)
            }
        }
    };
    let _ = parsed_orientation;
    let mut fitted = fit_bgra(raw, max_edge);
    if let Some(icc_bytes) = icc.as_deref() {
        apply_icc_bgra_to_srgb(&mut fitted.bgra, icc_bytes);
    }
    Ok(apply_orientation(fitted, orientation))
}

fn decode_jpeg_path(path: &Path, max_edge: u32) -> io::Result<Raster> {
    let data = fs::read(path)?;
    decode_jpeg_bytes(&data, max_edge)
}

pub(crate) fn read_raw_scan_bytes(path: &Path) -> io::Result<Vec<u8>> {
    let file = File::open(path)?;
    let mut buf = Vec::new();
    file.take(MAX_RAW_SCAN_BYTES as u64).read_to_end(&mut buf)?;
    Ok(buf)
}

fn decode_raw_embedded_path(path: &Path, max_edge: u32) -> io::Result<Raster> {
    let buf = read_raw_scan_bytes(path)?;
    decode_raw_embedded_bytes(&buf, max_edge)
}

pub(crate) fn decode_raw_embedded_bytes(buf: &[u8], max_edge: u32) -> io::Result<Raster> {
    let mut raw_orientation = orientation_from_jpeg(buf);
    if raw_orientation <= 1 {
        if let Some(orientation) = tiff_orientation(buf) {
            raw_orientation = orientation;
        }
    }

    let mut structured = structured_raw_jpegs(buf);
    let mut fallback = None;
    if !structured.is_empty() {
        order_raw_jpeg_candidates(&mut structured, max_edge);
        for slice in &structured {
            if let Some(raster) = decode_raw_jpeg_candidate(slice, max_edge, raw_orientation) {
                if raw_preview_sufficient(&raster, max_edge) {
                    return Ok(raster);
                }
                fallback = larger_raw_preview(fallback, raster);
            }
        }
        if let Some(raster) = fallback.take() {
            if max_edge <= 512 || raster.width.max(raster.height) > 512 {
                return Ok(raster);
            }
            fallback = Some(raster);
        }
    }

    let mut i = 0usize;
    let mut scanned_any = !structured.is_empty();
    while let Some(pos) = find_jpeg_soi(buf, i) {
        if pos + 4 > buf.len() {
            break;
        }
        if buf[pos + 2] == 0xff
            && matches!(buf[pos + 3], 0xe0..=0xef | 0xdb | 0xc0 | 0xc2 | 0xc4)
            && jpeg_preview_headers_ok(&buf[pos..])
        {
            if let Some(end) = scan_jpeg_end(&buf[pos..]) {
                let slice = &buf[pos..pos + end];
                if slice.len() >= 1024 {
                    scanned_any = true;
                    if let Some(raster) =
                        decode_raw_jpeg_candidate(slice, max_edge, raw_orientation)
                    {
                        if raw_preview_sufficient(&raster, max_edge) {
                            return Ok(raster);
                        }
                        fallback = larger_raw_preview(fallback, raster);
                    }
                }
                i = pos + end;
                continue;
            }
        }
        i = pos + 2;
    }

    if let Some(raster) = fallback {
        return Ok(raster);
    }
    if !scanned_any {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "no embedded jpeg preview in raw",
        ));
    }
    Err(io::Error::new(
        io::ErrorKind::InvalidData,
        "failed to decode embedded raw preview",
    ))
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

fn push_unique_jpeg<'a>(found: &mut Vec<&'a [u8]>, jpeg: &'a [u8]) {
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

fn jpeg_slice_at(buf: &[u8], offset: usize, len: usize) -> Option<&[u8]> {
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

fn collect_tiff_jpegs<'a>(buf: &'a [u8], found: &mut Vec<&'a [u8]>) {
    let Some((le, mut ifd_offset)) = tiff_layout(buf) else {
        return;
    };
    let mut visited = Vec::new();
    let mut ifd_guard = 0usize;
    while ifd_offset != 0 && ifd_guard < 8 {
        ifd_guard += 1;
        let Some(next) = walk_tiff_ifd(buf, le, ifd_offset, found, &mut visited, 0) else {
            break;
        };
        ifd_offset = next;
    }
}

fn tiff_layout(buf: &[u8]) -> Option<(bool, usize)> {
    if buf.len() < 8 {
        return None;
    }
    let le = match &buf[0..2] {
        b"II" => true,
        b"MM" => false,
        _ => return None,
    };
    let magic = read_tiff_u16(buf, 2, le)?;
    if !matches!(magic, 0x002a | 0x4f52 | 0x5352 | 0x0055) {
        return None;
    }
    let ifd_offset = read_tiff_u32(buf, 4, le)? as usize;
    Some((le, ifd_offset))
}

fn tiff_orientation(buf: &[u8]) -> Option<u16> {
    let (le, ifd_offset) = tiff_layout(buf)?;
    let count = read_tiff_u16(buf, ifd_offset, le)? as usize;
    let mut entry = ifd_offset.checked_add(2)?;
    for _ in 0..count {
        let tag = read_tiff_u16(buf, entry, le)?;
        if tag == 0x0112 {
            let value = tiff_entry_u32(buf, le, entry)?;
            let orientation = value as u16;
            if (1..=8).contains(&orientation) {
                return Some(orientation);
            }
            return None;
        }
        entry = entry.checked_add(12)?;
    }
    None
}

fn walk_tiff_ifd<'a>(
    buf: &'a [u8],
    le: bool,
    ifd_offset: usize,
    found: &mut Vec<&'a [u8]>,
    visited: &mut Vec<usize>,
    depth: usize,
) -> Option<usize> {
    if depth > 4 || visited.contains(&ifd_offset) {
        return Some(0);
    }
    visited.push(ifd_offset);
    let count = read_tiff_u16(buf, ifd_offset, le)? as usize;
    if count > 512 {
        return None;
    }
    let mut entry = ifd_offset.checked_add(2)?;
    let mut compression = 0u32;
    let mut strip_offset = None;
    let mut strip_count = None;
    let mut jpeg_offset = None;
    let mut jpeg_len = None;
    let mut sub_ifds = Vec::new();
    let mut jpg_from_raw = None;
    for _ in 0..count {
        let tag = read_tiff_u16(buf, entry, le)?;
        match tag {
            0x0103 => compression = tiff_entry_u32(buf, le, entry).unwrap_or(0),
            0x0111 => strip_offset = tiff_entry_u32(buf, le, entry).map(|v| v as usize),
            0x0117 => strip_count = tiff_entry_u32(buf, le, entry).map(|v| v as usize),
            0x0201 => jpeg_offset = tiff_entry_u32(buf, le, entry).map(|v| v as usize),
            0x0202 => jpeg_len = tiff_entry_u32(buf, le, entry).map(|v| v as usize),
            0x002e => jpg_from_raw = tiff_entry_blob(buf, le, entry),
            0x014a => sub_ifds = tiff_entry_u32s(buf, le, entry),
            _ => {}
        }
        entry = entry.checked_add(12)?;
    }
    if let (Some(offset), Some(len)) = (jpeg_offset, jpeg_len) {
        if let Some(jpeg) = jpeg_slice_at(buf, offset, len) {
            push_unique_jpeg(found, jpeg);
        }
    }
    if matches!(compression, 6 | 7 | 34892) {
        if let (Some(offset), Some(len)) = (strip_offset, strip_count) {
            if let Some(jpeg) = jpeg_slice_at(buf, offset, len) {
                push_unique_jpeg(found, jpeg);
            }
        }
    }
    if let Some(blob) = jpg_from_raw {
        if blob.len() >= 32 && blob[0] == 0xff && blob[1] == 0xd8 {
            push_unique_jpeg(found, blob);
        }
    }
    for sub in sub_ifds {
        let _ = walk_tiff_ifd(buf, le, sub as usize, found, visited, depth + 1);
    }
    let next_at = ifd_offset.checked_add(2)?.checked_add(count.checked_mul(12)?)?;
    Some(read_tiff_u32(buf, next_at, le)? as usize)
}

fn tiff_entry_blob<'a>(buf: &'a [u8], le: bool, entry: usize) -> Option<&'a [u8]> {
    let typ = read_tiff_u16(buf, entry.checked_add(2)?, le)?;
    let count = read_tiff_u32(buf, entry.checked_add(4)?, le)? as usize;
    let unit = tiff_type_size(typ)?;
    let nbytes = unit.checked_mul(count)?;
    let data_off = if nbytes <= 4 {
        entry.checked_add(8)?
    } else {
        read_tiff_u32(buf, entry.checked_add(8)?, le)? as usize
    };
    buf.get(data_off..data_off.checked_add(nbytes)?)
}

fn tiff_entry_u32(buf: &[u8], le: bool, entry: usize) -> Option<u32> {
    tiff_entry_u32s(buf, le, entry).into_iter().next()
}

fn tiff_entry_u32s(buf: &[u8], le: bool, entry: usize) -> Vec<u32> {
    let Some(typ) = read_tiff_u16(buf, entry.saturating_add(2), le) else {
        return Vec::new();
    };
    let Some(count) = read_tiff_u32(buf, entry.saturating_add(4), le) else {
        return Vec::new();
    };
    let count = count as usize;
    if count == 0 || count > 64 {
        return Vec::new();
    }
    let Some(unit) = tiff_type_size(typ) else {
        return Vec::new();
    };
    let Some(nbytes) = unit.checked_mul(count) else {
        return Vec::new();
    };
    let data_off = if nbytes <= 4 {
        entry + 8
    } else {
        match read_tiff_u32(buf, entry + 8, le) {
            Some(off) => off as usize,
            None => return Vec::new(),
        }
    };
    let mut values = Vec::with_capacity(count);
    for i in 0..count {
        let off = data_off + i * unit;
        let value = match typ {
            1 | 7 => buf.get(off).copied().map(u32::from),
            3 => read_tiff_u16(buf, off, le).map(u32::from),
            4 | 13 => read_tiff_u32(buf, off, le),
            _ => None,
        };
        let Some(value) = value else {
            break;
        };
        values.push(value);
    }
    values
}

fn tiff_type_size(typ: u16) -> Option<usize> {
    Some(match typ {
        1 | 2 | 6 | 7 => 1,
        3 | 8 => 2,
        4 | 9 | 11 | 13 => 4,
        5 | 10 | 12 => 8,
        _ => return None,
    })
}

fn read_tiff_u16(buf: &[u8], off: usize, le: bool) -> Option<u16> {
    let bytes = buf.get(off..off.checked_add(2)?)?;
    Some(if le {
        u16::from_le_bytes([bytes[0], bytes[1]])
    } else {
        u16::from_be_bytes([bytes[0], bytes[1]])
    })
}

fn read_tiff_u32(buf: &[u8], off: usize, le: bool) -> Option<u32> {
    let bytes = buf.get(off..off.checked_add(4)?)?;
    Some(if le {
        u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])
    } else {
        u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])
    })
}

fn find_jpeg_soi(buf: &[u8], from: usize) -> Option<usize> {
    let mut i = from;
    while i + 1 < buf.len() {
        let rel = find_byte(&buf[i..], 0xff)?;
        let pos = i + rel;
        if pos + 1 < buf.len() && buf[pos + 1] == 0xd8 {
            return Some(pos);
        }
        i = pos + 1;
    }
    None
}

fn find_byte(haystack: &[u8], needle: u8) -> Option<usize> {
    const CHUNK: usize = 64;
    let mut i = 0usize;
    while i < haystack.len() {
        let end = (i + CHUNK).min(haystack.len());
        if let Some(off) = haystack[i..end].iter().position(|&b| b == needle) {
            return Some(i + off);
        }
        i = end;
    }
    None
}

fn jpeg_preview_headers_ok(data: &[u8]) -> bool {
    if data.len() < 4 || data[0] != 0xff || data[1] != 0xd8 {
        return false;
    }
    let mut pos = 2usize;
    let mut saw_sof = false;
    let limit = data.len().min(256 * 1024);
    while pos + 1 < limit {
        if data[pos] != 0xff {
            return false;
        }
        while pos < limit && data[pos] == 0xff {
            pos += 1;
        }
        if pos >= limit {
            return false;
        }
        let marker = data[pos];
        pos += 1;
        if marker == 0xda {
            return saw_sof;
        }
        if marker == 0xd9 {
            return false;
        }
        if marker == 0x00 || marker == 0x01 || (0xd0..=0xd8).contains(&marker) {
            continue;
        }
        if matches!(marker, 0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf) {
            if marker == 0xc3 {
                return false;
            }
            saw_sof = true;
        }
        if pos + 2 > data.len() {
            return false;
        }
        let seg_len = u16::from_be_bytes([data[pos], data[pos + 1]]) as usize;
        if seg_len < 2 || pos + seg_len > data.len() {
            return false;
        }
        pos += seg_len;
    }
    false
}

fn scan_jpeg_end(data: &[u8]) -> Option<usize> {
    if data.len() < 4 || data[0] != 0xff || data[1] != 0xd8 {
        return None;
    }
    let mut pos = 2usize;
    let mut in_scan = false;
    while pos + 1 < data.len() {
        if !in_scan {
            if data[pos] != 0xff {
                return None;
            }
            while pos < data.len() && data[pos] == 0xff {
                pos += 1;
            }
            if pos >= data.len() {
                return None;
            }
            let marker = data[pos];
            pos += 1;
            if marker == 0xd9 {
                return Some(pos);
            }
            if marker == 0x00 || marker == 0x01 || (0xd0..=0xd8).contains(&marker) {
                continue;
            }
            if pos + 2 > data.len() {
                return None;
            }
            let seg_len = u16::from_be_bytes([data[pos], data[pos + 1]]) as usize;
            if seg_len < 2 || pos + seg_len > data.len() {
                return None;
            }
            pos += seg_len;
            if marker == 0xda {
                in_scan = true;
            }
        } else {
            let Some(rel) = find_byte(&data[pos..], 0xff) else {
                return None;
            };
            pos += rel;
            if pos + 1 >= data.len() {
                return None;
            }
            let next = data[pos + 1];
            if next == 0xd9 {
                return Some(pos + 2);
            }
            if next == 0x00 || (0xd0..=0xd7).contains(&next) || next == 0xff {
                pos += if next == 0xff { 1 } else { 2 };
                continue;
            }
            // Another marker (e.g. progressive SOS or DNL)
            in_scan = false;
        }
    }
    None
}

fn orientation_from_exif(exif_tiff: Option<&[u8]>) -> u16 {
    let Some(bytes) = exif_tiff else {
        return 1;
    };
    let Ok(exif) = ExifReader::new().read_raw(bytes.to_vec()) else {
        return 1;
    };
    exif.get_field(Tag::Orientation, In::PRIMARY)
        .and_then(|f| f.value.get_uint(0))
        .map(|v| v as u16)
        .unwrap_or(1)
}

fn display_transform_options() -> TransformOptions {
    TransformOptions {
        rendering_intent: RenderingIntent::RelativeColorimetric,
        ..TransformOptions::default()
    }
}

fn apply_icc_to_srgb(pixels: &mut Vec<u8>, layout: Layout, icc_bytes: &[u8]) {
    let Ok(src_profile) = ColorProfile::new_from_slice(icc_bytes) else {
        return;
    };
    let dst_profile = ColorProfile::new_srgb();
    let Ok(transform) = src_profile.create_transform_8bit(
        layout,
        &dst_profile,
        layout,
        display_transform_options(),
    ) else {
        return;
    };
    let mut out = vec![0u8; pixels.len()];
    if transform.transform(pixels, &mut out).is_ok() {
        *pixels = out;
    }
}

fn apply_icc_bgra_to_srgb(bgra: &mut [u8], icc_bytes: &[u8]) {
    let Ok(src_profile) = ColorProfile::new_from_slice(icc_bytes) else {
        return;
    };
    let dst_profile = ColorProfile::new_srgb();
    let Ok(transform) = src_profile.create_transform_8bit(
        Layout::Rgba,
        &dst_profile,
        Layout::Rgba,
        display_transform_options(),
    ) else {
        return;
    };
    for px in bgra.chunks_exact_mut(4) {
        px.swap(0, 2);
    }
    let mut out = vec![0u8; bgra.len()];
    if transform.transform(bgra, &mut out).is_ok() {
        bgra.copy_from_slice(&out);
    }
    for px in bgra.chunks_exact_mut(4) {
        px.swap(0, 2);
    }
}

fn swap_rb_in_place(pixels: &mut [u8]) {
    for px in pixels.chunks_exact_mut(4) {
        px.swap(0, 2);
    }
}

fn decode_jpeg_zune_bgra(data: &[u8]) -> io::Result<(Raster, Option<Vec<u8>>)> {
    decode_jpeg_zune_bgra_with_orientation(data).map(|(raster, icc, _)| (raster, icc))
}

fn decode_jpeg_zune_bgra_with_orientation(
    data: &[u8],
) -> io::Result<(Raster, Option<Vec<u8>>, u16)> {
    let options = DecoderOptions::default().jpeg_set_out_colorspace(ColorSpace::BGRA);
    let mut decoder = JpegDecoder::new_with_options(ZCursor::new(data), options);
    decoder
        .decode_headers()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err.to_string()))?;
    let icc = decoder.icc_profile();
    let orientation = orientation_from_exif(decoder.exif().map(Vec::as_slice));
    let (w, h) = decoder
        .dimensions()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg dimensions"))?;
    let bgra = decoder
        .decode()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err.to_string()))?;
    let width = u32::try_from(w)
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "width overflow"))?;
    let height = u32::try_from(h)
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "height overflow"))?;
    let expected = (width as usize)
        .checked_mul(height as usize)
        .and_then(|p| p.checked_mul(4))
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "image too large"))?;
    if bgra.len() < expected {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "short zune-jpeg output",
        ));
    }
    let mut bgra = bgra;
    bgra.truncate(expected);
    Ok((
        Raster {
            width,
            height,
            bgra,
        },
        icc,
        orientation,
    ))
}

fn decode_jpeg_scaled_fallback(data: &[u8], max_edge: u32) -> io::Result<Raster> {
    let mut decoder = JpegFallbackDecoder::new(Cursor::new(data));
    decoder
        .read_info()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let info = decoder
        .info()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg info"))?;
    let req = u16::try_from(max_edge.max(1)).unwrap_or(u16::MAX);
    let (out_w, out_h) = decoder
        .scale(req.min(info.width.max(1)), req.min(info.height.max(1)))
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let pixels = decoder
        .decode()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let info = decoder
        .info()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg info"))?;
    pixels_to_bgra(&pixels, info.pixel_format, out_w as u32, out_h as u32)
}

fn decode_jpeg_scaled_with_meta(
    data: &[u8],
    max_edge: u32,
) -> io::Result<(Raster, Option<Vec<u8>>, u16)> {
    let mut decoder = JpegFallbackDecoder::new(Cursor::new(data));
    decoder
        .read_info()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let info = decoder
        .info()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg info"))?;
    let req = u16::try_from(max_edge.max(1)).unwrap_or(u16::MAX);
    let (out_w, out_h) = decoder
        .scale(req.min(info.width.max(1)), req.min(info.height.max(1)))
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let pixels = decoder
        .decode()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let info = decoder
        .info()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg info"))?;
    let raster = pixels_to_bgra(&pixels, info.pixel_format, out_w as u32, out_h as u32)?;
    let icc = decoder.icc_profile();
    let orientation = orientation_from_exif(decoder.exif_data());
    Ok((raster, icc, orientation))
}

fn decode_png_path(path: &Path, max_edge: u32) -> io::Result<Raster> {
    let data = fs::read(path)?;
    decode_png_bytes(&data, max_edge)
}

fn fit_dynamic(img: DynamicImage, max_edge: u32) -> DynamicImage {
    let (w, h) = img.dimensions();
    let long = w.max(h);
    if long == 0 || long <= max_edge {
        return img;
    }
    img.resize(max_edge, max_edge, FilterType::Triangle)
}

pub(crate) fn decode_png_bytes(data: &[u8], max_edge: u32) -> io::Result<Raster> {
    let (width, height, bgra) = decode_png_pixels_bytes(data, max_edge, 4)?;
    Ok(Raster {
        width,
        height,
        bgra,
    })
}

fn decode_png_rgb(path: &Path, max_edge: u32) -> io::Result<(u32, u32, Vec<u8>)> {
    let img = image::open(path).map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let fitted = if max_edge > 0 {
        fit_dynamic(img, max_edge)
    } else {
        img
    };
    let rgb = fitted.to_rgb8();
    Ok((rgb.width(), rgb.height(), rgb.into_raw()))
}

fn decode_png_pixels_bytes(
    data: &[u8],
    max_edge: u32,
    channels: usize,
) -> io::Result<(u32, u32, Vec<u8>)> {
    let (w, h, px) = decode_png_full(data, channels)?;
    if max_edge > 0 && w.max(h) > max_edge {
        if channels == 3 {
            return Ok(fit_rgb(w, h, px, max_edge));
        }
        let fitted = fit_bgra(
            Raster {
                width: w,
                height: h,
                bgra: px,
            },
            max_edge,
        );
        return Ok((fitted.width, fitted.height, fitted.bgra));
    }
    Ok((w, h, px))
}

fn decode_png_full(data: &[u8], channels: usize) -> io::Result<(u32, u32, Vec<u8>)> {
    if let Ok(decoded) = decode_png_fast(data, channels) {
        return Ok(decoded);
    }
    let img = image::load_from_memory_with_format(data, image::ImageFormat::Png)
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    if channels == 3 {
        let rgb = img.to_rgb8();
        return Ok((rgb.width(), rgb.height(), rgb.into_raw()));
    }
    let mut rgba = img.to_rgba8();
    for pixel in rgba.chunks_exact_mut(4) {
        pixel.swap(0, 2);
    }
    Ok((rgba.width(), rgba.height(), rgba.into_raw()))
}

fn decode_png_fast(data: &[u8], channels: usize) -> io::Result<(u32, u32, Vec<u8>)> {
    use image::ImageDecoder;
    let decoder = image::codecs::png::PngDecoder::new(Cursor::new(data))
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let (w, h) = decoder.dimensions();
    let color = decoder.color_type();
    let total = usize::try_from(decoder.total_bytes())
        .map_err(|_| io::Error::new(io::ErrorKind::InvalidData, "png too large"))?;
    let mut raw = vec![0u8; total];
    decoder
        .read_image(&mut raw)
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let pixels = (w as usize)
        .checked_mul(h as usize)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "png too large"))?;
    match (color, channels) {
        (image::ColorType::Rgb8, 4) if raw.len() >= pixels * 3 => {
            let mut bgra = vec![0u8; pixels * 4];
            bgra.par_chunks_exact_mut(4)
                .zip(raw[..pixels * 3].par_chunks_exact(3))
                .for_each(|(dst, src)| {
                    dst[0] = src[2];
                    dst[1] = src[1];
                    dst[2] = src[0];
                    dst[3] = 255;
                });
            Ok((w, h, bgra))
        }
        (image::ColorType::Rgb8, 3) if raw.len() >= pixels * 3 => {
            raw.truncate(pixels * 3);
            Ok((w, h, raw))
        }
        (image::ColorType::Rgba8, 4) if raw.len() >= pixels * 4 => {
            raw.truncate(pixels * 4);
            raw.par_chunks_exact_mut(4).for_each(|pixel| {
                pixel.swap(0, 2);
            });
            Ok((w, h, raw))
        }
        (image::ColorType::Rgba8, 3) if raw.len() >= pixels * 4 => {
            let mut rgb = vec![0u8; pixels * 3];
            rgb.par_chunks_exact_mut(3)
                .zip(raw[..pixels * 4].par_chunks_exact(4))
                .for_each(|(dst, src)| {
                    dst[0] = src[0];
                    dst[1] = src[1];
                    dst[2] = src[2];
                });
            Ok((w, h, rgb))
        }
        _ => Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "png fast path unsupported",
        )),
    }
}

fn png_raw_to_channels(
    w: u32,
    h: u32,
    color: image::ColorType,
    raw: &[u8],
    channels: usize,
) -> io::Result<Vec<u8>> {
    let pixels = (w as usize)
        .checked_mul(h as usize)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "png too large"))?;
    let mut out = Vec::with_capacity(pixels.saturating_mul(channels));
    match color {
        image::ColorType::L8 => {
            for &y in raw.iter().take(pixels) {
                push_png_pixel(&mut out, y, y, y, 255, channels);
            }
        }
        image::ColorType::La8 => {
            for px in raw.chunks_exact(2).take(pixels) {
                push_png_pixel(&mut out, px[0], px[0], px[0], px[1], channels);
            }
        }
        image::ColorType::Rgb8 => {
            for px in raw.chunks_exact(3).take(pixels) {
                push_png_pixel(&mut out, px[0], px[1], px[2], 255, channels);
            }
        }
        image::ColorType::Rgba8 => {
            for px in raw.chunks_exact(4).take(pixels) {
                push_png_pixel(&mut out, px[0], px[1], px[2], px[3], channels);
            }
        }
        image::ColorType::L16 => {
            for px in raw.chunks_exact(2).take(pixels) {
                let y = u16_to_u8(u16::from_ne_bytes([px[0], px[1]]));
                push_png_pixel(&mut out, y, y, y, 255, channels);
            }
        }
        image::ColorType::La16 => {
            for px in raw.chunks_exact(4).take(pixels) {
                let y = u16_to_u8(u16::from_ne_bytes([px[0], px[1]]));
                let a = u16_to_u8(u16::from_ne_bytes([px[2], px[3]]));
                push_png_pixel(&mut out, y, y, y, a, channels);
            }
        }
        image::ColorType::Rgb16 => {
            for px in raw.chunks_exact(6).take(pixels) {
                let r = u16_to_u8(u16::from_ne_bytes([px[0], px[1]]));
                let g = u16_to_u8(u16::from_ne_bytes([px[2], px[3]]));
                let b = u16_to_u8(u16::from_ne_bytes([px[4], px[5]]));
                push_png_pixel(&mut out, r, g, b, 255, channels);
            }
        }
        image::ColorType::Rgba16 => {
            for px in raw.chunks_exact(8).take(pixels) {
                let r = u16_to_u8(u16::from_ne_bytes([px[0], px[1]]));
                let g = u16_to_u8(u16::from_ne_bytes([px[2], px[3]]));
                let b = u16_to_u8(u16::from_ne_bytes([px[4], px[5]]));
                let a = u16_to_u8(u16::from_ne_bytes([px[6], px[7]]));
                push_png_pixel(&mut out, r, g, b, a, channels);
            }
        }
        _ => {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "unsupported png color type",
            ));
        }
    }
    if out.len() != pixels.saturating_mul(channels) {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "short png pixel data",
        ));
    }
    Ok(out)
}

fn u16_to_u8(v: u16) -> u8 {
    ((u32::from(v) + 128) / 257) as u8
}

fn push_png_pixel(out: &mut Vec<u8>, r: u8, g: u8, b: u8, a: u8, channels: usize) {
    if channels == 3 {
        out.extend_from_slice(&[r, g, b]);
    } else {
        out.extend_from_slice(&[b, g, r, a]);
    }
}


fn pixels_to_bgra(
    pixels: &[u8],
    format: PixelFormat,
    width: u32,
    height: u32,
) -> io::Result<Raster> {
    let pixel_count = (width as usize)
        .checked_mul(height as usize)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "image too large"))?;
    let mut bgra = Vec::with_capacity(pixel_count * 4);
    match format {
        PixelFormat::L8 => {
            if pixels.len() < pixel_count {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "short L8"));
            }
            for &y in &pixels[..pixel_count] {
                bgra.extend_from_slice(&[y, y, y, 255]);
            }
        }
        PixelFormat::RGB24 => {
            if pixels.len() < pixel_count * 3 {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "short RGB"));
            }
            for chunk in pixels[..pixel_count * 3].chunks_exact(3) {
                bgra.extend_from_slice(&[chunk[2], chunk[1], chunk[0], 255]);
            }
        }
        PixelFormat::CMYK32 => {
            if pixels.len() < pixel_count * 4 {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "short CMYK"));
            }
            for chunk in pixels[..pixel_count * 4].chunks_exact(4) {
                let c = chunk[0] as u16;
                let m = chunk[1] as u16;
                let y = chunk[2] as u16;
                let k = chunk[3] as u16;
                let r = ((255 - c) * (255 - k) / 255) as u8;
                let g = ((255 - m) * (255 - k) / 255) as u8;
                let b = ((255 - y) * (255 - k) / 255) as u8;
                bgra.extend_from_slice(&[b, g, r, 255]);
            }
        }
        _ => {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "unsupported jpeg pixel format",
            ));
        }
    }
    Ok(Raster {
        width,
        height,
        bgra,
    })
}

fn fit_dimensions(w: u32, h: u32, max_edge: u32) -> (u32, u32) {
    if w == 0 || h == 0 || max_edge == 0 || w.max(h) <= max_edge {
        return (w, h);
    }
    if w >= h {
        let new_w = max_edge;
        let new_h =
            ((u64::from(h) * u64::from(max_edge) + u64::from(w) / 2) / u64::from(w)).max(1) as u32;
        (new_w, new_h)
    } else {
        let new_h = max_edge;
        let new_w =
            ((u64::from(w) * u64::from(max_edge) + u64::from(h) / 2) / u64::from(h)).max(1) as u32;
        (new_w, new_h)
    }
}

fn halve_box(raster: Raster) -> Raster {
    let (new_w, new_h, bgra) = halve_box_channels(raster.width, raster.height, &raster.bgra, 4);
    Raster {
        width: new_w,
        height: new_h,
        bgra,
    }
}

fn halve_box_channels(width: u32, height: u32, src: &[u8], ch: usize) -> (u32, u32, Vec<u8>) {
    let new_w = (width / 2).max(1);
    let new_h = (height / 2).max(1);
    let src_stride = (width as usize) * ch;
    let mut out = vec![0u8; (new_w as usize) * (new_h as usize) * ch];
    let dst_stride = (new_w as usize) * ch;
    let parallel = (new_w as usize).saturating_mul(new_h as usize) >= 256 * 256;
    let fill_row = |y: usize, dst_row: &mut [u8]| {
        let row0 = (y * 2) * src_stride;
        let row1 = if y * 2 + 1 < height as usize {
            (y * 2 + 1) * src_stride
        } else {
            row0
        };
        for x in 0..(new_w as usize) {
            let x0 = x * 2 * ch;
            let x1 = if x * 2 + 1 < width as usize {
                (x * 2 + 1) * ch
            } else {
                x0
            };
            let dst = x * ch;
            for c in 0..ch {
                let sum = src[row0 + x0 + c] as u16
                    + src[row0 + x1 + c] as u16
                    + src[row1 + x0 + c] as u16
                    + src[row1 + x1 + c] as u16;
                dst_row[dst + c] = ((sum + 2) >> 2) as u8;
            }
        }
    };
    if parallel {
        out.par_chunks_mut(dst_stride)
            .enumerate()
            .for_each(|(y, dst_row)| fill_row(y, dst_row));
    } else {
        for (y, dst_row) in out.chunks_mut(dst_stride).enumerate() {
            fill_row(y, dst_row);
        }
    }
    (new_w, new_h, out)
}

fn fit_bgra(mut raster: Raster, max_edge: u32) -> Raster {
    let (target_w, target_h) = fit_dimensions(raster.width, raster.height, max_edge);
    if target_w == raster.width && target_h == raster.height {
        return raster;
    }
    // Pre-halve with fast 2x2 box averaging until within 2x of target dimensions.
    while raster.width >= target_w.saturating_mul(2)
        && raster.height >= target_h.saturating_mul(2)
        && raster.width > 2
        && raster.height > 2
    {
        raster = halve_box(raster);
    }
    if raster.width == target_w && raster.height == target_h {
        return raster;
    }
    bilinear_downscale_bgra(raster, target_w, target_h)
}

fn bilinear_downscale_bgra(raster: Raster, dst_w: u32, dst_h: u32) -> Raster {
    let bgra =
        bilinear_downscale_channels(raster.width, raster.height, &raster.bgra, dst_w, dst_h, 4);
    Raster {
        width: dst_w,
        height: dst_h,
        bgra,
    }
}

fn bilinear_downscale_channels(
    w: u32,
    h: u32,
    src: &[u8],
    dst_w: u32,
    dst_h: u32,
    ch: usize,
) -> Vec<u8> {
    let src_w = w as usize;
    let src_h = h as usize;
    let dw = dst_w as usize;
    let dh = dst_h as usize;
    if src_w == 0 || src_h == 0 || dw == 0 || dh == 0 || src.len() < src_w * src_h * ch {
        return Vec::new();
    }

    let mut x_map: Vec<(usize, usize, u32)> = Vec::with_capacity(dw);
    for x in 0..dw {
        let pos_fp = if dw > 1 && src_w > 1 {
            (x * (src_w - 1) * 256) / (dw - 1)
        } else {
            0
        };
        let x0 = (pos_fp >> 8).min(src_w - 1);
        let x1 = (x0 + 1).min(src_w - 1);
        let fx = (pos_fp & 0xff) as u32;
        x_map.push((x0 * ch, x1 * ch, fx));
    }

    let src_stride = src_w * ch;
    let dst_stride = dw * ch;
    let mut out = vec![0u8; dh * dst_stride];
    let parallel = dw.saturating_mul(dh) >= 256 * 256;
    let fill_row = |y: usize, dst_row: &mut [u8]| {
        let pos_fp = if dh > 1 && src_h > 1 {
            (y * (src_h - 1) * 256) / (dh - 1)
        } else {
            0
        };
        let y0 = (pos_fp >> 8).min(src_h - 1);
        let y1 = (y0 + 1).min(src_h - 1);
        let fy = (pos_fp & 0xff) as u32;
        let iy = 256 - fy;

        let row0 = y0 * src_stride;
        let row1 = y1 * src_stride;

        for (x, &(x0_off, x1_off, fx)) in x_map.iter().enumerate() {
            let ix = 256 - fx;
            let w00 = ix * iy;
            let w10 = fx * iy;
            let w01 = ix * fy;
            let w11 = fx * fy;

            let p00 = row0 + x0_off;
            let p10 = row0 + x1_off;
            let p01 = row1 + x0_off;
            let p11 = row1 + x1_off;
            let dst = x * ch;

            for c in 0..ch {
                let sum = src[p00 + c] as u32 * w00
                    + src[p10 + c] as u32 * w10
                    + src[p01 + c] as u32 * w01
                    + src[p11 + c] as u32 * w11;
                dst_row[dst + c] = ((sum + 32768) >> 16) as u8;
            }
        }
    };
    if parallel {
        out.par_chunks_mut(dst_stride)
            .enumerate()
            .for_each(|(y, dst_row)| fill_row(y, dst_row));
    } else {
        for (y, dst_row) in out.chunks_mut(dst_stride).enumerate() {
            fill_row(y, dst_row);
        }
    }

    out
}

fn extract_jpeg_icc(data: &[u8]) -> Option<Vec<u8>> {
    let mut decoder = JpegDecoder::new(ZCursor::new(data));
    decoder.decode_headers().ok()?;
    decoder.icc_profile()
}

fn orientation_from_jpeg(data: &[u8]) -> u16 {
    let header = &data[..data.len().min(256 * 1024)];
    let mut cursor = Cursor::new(header);
    let Ok(exif) = ExifReader::new().read_from_container(&mut cursor) else {
        return 1;
    };
    exif.get_field(Tag::Orientation, In::PRIMARY)
        .and_then(|f| f.value.get_uint(0))
        .map(|v| v as u16)
        .unwrap_or(1)
}

pub fn apply_orientation(raster: Raster, orientation: u16) -> Raster {
    let (width, height, bgra) =
        apply_orientation_channels(raster.width, raster.height, raster.bgra, orientation, 4);
    Raster {
        width,
        height,
        bgra,
    }
}

fn apply_orientation_channels(
    width: u32,
    height: u32,
    mut src: Vec<u8>,
    orientation: u16,
    ch: usize,
) -> (u32, u32, Vec<u8>) {
    let w = width as usize;
    let h = height as usize;
    if w == 0 || h == 0 || ch == 0 || orientation <= 1 || orientation > 8 || src.len() < w * h * ch {
        return (width, height, src);
    }
    match orientation {
        2 => {
            flip_horizontal_in_place(&mut src, w, h, ch);
            (width, height, src)
        }
        3 => {
            rotate_180_in_place(&mut src, w, h, ch);
            (width, height, src)
        }
        4 => {
            flip_vertical_in_place(&mut src, w, h, ch);
            (width, height, src)
        }
        5 | 6 | 7 | 8 => {
            let out = orient_remap_tiled(&src, w, h, ch, orientation);
            (height, width, out)
        }
        _ => (width, height, src),
    }
}

fn swap_channel_pixels(buf: &mut [u8], a: usize, b: usize, ch: usize) {
    if a == b {
        return;
    }
    let (lo, hi) = if a < b { (a, b) } else { (b, a) };
    let (left, right) = buf.split_at_mut(hi);
    left[lo..lo + ch].swap_with_slice(&mut right[..ch]);
}

fn flip_horizontal_in_place(buf: &mut [u8], w: usize, h: usize, ch: usize) {
    let stride = w * ch;
    for y in 0..h {
        let row = y * stride;
        for x in 0..w / 2 {
            let a = row + x * ch;
            let b = row + (w - 1 - x) * ch;
            swap_channel_pixels(buf, a, b, ch);
        }
    }
}

fn flip_vertical_in_place(buf: &mut [u8], w: usize, h: usize, ch: usize) {
    let stride = w * ch;
    for y in 0..h / 2 {
        let top = y * stride;
        let bot = (h - 1 - y) * stride;
        let (head, tail) = buf.split_at_mut(bot);
        head[top..top + stride].swap_with_slice(&mut tail[..stride]);
    }
}

fn rotate_180_in_place(buf: &mut [u8], w: usize, h: usize, ch: usize) {
    let n = w * h;
    for i in 0..n / 2 {
        swap_channel_pixels(buf, i * ch, (n - 1 - i) * ch, ch);
    }
}

fn orient_remap_tiled(src: &[u8], w: usize, h: usize, ch: usize, orientation: u16) -> Vec<u8> {
    const TILE: usize = 32;
    let new_w = h;
    let mut out = vec![0u8; w * h * ch];
    let mut y0 = 0usize;
    while y0 < h {
        let y1 = (y0 + TILE).min(h);
        let mut x0 = 0usize;
        while x0 < w {
            let x1 = (x0 + TILE).min(w);
            match orientation {
                5 => {
                    for y in y0..y1 {
                        for x in x0..x1 {
                            copy_oriented_pixel(src, &mut out, w, new_w, ch, x, y, y, x);
                        }
                    }
                }
                6 => {
                    for y in y0..y1 {
                        for x in x0..x1 {
                            copy_oriented_pixel(src, &mut out, w, new_w, ch, x, y, h - 1 - y, x);
                        }
                    }
                }
                7 => {
                    for y in y0..y1 {
                        for x in x0..x1 {
                            copy_oriented_pixel(
                                src,
                                &mut out,
                                w,
                                new_w,
                                ch,
                                x,
                                y,
                                h - 1 - y,
                                w - 1 - x,
                            );
                        }
                    }
                }
                8 => {
                    for y in y0..y1 {
                        for x in x0..x1 {
                            copy_oriented_pixel(src, &mut out, w, new_w, ch, x, y, y, w - 1 - x);
                        }
                    }
                }
                _ => {}
            }
            x0 += TILE;
        }
        y0 += TILE;
    }
    out
}

fn copy_oriented_pixel(
    src: &[u8],
    out: &mut [u8],
    w: usize,
    new_w: usize,
    ch: usize,
    x: usize,
    y: usize,
    nx: usize,
    ny: usize,
) {
    let s = (y * w + x) * ch;
    let d = (ny * new_w + nx) * ch;
    out[d..d + ch].copy_from_slice(&src[s..s + ch]);
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::codecs::jpeg::JpegEncoder;
    use image::{ColorType, ImageEncoder};
    use std::time::Instant;

    #[test]
    fn preserves_aspect_ratio() {
        let mut jpeg = Vec::new();
        let pixels = vec![128u8; 600 * 400 * 3];
        JpegEncoder::new_with_quality(&mut jpeg, 85)
            .write_image(&pixels, 600, 400, ColorType::Rgb8.into())
            .unwrap();

        let preview = decode_jpeg_bytes(&jpeg, 300).unwrap();
        assert_eq!((preview.width, preview.height), (300, 200));

        let native = decode_jpeg_bytes(&jpeg, u32::MAX).unwrap();
        assert_eq!((native.width, native.height), (600, 400));

        let portrait = {
            let mut buf = Vec::new();
            JpegEncoder::new_with_quality(&mut buf, 85)
                .write_image(&pixels, 400, 600, ColorType::Rgb8.into())
                .unwrap();
            buf
        };
        let p = decode_jpeg_bytes(&portrait, 300).unwrap();
        assert_eq!((p.width, p.height), (200, 300));
    }

    #[test]
    fn orientation_rotates_90_cw() {
        let raster = Raster {
            width: 3,
            height: 2,
            bgra: vec![
                1, 0, 0, 255, 2, 0, 0, 255, 3, 0, 0, 255, // row 0: (1,2,3)
                4, 0, 0, 255, 5, 0, 0, 255, 6, 0, 0, 255, // row 1: (4,5,6)
            ],
        };
        let rotated = apply_orientation(raster, 6);
        assert_eq!((rotated.width, rotated.height), (2, 3));
        // 90 CW: top row becomes [4, 1], middle [5, 2], bottom [6, 3]
        assert_eq!(rotated.bgra[0], 4);
        assert_eq!(rotated.bgra[4], 1);
        assert_eq!(rotated.bgra[8], 5);
        assert_eq!(rotated.bgra[12], 2);
    }

    #[test]
    fn decodes_embedded_jpeg_from_raw_container() {
        let dir = std::env::temp_dir().join("puddupic-raw-preview-test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let raw_path = dir.join("DSC0001.ARW");

        let mut jpeg = Vec::new();
        let pixels = vec![90u8; 400 * 300 * 3];
        JpegEncoder::new_with_quality(&mut jpeg, 85)
            .write_image(&pixels, 400, 300, ColorType::Rgb8.into())
            .unwrap();

        let mut raw_bytes = vec![0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00];
        raw_bytes.extend_from_slice(&[0u8; 64]);
        raw_bytes.extend_from_slice(&jpeg);
        raw_bytes.extend_from_slice(&[0u8; 32]);
        fs::write(&raw_path, &raw_bytes).unwrap();

        let raster = decode_fit(&raw_path, 200).unwrap();
        assert_eq!((raster.width, raster.height), (200, 150));
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    #[ignore]
    fn bench_heavy_jpeg_decode_comparison() {
        // Generate a 4500x3000 (13.5 MP) non-trivial JPEG to measure decode paths.
        let w = 4500u32;
        let h = 3000u32;
        let mut rgb = vec![0u8; (w * h * 3) as usize];
        for y in 0..h {
            for x in 0..w {
                let idx = ((y * w + x) * 3) as usize;
                rgb[idx] = ((x * 7 + y * 3) & 0xff) as u8;
                rgb[idx + 1] = ((x * 5 + y * 11) & 0xff) as u8;
                rgb[idx + 2] = ((x * 13 + y * 2) & 0xff) as u8;
            }
        }
        let mut jpeg = Vec::new();
        JpegEncoder::new_with_quality(&mut jpeg, 90)
            .write_image(&rgb, w, h, ColorType::Rgb8.into())
            .unwrap();

        let t0 = Instant::now();
        let (zune_raw, _) = decode_jpeg_zune_bgra(&jpeg).unwrap();
        let zune_decode_ms = t0.elapsed().as_secs_f64() * 1000.0;
        let t_fit = Instant::now();
        let zune_fit = fit_bgra(zune_raw, 1600);
        let zune_fit_ms = t_fit.elapsed().as_secs_f64() * 1000.0;
        assert_eq!((zune_fit.width, zune_fit.height), (1600, 1067));

        let t1 = Instant::now();
        let jd_raw = decode_jpeg_scaled_fallback(&jpeg, 1600).unwrap();
        let jd_fit = fit_bgra(jd_raw, 1600);
        let jd_preview_ms = t1.elapsed().as_secs_f64() * 1000.0;
        assert_eq!((jd_fit.width, jd_fit.height), (1600, 1067));

        let t2 = Instant::now();
        let thumb_jd = decode_jpeg_scaled_fallback(&jpeg, 160).unwrap();
        let thumb_jd_fit = fit_bgra(thumb_jd, 160);
        let jd_thumb_ms = t2.elapsed().as_secs_f64() * 1000.0;
        assert_eq!((thumb_jd_fit.width, thumb_jd_fit.height), (160, 107));

        let t3 = Instant::now();
        let (thumb_zune, _) = decode_jpeg_zune_bgra(&jpeg).unwrap();
        let t3_fit = Instant::now();
        let thumb_zune_fit = fit_bgra(thumb_zune, 160);
        let zune_thumb_fit_ms = t3_fit.elapsed().as_secs_f64() * 1000.0;
        let zune_thumb_ms = t3.elapsed().as_secs_f64() * 1000.0;
        assert_eq!((thumb_zune_fit.width, thumb_zune_fit.height), (160, 107));

        eprintln!(
            "BENCH 4500x3000 JPEG ({} KB): zune_dec={:.1}ms, zune_fit1600={:.1}ms, jd_preview={:.1}ms, jd_thumb={:.1}ms, zune_thumb={:.1}ms (fit={:.1}ms)",
            jpeg.len() / 1024,
            zune_decode_ms,
            zune_fit_ms,
            jd_preview_ms,
            jd_thumb_ms,
            zune_thumb_ms,
            zune_thumb_fit_ms
        );
    }

    #[test]
    fn png_preview_and_compress_scale() {
        use image::codecs::png::PngEncoder;

        let dir = std::env::temp_dir().join("puddupic-png-preview-test");
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("sample.png");

        let w = 640u32;
        let h = 320u32;
        let mut rgb = vec![0u8; (w * h * 3) as usize];
        for y in 0..h {
            for x in 0..w {
                let i = ((y * w + x) * 3) as usize;
                rgb[i] = (x % 251) as u8;
                rgb[i + 1] = (y % 241) as u8;
                rgb[i + 2] = ((x + y) % 239) as u8;
            }
        }
        let mut png = Vec::new();
        PngEncoder::new(&mut png)
            .write_image(&rgb, w, h, ColorType::Rgb8.into())
            .unwrap();
        fs::write(&path, &png).unwrap();

        let preview = decode_fit(&path, 160).unwrap();
        assert_eq!((preview.width, preview.height), (160, 80));
        assert_eq!(preview.bgra.len(), 160 * 80 * 4);
        assert_eq!(preview.bgra[3], 255);
        assert!(preview.bgra[2] < 8);
        assert!(preview.bgra[1] < 8);

        let native = decode_fit(&path, 0).unwrap();
        assert_eq!((native.width, native.height), (640, 320));
        assert_eq!(&native.bgra[0..4], &[0, 0, 0, 255]);

        let (cw, ch, crgb) = decode_rgb_fit(&path, 160).unwrap();
        assert_eq!((cw, ch), (160, 80));
        assert_eq!(crgb.len(), 160 * 80 * 3);
        assert!(crgb[0] < 8);
        assert!(crgb[1] < 8);

        let (nw, nh, nrgb) = decode_rgb_fit(&path, 0).unwrap();
        assert_eq!((nw, nh), (640, 320));
        assert_eq!(&nrgb[0..3], &[0, 0, 0]);
        let last = ((h - 1) * w + (w - 1)) as usize * 3;
        assert_eq!(&nrgb[last..last + 3], &rgb[last..last + 3]);

        let rgba_path = dir.join("alpha.png");
        let mut rgba = vec![0u8; (w * h * 4) as usize];
        for px in rgba.chunks_exact_mut(4) {
            px[0] = 12;
            px[1] = 34;
            px[2] = 56;
            px[3] = 78;
        }
        let mut png_a = Vec::new();
        PngEncoder::new(&mut png_a)
            .write_image(&rgba, w, h, ColorType::Rgba8.into())
            .unwrap();
        fs::write(&rgba_path, &png_a).unwrap();
        let alpha = decode_fit(&rgba_path, 160).unwrap();
        assert_eq!((alpha.width, alpha.height), (160, 80));
        assert_eq!(&alpha.bgra[0..4], &[56, 34, 12, 78]);

        let gray_path = dir.join("gray.png");
        let gray = vec![90u8; (w * h) as usize];
        let mut png_g = Vec::new();
        PngEncoder::new(&mut png_g)
            .write_image(&gray, w, h, ColorType::L8.into())
            .unwrap();
        fs::write(&gray_path, &png_g).unwrap();
        let g = decode_fit(&gray_path, 160).unwrap();
        assert_eq!((g.width, g.height), (160, 80));
        assert_eq!(&g.bgra[0..4], &[90, 90, 90, 255]);
        let (gw, gh, grgb) = decode_rgb_fit(&gray_path, 160).unwrap();
        assert_eq!((gw, gh), (160, 80));
        assert_eq!(&grgb[0..3], &[90, 90, 90]);

        let _ = fs::remove_dir_all(&dir);
    }
}
