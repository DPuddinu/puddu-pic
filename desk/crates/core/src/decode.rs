use std::fs::File;
use std::io::{self, BufReader, Cursor};
use std::path::Path;

use image::imageops::FilterType;
use image::{DynamicImage, GenericImageView, RgbaImage};
use jpeg_decoder::{Decoder, PixelFormat};

#[derive(Debug, Clone)]
pub struct Raster {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
}

impl Raster {
    pub fn byte_len(&self) -> usize {
        self.rgba.len()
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
        _ => Err(io::Error::new(
            io::ErrorKind::InvalidInput,
            "unsupported image type",
        )),
    }
}

pub fn decode_jpeg_bytes(data: &[u8], max_edge: u32) -> io::Result<Raster> {
    let mut decoder = Decoder::new(Cursor::new(data));
    decoder
        .read_info()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let info = decoder
        .info()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg info"))?;
    let req_w = (max_edge as u16).max(1);
    let req_h = (max_edge as u16).max(1);
    let (out_w, out_h) = decoder
        .scale(req_w.min(info.width), req_h.min(info.height))
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let pixels = decoder
        .decode()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let info = decoder
        .info()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg info"))?;
    let rgba = pixels_to_rgba(&pixels, info.pixel_format, out_w as u32, out_h as u32)?;
    Ok(fit_rgba(rgba, max_edge))
}

fn decode_jpeg_path(path: &Path, max_edge: u32) -> io::Result<Raster> {
    let file = File::open(path)?;
    let mut decoder = Decoder::new(BufReader::with_capacity(1 << 20, file));
    decoder
        .read_info()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let info = decoder
        .info()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg info"))?;
    let req_w = (max_edge as u16).max(1);
    let req_h = (max_edge as u16).max(1);
    let (out_w, out_h) = decoder
        .scale(req_w.min(info.width.max(1)), req_h.min(info.height.max(1)))
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let pixels = decoder
        .decode()
        .map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let info = decoder
        .info()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "missing jpeg info"))?;
    let rgba = pixels_to_rgba(&pixels, info.pixel_format, out_w as u32, out_h as u32)?;
    Ok(fit_rgba(rgba, max_edge))
}

fn decode_png_path(path: &Path, max_edge: u32) -> io::Result<Raster> {
    let img = image::open(path).map_err(|err| io::Error::new(io::ErrorKind::InvalidData, err))?;
    let fitted = fit_dynamic(img, max_edge);
    let rgba = fitted.to_rgba8();
    Ok(Raster {
        width: rgba.width(),
        height: rgba.height(),
        rgba: rgba.into_raw(),
    })
}

fn pixels_to_rgba(
    pixels: &[u8],
    format: PixelFormat,
    width: u32,
    height: u32,
) -> io::Result<RgbaImage> {
    let pixel_count = (width as usize)
        .checked_mul(height as usize)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "image too large"))?;
    let mut rgba = Vec::with_capacity(pixel_count * 4);
    match format {
        PixelFormat::L8 => {
            if pixels.len() < pixel_count {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "short L8"));
            }
            for &y in &pixels[..pixel_count] {
                rgba.extend_from_slice(&[y, y, y, 255]);
            }
        }
        PixelFormat::RGB24 => {
            if pixels.len() < pixel_count * 3 {
                return Err(io::Error::new(io::ErrorKind::InvalidData, "short RGB"));
            }
            for chunk in pixels[..pixel_count * 3].chunks_exact(3) {
                rgba.extend_from_slice(&[chunk[0], chunk[1], chunk[2], 255]);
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
                rgba.extend_from_slice(&[r, g, b, 255]);
            }
        }
        _ => {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "unsupported jpeg pixel format",
            ));
        }
    }
    RgbaImage::from_raw(width, height, rgba)
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "rgba construct failed"))
}

fn fit_rgba(img: RgbaImage, max_edge: u32) -> Raster {
    let (w, h) = img.dimensions();
    let long = w.max(h);
    let rgba = if long == 0 || long <= max_edge {
        img
    } else {
        image::imageops::resize(&img, max_edge, max_edge, FilterType::Triangle)
    };
    Raster {
        width: rgba.width(),
        height: rgba.height(),
        rgba: rgba.into_raw(),
    }
}

fn fit_dynamic(img: DynamicImage, max_edge: u32) -> DynamicImage {
    let (w, h) = img.dimensions();
    let long = w.max(h);
    if long == 0 || long <= max_edge {
        return img;
    }
    img.resize(max_edge, max_edge, FilterType::Triangle)
}
