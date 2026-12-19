use std::fs;
use std::io::Cursor;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use image::codecs::jpeg::JpegEncoder;
use image::{ColorType, ImageEncoder};
use puddupic_core::{PhotoKind, decode_fit};

use crate::api::{ApiClient, login_with_env};
use crate::gallery_name::{
    content_type_for_filename, is_duplicate_gallery_name, validate_gallery_name,
};

pub const MAX_UPLOAD_BYTES: u64 = 200 * 1024 * 1024;
const RAW_PREVIEW_MAX_EDGE: u32 = 2048;
const RAW_PREVIEW_QUALITY: u8 = 85;

#[derive(Debug, Clone)]
pub struct KeptPhoto {
    pub path: PathBuf,
    pub kind: PhotoKind,
    pub rating: Option<u8>,
}

#[derive(Debug, Clone, Default)]
pub struct UploadProgress {
    pub done: usize,
    pub total: usize,
    pub current_filename: String,
    pub finished: bool,
    pub gallery_name: String,
}

impl UploadProgress {
    pub fn new(total: usize, gallery_name: String) -> Self {
        Self {
            done: 0,
            total,
            current_filename: String::new(),
            finished: false,
            gallery_name,
        }
    }

    pub fn fraction(&self) -> f32 {
        if self.total == 0 {
            0.0
        } else {
            (self.done as f32 / self.total as f32).clamp(0.0, 1.0)
        }
    }

    pub fn label(&self) -> String {
        if self.finished {
            format!(
                "Uploaded {}/{} to {}",
                self.done, self.total, self.gallery_name
            )
        } else if self.current_filename.is_empty() {
            format!("{}/{}", self.done, self.total)
        } else {
            format!("{}/{} · {}", self.done, self.total, self.current_filename)
        }
    }
}

#[derive(Debug, Clone)]
pub enum UploadOutcome {
    DuplicateName,
    Failed(String),
    PreviewWarning(String),
    Succeeded {
        uploaded: usize,
        gallery_name: String,
    },
}

pub fn publish_kept_photos(
    client: &mut ApiClient,
    gallery_name: &str,
    photos: &[KeptPhoto],
    progress: &Arc<Mutex<UploadProgress>>,
    cancel: &AtomicBool,
    preview_warning: &Arc<Mutex<Option<String>>>,
) -> UploadOutcome {
    let name = match validate_gallery_name(gallery_name) {
        Ok(name) => name,
        Err(err) => return UploadOutcome::Failed(err.message().to_string()),
    };
    if photos.is_empty() {
        return UploadOutcome::Failed(crate::gallery_name::NOTHING_TO_UPLOAD_ERROR.to_string());
    }
    if let Err(err) = login_with_env(client) {
        return UploadOutcome::Failed(err.message);
    }
    let galleries = match client.list_galleries() {
        Ok(galleries) => galleries,
        Err(err) => return UploadOutcome::Failed(err.message),
    };
    if is_duplicate_gallery_name(&name, galleries.iter().map(|gallery| gallery.name.as_str())) {
        return UploadOutcome::DuplicateName;
    }
    let gallery = match client.create_gallery(&name) {
        Ok(gallery) => gallery,
        Err(err) if err.is_conflict() => return UploadOutcome::DuplicateName,
        Err(err) => return UploadOutcome::Failed(err.message),
    };

    upload_photos_to_gallery(
        client,
        &gallery.id,
        &name,
        photos,
        progress,
        cancel,
        preview_warning,
    )
}

pub fn append_photos_to_gallery(
    client: &mut ApiClient,
    gallery_id: &str,
    gallery_name: &str,
    photos: &[KeptPhoto],
    progress: &Arc<Mutex<UploadProgress>>,
    cancel: &AtomicBool,
    preview_warning: &Arc<Mutex<Option<String>>>,
) -> UploadOutcome {
    if photos.is_empty() {
        return UploadOutcome::Failed("No photos selected".to_string());
    }
    if let Err(err) = login_with_env(client) {
        return UploadOutcome::Failed(err.message);
    }
    upload_photos_to_gallery(
        client,
        gallery_id,
        gallery_name,
        photos,
        progress,
        cancel,
        preview_warning,
    )
}

