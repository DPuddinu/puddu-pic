use std::fs;
use std::io::{self, Cursor};
use std::path::Path;

use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView};
use jpeg_decoder::PixelFormat;
use rayon::prelude::*;

use super::Raster;
use super::raster_ops::{fit_bgra, fit_rgb};

pub(super) fn decode_png_path(path: &Path, max_edge: u32) -> io::Result<Raster> {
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

pub(super) fn decode_png_rgb(path: &Path, max_edge: u32) -> io::Result<(u32, u32, Vec<u8>)> {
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

pub(super) fn pixels_to_bgra(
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
