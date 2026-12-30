use std::fs;
use std::io::Cursor;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Condvar, Mutex};
use std::time::Duration;

use image::codecs::jpeg::JpegEncoder;
use image::{ColorType, ImageEncoder};
use puddupic_core::decode_fit;

use crate::api::ApiClient;

const PREVIEW_MAX_EDGE: u32 = 2560;
const PREVIEW_QUALITY: u8 = 85;

pub(super) fn original_size(path: &Path, filename: &str) -> Result<u64, String> {
    fs::metadata(path)
        .map(|meta| meta.len())
        .map_err(|err| format!("Could not read {filename}: {err}"))
}

pub(super) fn upload_bytes(
    client: &ApiClient,
    filename: &str,
    content_type: &str,
    bytes: &[u8],
) -> Result<String, String> {
    let presign = client
        .presign(filename, content_type, bytes.len() as u64)
        .map_err(|err| err.message)?;
    client
        .put_bytes(&presign.upload_url, &presign.content_type, bytes)
        .map_err(|err| err.message)?;
    Ok(presign.key)
}

pub(super) fn upload_file(
    client: &ApiClient,
    filename: &str,
    content_type: &str,
    path: &Path,
    content_length: u64,
) -> Result<String, String> {
    let presign = client
        .presign(filename, content_type, content_length)
        .map_err(|err| err.message)?;
    client
        .put_file(
            &presign.upload_url,
            &presign.content_type,
            path,
            content_length,
        )
        .map_err(|err| err.message)?;
    Ok(presign.key)
}

pub(super) struct ByteBudget {
    used: Mutex<u64>,
    cv: Condvar,
    cap: u64,
}

pub(super) struct BytePermit<'a> {
    budget: &'a ByteBudget,
    bytes: u64,
}

impl Drop for BytePermit<'_> {
    fn drop(&mut self) {
        self.budget.release(self.bytes);
    }
}

impl ByteBudget {
    pub(super) fn new(cap: u64) -> Self {
        Self {
            used: Mutex::new(0),
            cv: Condvar::new(),
            cap,
        }
    }

    pub(super) fn acquire<'a>(
        &'a self,
        bytes: u64,
        cancel: &AtomicBool,
        first_error: &Mutex<Option<String>>,
    ) -> Option<BytePermit<'a>> {
        let charge = bytes.max(1);
        loop {
            if cancel.load(Ordering::Relaxed) {
                return None;
            }
            if first_error.lock().ok().is_some_and(|guard| guard.is_some()) {
                return None;
            }
            let mut used = self.used.lock().ok()?;
            if *used == 0 || used.saturating_add(charge) <= self.cap {
                *used = used.saturating_add(charge);
                return Some(BytePermit {
                    budget: self,
                    bytes: charge,
                });
            }
            let _ = self.cv.wait_timeout(used, Duration::from_millis(50)).ok()?;
        }
    }

    fn release(&self, bytes: u64) {
        if let Ok(mut used) = self.used.lock() {
            *used = used.saturating_sub(bytes);
            self.cv.notify_all();
        }
    }
}

pub(super) fn preview_filename(filename: &str) -> String {
    let stem = Path::new(filename)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or("preview");
    format!("{stem}_preview.jpg")
}

pub(super) fn encode_fitted_preview(path: &Path) -> Result<Vec<u8>, String> {
    let raster = decode_fit(path, PREVIEW_MAX_EDGE).map_err(|err| err.to_string())?;
    let mut rgb = Vec::with_capacity((raster.width * raster.height * 3) as usize);
    for pixel in raster.bgra.chunks_exact(4) {
        rgb.push(pixel[2]);
        rgb.push(pixel[1]);
        rgb.push(pixel[0]);
    }
    let mut out = Cursor::new(Vec::new());
    JpegEncoder::new_with_quality(&mut out, PREVIEW_QUALITY)
        .write_image(&rgb, raster.width, raster.height, ColorType::Rgb8.into())
        .map_err(|err| err.to_string())?;
    Ok(out.into_inner())
}
