use std::path::PathBuf;
use std::sync::Arc;

use gpui::RenderImage;
use image::{ImageEncoder, codecs::jpeg::JpegEncoder};
use puddupic_core::{PhotoId, PhotoKind, PhotoMeta, Raster};

use crate::raster_to_render_image;

pub(super) fn make_render_image(width: u32, height: u32) -> Arc<RenderImage> {
    let bgra = vec![128u8; (width as usize) * (height as usize) * 4];
    raster_to_render_image(Raster {
        width,
        height,
        bgra,
    })
    .unwrap()
}

pub(super) fn make_photo_meta(id: u32, name: &str) -> PhotoMeta {
    PhotoMeta {
        id: PhotoId(id),
        path: PathBuf::from("shoot").join(name),
        kind: PhotoKind::Jpeg,
        mtime: None,
        size: 1024,
        rating: None,
        rating_loaded: true,
        cull: None,
        pair: None,
    }
}

pub(super) fn make_jpeg_with_exif_orientation(width: u32, height: u32, orientation: u16) -> Vec<u8> {
    let rgb = vec![180u8; (width as usize) * (height as usize) * 3];
    let mut jpeg = Vec::new();
    JpegEncoder::new_with_quality(&mut jpeg, 85)
        .write_image(&rgb, width, height, image::ExtendedColorType::Rgb8)
        .unwrap();

    let mut tiff = Vec::new();
    tiff.extend_from_slice(b"MM");
    tiff.extend_from_slice(&42u16.to_be_bytes());
    tiff.extend_from_slice(&8u32.to_be_bytes());
    tiff.extend_from_slice(&1u16.to_be_bytes());
    tiff.extend_from_slice(&0x0112u16.to_be_bytes());
    tiff.extend_from_slice(&3u16.to_be_bytes());
    tiff.extend_from_slice(&1u32.to_be_bytes());
    tiff.extend_from_slice(&orientation.to_be_bytes());
    tiff.extend_from_slice(&0u16.to_be_bytes());
    tiff.extend_from_slice(&0u32.to_be_bytes());

    let mut payload = Vec::new();
    payload.extend_from_slice(b"Exif\0\0");
    payload.extend_from_slice(&tiff);
    let seg_len = (payload.len() + 2) as u16;

    let mut out = Vec::with_capacity(jpeg.len() + payload.len() + 4);
    out.extend_from_slice(&jpeg[..2]);
    out.extend_from_slice(&[0xff, 0xe1]);
    out.extend_from_slice(&seg_len.to_be_bytes());
    out.extend_from_slice(&payload);
    out.extend_from_slice(&jpeg[2..]);
    out
}
