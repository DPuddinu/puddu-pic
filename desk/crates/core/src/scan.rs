use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use crate::index::{PhotoId, PhotoIndex, PhotoKind, PhotoMeta};

pub fn scan_dir(root: &Path) -> io::Result<PhotoIndex> {
    let mut photos = Vec::new();
    let mut entries: Vec<PathBuf> = fs::read_dir(root)?
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| path.is_file())
        .filter(|path| classify(path).is_some())
        .collect();

    entries.sort_by(|a, b| {
        a.file_name()
            .unwrap_or_default()
            .cmp(b.file_name().unwrap_or_default())
    });

    for path in entries {
        let kind = match classify(&path) {
            Some(kind) => kind,
            None => continue,
        };
        let meta = fs::metadata(&path)?;
        let id = PhotoId(photos.len() as u32);
        photos.push(PhotoMeta {
            id,
            path,
            kind,
            mtime: meta.modified().ok(),
            size: meta.len(),
            rating: None,
            rating_loaded: false,
            cull: None,
            pair: None,
        });
    }

    Ok(PhotoIndex::from_photos(root.to_path_buf(), photos))
}

fn classify(path: &Path) -> Option<PhotoKind> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" => Some(PhotoKind::Jpeg),
        "png" => Some(PhotoKind::Png),
        _ => None,
    }
}
