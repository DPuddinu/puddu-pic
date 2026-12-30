use super::Raster;

pub(super) fn apply_orientation_rgb(
    w: u32,
    h: u32,
    rgb: Vec<u8>,
    orientation: u16,
) -> (u32, u32, Vec<u8>) {
    let (nw, nh, out) = apply_orientation_channels(w, h, rgb, orientation, 3);
    (nw, nh, out)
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

struct RemapBuf<'a> {
    src: &'a [u8],
    out: &'a mut [u8],
    w: usize,
    h: usize,
    ch: usize,
}

impl RemapBuf<'_> {
    fn copy_pixel(&mut self, x: usize, y: usize, nx: usize, ny: usize) {
        let s = (y * self.w + x) * self.ch;
        let d = (ny * self.h + nx) * self.ch;
        self.out[d..d + self.ch].copy_from_slice(&self.src[s..s + self.ch]);
    }
}

fn orient_coords(x: usize, y: usize, w: usize, h: usize, orientation: u16) -> Option<(usize, usize)> {
    match orientation {
        5 => Some((y, x)),
        6 => Some((h - 1 - y, x)),
        7 => Some((h - 1 - y, w - 1 - x)),
        8 => Some((y, w - 1 - x)),
        _ => None,
    }
}

fn remap_tile(
    buf: &mut RemapBuf<'_>,
    x_range: std::ops::Range<usize>,
    y_range: std::ops::Range<usize>,
    orientation: u16,
) {
    let w = buf.w;
    let h = buf.h;
    for y in y_range {
        for x in x_range.clone() {
            if let Some((nx, ny)) = orient_coords(x, y, w, h, orientation) {
                buf.copy_pixel(x, y, nx, ny);
            }
        }
    }
}

fn orient_remap_tiled(src: &[u8], w: usize, h: usize, ch: usize, orientation: u16) -> Vec<u8> {
    const TILE: usize = 32;
    let mut out = vec![0u8; w * h * ch];
    let mut buf = RemapBuf {
        src,
        out: &mut out,
        w,
        h,
        ch,
    };
    let mut y0 = 0usize;
    while y0 < h {
        let y1 = (y0 + TILE).min(h);
        let mut x0 = 0usize;
        while x0 < w {
            let x1 = (x0 + TILE).min(w);
            remap_tile(&mut buf, x0..x1, y0..y1, orientation);
            x0 += TILE;
        }
        y0 += TILE;
    }
    out
}
