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
