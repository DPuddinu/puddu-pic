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
            let orientation = orientation_from_jpeg(&data);
            let (w, h, rgb, icc) = decode_jpeg_rgb_zune(&data)
                .or_else(|_| decode_jpeg_rgb_fallback(&data, max_edge).map(|(w, h, b)| (w, h, b, None)))?;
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
        "png" => {
            let img =
                image::open(path).map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
            let fitted = if max_edge > 0 {
                fit_dynamic(img, max_edge)
            } else {
                img
            };
            let rgb = fitted.to_rgb8();
            Ok((rgb.width(), rgb.height(), rgb.into_raw()))
        }
        _ => Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "unsupported image type for compress",
        )),
    }
}

fn decode_jpeg_rgb_zune(data: &[u8]) -> io::Result<(u32, u32, Vec<u8>, Option<Vec<u8>>)> {
    let options = DecoderOptions::default().jpeg_set_out_colorspace(ColorSpace::RGB);
    let mut decoder = JpegDecoder::new_with_options(ZCursor::new(data), options);
    decoder
        .decode_headers()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err.to_string()))?;
    let icc = decoder.icc_profile();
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
    Ok((width, height, rgb, icc))
}

fn decode_jpeg_rgb_fallback(data: &[u8], max_edge: u32) -> io::Result<(u32, u32, Vec<u8>)> {
    let raster = decode_jpeg_scaled_fallback(data, if max_edge > 0 { max_edge } else { u32::MAX })?;
    let mut rgb = Vec::with_capacity((raster.width as usize) * (raster.height as usize) * 3);
    for px in raster.bgra.chunks_exact(4) {
        rgb.extend_from_slice(&[px[2], px[1], px[0]]);
    }
    Ok((raster.width, raster.height, rgb))
}

fn fit_rgb(mut w: u32, mut h: u32, mut rgb: Vec<u8>, max_edge: u32) -> (u32, u32, Vec<u8>) {
    let (target_w, target_h) = fit_dimensions(w, h, max_edge);
    if target_w == w && target_h == h {
        return (w, h, rgb);
    }
    while w >= target_w.saturating_mul(2)
        && h >= target_h.saturating_mul(2)
        && w > 2
        && h > 2
    {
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

pub fn decode_jpeg_bytes_with_orientation(
    data: &[u8],
    max_edge: u32,
    orientation: u16,
) -> io::Result<Raster> {
    let (raw, icc) = if max_edge <= 512 {
        let icc = extract_jpeg_icc(data);
        let raw = decode_jpeg_scaled_fallback(data, max_edge)
            .or_else(|_| decode_jpeg_zune_bgra(data).map(|(r, _)| r))?;
        (raw, icc)
    } else {
        decode_jpeg_zune_bgra(data)
            .or_else(|_| decode_jpeg_scaled_fallback(data, max_edge).map(|r| (r, None)))?
    };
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

fn decode_raw_embedded_path(path: &Path, max_edge: u32) -> io::Result<Raster> {
    let file = File::open(path)?;
    let mut buf = Vec::new();
    file.take(MAX_RAW_SCAN_BYTES as u64).read_to_end(&mut buf)?;

    let raw_orientation = orientation_from_jpeg(&buf);
    let candidates = find_embedded_jpegs(&buf);
    if candidates.is_empty() {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "no embedded jpeg preview in raw",
        ));
    }

    // For previews pick largest embedded JPEG; for thumbs pick smallest >= 16 KB (or largest).
    let mut ordered = candidates;
    if max_edge <= 512 {
        ordered.sort_by_key(|s| s.len());
    } else {
        ordered.sort_by_key(|s| std::cmp::Reverse(s.len()));
    }

    for slice in ordered {
        let orient = {
            let o = orientation_from_jpeg(slice);
            if o > 1 { o } else { raw_orientation }
        };
        if let Ok(raster) = decode_jpeg_bytes_with_orientation(slice, max_edge, orient) {
            if max_edge > 512 || raster.width.max(raster.height) >= 96 {
                return Ok(raster);
            }
        }
    }
    Err(io::Error::new(
        io::ErrorKind::InvalidData,
        "failed to decode embedded raw preview",
    ))
}

fn find_embedded_jpegs(buf: &[u8]) -> Vec<&[u8]> {
    let mut found = Vec::new();
    let mut i = 0usize;
    while i + 4 < buf.len() {
        if buf[i] == 0xff
            && buf[i + 1] == 0xd8
            && buf[i + 2] == 0xff
            && matches!(buf[i + 3], 0xe0..=0xef | 0xdb | 0xc0 | 0xc2 | 0xc4)
        {
            if let Some(end) = scan_jpeg_end(&buf[i..]) {
                let slice = &buf[i..i + end];
                if slice.len() >= 1024 {
                    found.push(slice);
                }
                i += end;
                continue;
            }
        }
        i += 1;
    }
    found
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
            if data[pos] == 0xff {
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
                continue;
            }
            pos += 1;
        }
    }
    None
}