fn upload_photos_to_gallery(
    client: &ApiClient,
    gallery_id: &str,
    gallery_name: &str,
    photos: &[KeptPhoto],
    progress: &Arc<Mutex<UploadProgress>>,
    cancel: &AtomicBool,
    preview_warning: &Arc<Mutex<Option<String>>>,
) -> UploadOutcome {
    if let Ok(mut guard) = progress.lock() {
        *guard = UploadProgress::new(photos.len(), gallery_name.to_string());
    }

    for (index, photo) in photos.iter().enumerate() {
        if cancel.load(Ordering::Relaxed) {
            return UploadOutcome::Failed("Upload cancelled".to_string());
        }
        let filename = photo
            .path
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_else(|| format!("photo-{index}"));
        if let Ok(mut guard) = progress.lock() {
            guard.current_filename = filename.clone();
            guard.done = index;
        }
        if let Err(err) = upload_one(client, gallery_id, photo, &filename, preview_warning) {
            return UploadOutcome::Failed(err);
        }
        if let Ok(mut guard) = progress.lock() {
            guard.done = index + 1;
        }
    }

    if let Ok(mut guard) = progress.lock() {
        guard.finished = true;
        guard.current_filename.clear();
        guard.done = photos.len();
    }
    if let Ok(guard) = preview_warning.lock() {
        if let Some(message) = guard.clone() {
            return UploadOutcome::PreviewWarning(message);
        }
    }
    UploadOutcome::Succeeded {
        uploaded: photos.len(),
        gallery_name: gallery_name.to_string(),
    }
}

fn upload_one(
    client: &ApiClient,
    gallery_id: &str,
    photo: &KeptPhoto,
    filename: &str,
    preview_warning: &Arc<Mutex<Option<String>>>,
) -> Result<(), String> {
    let bytes = fs::read(&photo.path).map_err(|err| format!("Could not read {filename}: {err}"))?;
    if bytes.is_empty() || bytes.len() as u64 > MAX_UPLOAD_BYTES {
        return Err(format!("{filename} is empty or larger than 200 MiB"));
    }
    let content_type = content_type_for_filename(filename)
        .ok_or_else(|| format!("{filename} has an unsupported file type"))?;
    let source_kind = match photo.kind {
        PhotoKind::Raw => "raw",
        PhotoKind::Jpeg | PhotoKind::Png => "raster",
    };

    let mut preview_key = None;
    if photo.kind == PhotoKind::Raw {
        match encode_raw_preview(&photo.path) {
            Ok(preview_bytes) => {
                let preview_name = preview_filename(filename);
                match upload_bytes(client, &preview_name, "image/jpeg", &preview_bytes) {
                    Ok(key) => preview_key = Some(key),
                    Err(err) => {
                        if let Ok(mut guard) = preview_warning.lock() {
                            *guard = Some(format!("Preview upload failed for {filename}: {err}"));
                        }
                    }
                }
            }
            Err(err) => {
                if let Ok(mut guard) = preview_warning.lock() {
                    *guard = Some(format!("Preview failed for {filename}: {err}"));
                }
            }
        }
    }

    let key = upload_bytes(client, filename, content_type, &bytes)?;
    let registered = client
        .register_photo(
            gallery_id,
            &key,
            filename,
            source_kind,
            preview_key.as_deref(),
            photo.rating,
        )
        .map_err(|err| err.message)?;
    if registered.id.is_empty() || registered.gallery_id.is_empty() {
        return Err(format!(
            "Registering {filename} returned an incomplete photo"
        ));
    }
    let _ = registered.gallery_slug;
    Ok(())
}

fn upload_bytes(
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

fn preview_filename(filename: &str) -> String {
    let stem = Path::new(filename)
        .file_stem()
        .and_then(|stem| stem.to_str())
        .unwrap_or("preview");
    format!("{stem}_preview.jpg")
}

fn encode_raw_preview(path: &Path) -> Result<Vec<u8>, String> {
    let raster = decode_fit(path, RAW_PREVIEW_MAX_EDGE).map_err(|err| err.to_string())?;
    let mut rgb = Vec::with_capacity((raster.width * raster.height * 3) as usize);
    for pixel in raster.bgra.chunks_exact(4) {
        rgb.push(pixel[2]);
        rgb.push(pixel[1]);
        rgb.push(pixel[0]);
    }
    let mut out = Cursor::new(Vec::new());
    JpegEncoder::new_with_quality(&mut out, RAW_PREVIEW_QUALITY)
        .write_image(&rgb, raster.width, raster.height, ColorType::Rgb8.into())
        .map_err(|err| err.to_string())?;
    Ok(out.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn progress_accounting() {
        let start = UploadProgress::new(4, "Wedding".into());
        assert_eq!(start.done, 0);
        assert_eq!(start.total, 4);
        assert_eq!(start.fraction(), 0.0);
        assert_eq!(start.label(), "0/4");

        let mut mid = start.clone();
        mid.done = 2;
        mid.current_filename = "b.jpg".into();
        assert_eq!(mid.fraction(), 0.5);
        assert_eq!(mid.label(), "2/4 · b.jpg");

        let mut end = mid.clone();
        end.done = 4;
        end.finished = true;
        end.current_filename.clear();
        assert_eq!(end.fraction(), 1.0);
        assert_eq!(end.label(), "Uploaded 4/4 to Wedding");
    }
}
