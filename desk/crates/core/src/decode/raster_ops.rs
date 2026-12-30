use rayon::prelude::*;

use super::Raster;

pub(super) fn fit_rgb(
    mut w: u32,
    mut h: u32,
    mut rgb: Vec<u8>,
    max_edge: u32,
) -> (u32, u32, Vec<u8>) {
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

pub(super) fn fit_bgra(mut raster: Raster, max_edge: u32) -> Raster {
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
