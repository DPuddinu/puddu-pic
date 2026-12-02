use std::fs;
use std::io;
use std::path::Path;

use crate::index::{PhotoId, PhotoIndex, PhotoKind, PhotoMeta};

pub fn scan_dir(root: &Path) -> io::Result<PhotoIndex> {
    let mut entries = Vec::new();
    for entry in fs::read_dir(root)? {
        let Ok(entry) = entry else {
            continue;
        };
        let path = entry.path();
        let Some(kind) = classify(&path) else {
            continue;
        };
        let Ok(ft) = entry.file_type() else {
            continue;
        };
        if !ft.is_file() {
            continue;
        }
        let Ok(meta) = entry.metadata() else {
            continue;
        };
        entries.push((path, kind, meta.modified().ok(), meta.len()));
    }

    entries.sort_by(|a, b| {
        a.0.file_name()
            .unwrap_or_default()
            .cmp(b.0.file_name().unwrap_or_default())
    });

    let photos = entries
        .into_iter()
        .enumerate()
        .map(|(idx, (path, kind, mtime, size))| PhotoMeta {
            id: PhotoId(idx as u32),
            path,
            kind,
            mtime,
            size,
            rating: None,
            rating_loaded: false,
            cull: None,
            pair: None,
        })
        .collect();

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
