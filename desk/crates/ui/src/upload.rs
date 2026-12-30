#[cfg(test)]
mod tests;
mod transfer;

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use puddupic_core::{PhotoKind, read_rating};
use rayon::prelude::*;

use crate::api::{ApiClient, GalleryMode, login_with_env};
use crate::gallery_name::{
    content_type_for_filename, is_duplicate_gallery_name, validate_gallery_name,
};
use transfer::{
    ByteBudget, encode_fitted_preview, original_size, preview_filename, upload_bytes, upload_file,
};

pub const MAX_UPLOAD_BYTES: u64 = 200 * 1024 * 1024;
const MAX_IN_FLIGHT_UPLOAD_BYTES: u64 = MAX_UPLOAD_BYTES;
const UPLOAD_WORKERS: usize = 4;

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
    mode: GalleryMode,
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
    let gallery = match client.create_gallery(&name, mode) {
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

    let mut photos = photos.to_vec();
    photos.par_iter_mut().for_each(|photo| {
        if photo.rating.is_none() {
            photo.rating = read_rating(&photo.path).ok().flatten();
        }
    });

    let workers = UPLOAD_WORKERS.min(photos.len()).max(1);
    let next_idx = AtomicUsize::new(0);
    let done_count = AtomicUsize::new(0);
    let first_error = Mutex::new(None::<String>);
    let inflight = ByteBudget::new(MAX_IN_FLIGHT_UPLOAD_BYTES);
    let photos = photos.as_slice();

    std::thread::scope(|scope| {
        for _ in 0..workers {
            scope.spawn(|| {
                loop {
                    if cancel.load(Ordering::Relaxed) {
                        break;
                    }
                    if first_error.lock().ok().is_some_and(|guard| guard.is_some()) {
                        break;
                    }
                    let index = next_idx.fetch_add(1, Ordering::Relaxed);
                    if index >= photos.len() {
                        break;
                    }
                    let photo = &photos[index];
                    let filename = photo
                        .path
                        .file_name()
                        .map(|name| name.to_string_lossy().into_owned())
                        .unwrap_or_else(|| format!("photo-{index}"));
                    if let Ok(mut guard) = progress.lock() {
                        guard.current_filename = filename.clone();
                    }
                    let size = match original_size(&photo.path, &filename) {
                        Ok(size) => size,
                        Err(err) => {
                            if let Ok(mut guard) = first_error.lock() {
                                if guard.is_none() {
                                    *guard = Some(err);
                                }
                            }
                            break;
                        }
                    };
                    let Some(_permit) = inflight.acquire(size, cancel, &first_error) else {
                        break;
                    };
                    let uploaded =
                        upload_one(client, gallery_id, photo, &filename, size, preview_warning);
                    drop(_permit);
                    if let Err(err) = uploaded {
                        if let Ok(mut guard) = first_error.lock() {
                            if guard.is_none() {
                                *guard = Some(err);
                            }
                        }
                        break;
                    }
                    let done = done_count.fetch_add(1, Ordering::Relaxed) + 1;
                    if let Ok(mut guard) = progress.lock() {
                        guard.done = done;
                    }
                }
            });
        }
    });

    if cancel.load(Ordering::Relaxed) {
        return UploadOutcome::Failed("Upload cancelled".to_string());
    }
    if let Ok(guard) = first_error.lock() {
        if let Some(err) = guard.clone() {
            return UploadOutcome::Failed(err);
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
    size: u64,
    preview_warning: &Arc<Mutex<Option<String>>>,
) -> Result<(), String> {
    if size == 0 || size > MAX_UPLOAD_BYTES {
        return Err(format!("{filename} is empty or larger than 200 MiB"));
    }
    let content_type = content_type_for_filename(filename)
        .ok_or_else(|| format!("{filename} has an unsupported file type"))?;
    let source_kind = match photo.kind {
        PhotoKind::Raw => "raw",
        PhotoKind::Jpeg | PhotoKind::Png => "raster",
    };

    let mut preview_key = None;
    match encode_fitted_preview(&photo.path) {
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

    let key = upload_file(client, filename, content_type, &photo.path, size)?;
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
