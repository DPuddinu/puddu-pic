use std::io::Cursor;

use exif::{In, Reader as ExifReader, Tag};
use moxcms::{ColorProfile, Layout, RenderingIntent, TransformOptions};

pub(super) fn orientation_from_exif(exif_tiff: Option<&[u8]>) -> u16 {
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

pub(super) fn apply_icc_to_srgb(pixels: &mut Vec<u8>, layout: Layout, icc_bytes: &[u8]) {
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

pub(super) fn apply_icc_bgra_to_srgb(bgra: &mut [u8], icc_bytes: &[u8]) {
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

pub(super) fn orientation_from_jpeg(data: &[u8]) -> u16 {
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
