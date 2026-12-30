use std::path::PathBuf;
use std::sync::Arc;

use gpui::RenderImage;
use image::{Frame, RgbaImage};
use puddupic_core::{CullMark, PhotoId, PhotoIndex, PhotoKind, PhotoMeta, Raster, decode_jpeg_bytes};
use smallvec::smallvec;

use crate::state::{FILMSTRIP_VISIBLE, THUMB_PREFETCH_HALF};

pub(crate) fn snapshot_selection(index: &PhotoIndex) -> Option<(PathBuf, Vec<(PathBuf, CullMark)>)> {
    let root = index.root()?.to_path_buf();
    let marks = index
        .iter()
        .filter_map(|meta| {
            let mark = meta.cull?;
            let name = meta.path.file_name()?;
            Some((PathBuf::from(name), mark))
        })
        .collect();
    Some((root, marks))
}

pub(crate) fn index_from_selection_snapshot(
    snapshot: Option<(PathBuf, Vec<(PathBuf, CullMark)>)>,
) -> PhotoIndex {
    let Some((root, marks)) = snapshot else {
        return PhotoIndex::new();
    };
    let photos = marks
        .into_iter()
        .enumerate()
        .map(|(i, (name, mark))| PhotoMeta {
            id: PhotoId(i as u32),
            path: root.join(name),
            kind: PhotoKind::Jpeg,
            mtime: None,
            size: 0,
            rating: None,
            rating_loaded: false,
            cull: Some(mark),
            pair: None,
        })
        .collect();
    PhotoIndex::from_photos(root, photos)
}

pub(crate) fn visible_range(strip_offset: usize, len: usize) -> (usize, usize) {
    if len == 0 {
        return (0, 0);
    }
    let start = strip_offset.min(len.saturating_sub(1));
    let end = (start + FILMSTRIP_VISIBLE).min(len);
    (start, end)
}

pub(crate) fn in_visible_window(
    vis_pos: usize,
    cursor: usize,
    strip_offset: usize,
    len: usize,
) -> bool {
    if len == 0 {
        return false;
    }
    let cursor_start = cursor.saturating_sub(THUMB_PREFETCH_HALF);
    let cursor_end = (cursor + THUMB_PREFETCH_HALF + 1).min(len);
    let strip_start = strip_offset.min(len.saturating_sub(1));
    let strip_end = (strip_start + FILMSTRIP_VISIBLE).min(len);
    (vis_pos >= cursor_start && vis_pos < cursor_end)
        || (vis_pos >= strip_start && vis_pos < strip_end)
}

pub(crate) fn decode_remote_thumb(bytes: &[u8], max_edge: u32) -> Result<Raster, String> {
    if bytes.starts_with(&[0xff, 0xd8]) {
        return decode_jpeg_bytes(bytes, max_edge).map_err(|err| err.to_string());
    }
    let image = image::load_from_memory(bytes).map_err(|err| err.to_string())?;
    let fitted = if image.width().max(image.height()) > max_edge {
        image.thumbnail(max_edge, max_edge)
    } else {
        image
    };
    let rgba = fitted.to_rgba8();
    let (width, height) = rgba.dimensions();
    let mut bgra = Vec::with_capacity((width * height * 4) as usize);
    for pixel in rgba.pixels() {
        bgra.extend_from_slice(&[pixel[2], pixel[1], pixel[0], pixel[3]]);
    }
    Ok(Raster {
        width,
        height,
        bgra,
    })
}

pub(crate) fn raster_to_render_image(raster: Raster) -> Option<Arc<RenderImage>> {
    if raster.width == 0 || raster.height == 0 {
        return None;
    }
    let bgra = RgbaImage::from_raw(raster.width, raster.height, raster.bgra)?;
    Some(Arc::new(RenderImage::new(smallvec![Frame::new(bgra)])))
}
