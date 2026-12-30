use std::io::{self, Cursor};

use jpeg_decoder::Decoder as JpegFallbackDecoder;
use zune_core::bytestream::ZCursor;
use zune_core::colorspace::ColorSpace;
use zune_core::options::DecoderOptions;
use zune_jpeg::JpegDecoder;

use super::Raster;
use super::color::orientation_from_exif;
use super::png::pixels_to_bgra;

pub(super) struct DecodedRgb {
    pub width: u32,
    pub height: u32,
    pub rgb: Vec<u8>,
    pub icc: Option<Vec<u8>>,
    pub orientation: u16,
}

pub(super) fn decode_jpeg_rgb_zune(data: &[u8]) -> io::Result<DecodedRgb> {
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
    Ok(DecodedRgb {
        width,
        height,
        rgb,
        icc,
        orientation,
    })
}

pub(super) fn decode_jpeg_rgb_fallback(
    data: &[u8],
    max_edge: u32,
) -> io::Result<(u32, u32, Vec<u8>)> {
    decode_jpeg_rgb_fallback_with_meta(data, max_edge).map(|d| (d.width, d.height, d.rgb))
}

pub(super) fn decode_jpeg_rgb_fallback_with_meta(
    data: &[u8],
    max_edge: u32,
) -> io::Result<DecodedRgb> {
    let (raster, icc, orientation) =
        decode_jpeg_scaled_with_meta(data, if max_edge > 0 { max_edge } else { u32::MAX })?;
    let mut rgb = Vec::with_capacity((raster.width as usize) * (raster.height as usize) * 3);
    for px in raster.bgra.chunks_exact(4) {
        rgb.extend_from_slice(&[px[2], px[1], px[0]]);
    }
    Ok(DecodedRgb {
        width: raster.width,
        height: raster.height,
        rgb,
        icc,
        orientation,
    })
}

pub(super) fn decode_jpeg_zune_bgra(data: &[u8]) -> io::Result<(Raster, Option<Vec<u8>>)> {
    decode_jpeg_zune_bgra_with_orientation(data).map(|(raster, icc, _)| (raster, icc))
}

pub(super) fn decode_jpeg_zune_bgra_with_orientation(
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

pub(super) fn decode_jpeg_scaled_fallback(data: &[u8], max_edge: u32) -> io::Result<Raster> {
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

pub(super) fn decode_jpeg_scaled_with_meta(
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

pub(super) fn extract_jpeg_icc(data: &[u8]) -> Option<Vec<u8>> {
    let mut decoder = JpegDecoder::new(ZCursor::new(data));
    decoder.decode_headers().ok()?;
    decoder.icc_profile()
}