fn extract_jpeg_icc(data: &[u8]) -> Option<Vec<u8>> {
    let mut decoder = JpegDecoder::new(ZCursor::new(data));
    decoder.decode_headers().ok()?;
    decoder.icc_profile()
}

fn display_transform_options() -> TransformOptions {
    TransformOptions {
        rendering_intent: RenderingIntent::RelativeColorimetric,
        ..TransformOptions::default()
    }
}

fn apply_icc_to_srgb(pixels: &mut [u8], layout: Layout, icc_bytes: &[u8]) {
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
        pixels.copy_from_slice(&out);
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

fn decode_jpeg_zune_bgra(data: &[u8]) -> io::Result<(Raster, Option<Vec<u8>>)> {
    let options = DecoderOptions::default().jpeg_set_out_colorspace(ColorSpace::BGRA);
    let mut decoder = JpegDecoder::new_with_options(ZCursor::new(data), options);
    decoder
        .decode_headers()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err.to_string()))?;
    let icc = decoder.icc_profile();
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

fn decode_png_path(path: &Path, max_edge: u32) -> io::Result<Raster> {
    let img = image::open(path).map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let fitted = fit_dynamic(img, max_edge);
    let mut rgba = fitted.to_rgba8();
    for pixel in rgba.chunks_exact_mut(4) {
        pixel.swap(0, 2);
    }
    Ok(Raster {
        width: rgba.width(),
        height: rgba.height(),
        bgra: rgba.into_raw(),
    })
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
        let new_h = ((u64::from(h) * u64::from(max_edge) + u64::from(w) / 2) / u64::from(w))
            .max(1) as u32;
        (new_w, new_h)
    } else {
        let new_h = max_edge;
        let new_w = ((u64::from(w) * u64::from(max_edge) + u64::from(h) / 2) / u64::from(h))
            .max(1) as u32;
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
    for y in 0..(new_h as usize) {
        let row0 = (y * 2) * src_stride;
        let row1 = if y * 2 + 1 < height as usize {
            (y * 2 + 1) * src_stride
        } else {
            row0
        };
        let dst_row = y * (new_w as usize) * ch;
        for x in 0..(new_w as usize) {
            let x0 = x * 2 * ch;
            let x1 = if x * 2 + 1 < width as usize {
                (x * 2 + 1) * ch
            } else {
                x0
            };
            let dst = dst_row + x * ch;
            for c in 0..ch {
                let sum = src[row0 + x0 + c] as u16
                    + src[row0 + x1 + c] as u16
                    + src[row1 + x0 + c] as u16
                    + src[row1 + x1 + c] as u16;
                out[dst + c] = ((sum + 2) >> 2) as u8;
            }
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
    let bgra = bilinear_downscale_channels(raster.width, raster.height, &raster.bgra, dst_w, dst_h, 4);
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
    let mut out = vec![0u8; dw * dh * ch];
    for y in 0..dh {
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
        let dst_row = y * dw * ch;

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
            let dst = dst_row + x * ch;

            for c in 0..ch {
                let sum = src[p00 + c] as u32 * w00
                    + src[p10 + c] as u32 * w10
                    + src[p01 + c] as u32 * w01
                    + src[p11 + c] as u32 * w11;
                out[dst + c] = ((sum + 32768) >> 16) as u8;
            }
        }
    }

    out
}

fn fit_dynamic(img: DynamicImage, max_edge: u32) -> DynamicImage {
    let (w, h) = img.dimensions();
    let long = w.max(h);
    if long == 0 || long <= max_edge {
        return img;
    }
    img.resize(max_edge, max_edge, FilterType::Triangle)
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
    src: Vec<u8>,
    orientation: u16,
    ch: usize,
) -> (u32, u32, Vec<u8>) {
    let w = width as usize;
    let h = height as usize;
    if w == 0 || h == 0 || orientation <= 1 || orientation > 8 || src.len() < w * h * ch {
        return (width, height, src);
    }
    let (new_w, new_h) = match orientation {
        5..=8 => (h, w),
        _ => (w, h),
    };
    let mut out = vec![0u8; new_w * new_h * ch];
    for y in 0..h {
        for x in 0..w {
            let (nx, ny) = match orientation {
                2 => (w - 1 - x, y),
                3 => (w - 1 - x, h - 1 - y),
                4 => (x, h - 1 - y),
                5 => (y, x),
                6 => (h - 1 - y, x),
                7 => (h - 1 - y, w - 1 - x),
                8 => (y, w - 1 - x),
                _ => (x, y),
            };
            let s = (y * w + x) * ch;
            let d = (ny * new_w + nx) * ch;
            out[d..d + ch].copy_from_slice(&src[s..s + ch]);
        }
    }
    (new_w as u32, new_h as u32, out)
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
}
