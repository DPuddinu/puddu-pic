mod color;
mod jpeg;
mod jpeg_scan;
mod orientation;
mod png;
mod raster_ops;
mod raw_embed;
#[cfg(test)]
mod tests;
mod tiff;

use std::fs;
use std::io;
use std::path::Path;

use moxcms::Layout;

use crate::scan::RAW_EXTENSIONS;
use color::{apply_icc_bgra_to_srgb, apply_icc_to_srgb, orientation_from_jpeg};
use jpeg::{
    DecodedRgb, decode_jpeg_rgb_fallback, decode_jpeg_rgb_fallback_with_meta, decode_jpeg_rgb_zune,
    decode_jpeg_scaled_fallback, decode_jpeg_scaled_with_meta, decode_jpeg_zune_bgra,
    decode_jpeg_zune_bgra_with_orientation, extract_jpeg_icc,
};
use orientation::apply_orientation_rgb;
use png::{decode_png_path, decode_png_rgb};
use raster_ops::{fit_bgra, fit_rgb};
use raw_embed::decode_raw_embedded_path;

pub use orientation::apply_orientation;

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
            let decoded = if max_edge > 0 {
                decode_jpeg_rgb_fallback_with_meta(&data, max_edge)
                    .or_else(|_| decode_jpeg_rgb_zune(&data))?
            } else {
                decode_jpeg_rgb_zune(&data).or_else(|_| {
                    decode_jpeg_rgb_fallback(&data, max_edge).map(|(width, height, rgb)| {
                        DecodedRgb {
                            width,
                            height,
                            rgb,
                            icc: None,
                            orientation: orientation_from_jpeg(&data),
                        }
                    })
                })?
            };
            let (w, h, mut rgb) = if max_edge > 0 {
                fit_rgb(decoded.width, decoded.height, decoded.rgb, max_edge)
            } else {
                (decoded.width, decoded.height, decoded.rgb)
            };
            if let Some(icc_bytes) = decoded.icc.as_deref() {
                apply_icc_to_srgb(&mut rgb, Layout::Rgb, icc_bytes);
            }
            Ok(apply_orientation_rgb(w, h, rgb, decoded.orientation))
        }
        "png" => decode_png_rgb(path, max_edge),
        _ => Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "unsupported image type for compress",
        )),
    }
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
