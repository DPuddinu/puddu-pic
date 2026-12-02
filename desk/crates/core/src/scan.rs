use std::collections::HashMap;
use std::fs;
use std::io;
use std::path::Path;

use crate::index::{PhotoId, PhotoIndex, PhotoKind, PhotoMeta};

pub const RAW_EXTENSIONS: &[&str] = &[
    "cr2", "cr3", "nef", "nrw", "arw", "srf", "sr2", "dng", "raf", "orf", "rw2", "pef", "srw",
    "3fr", "fff", "iiq", "rwl", "x3f",
];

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

    let mut photos: Vec<PhotoMeta> = entries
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

    pair_by_stem(&mut photos);

    Ok(PhotoIndex::from_photos(root.to_path_buf(), photos))
}

/// Proposal A pairing: same basename (case-insensitive), same directory,
/// linking one JPEG/PNG with one RAW file.
fn pair_by_stem(photos: &mut [PhotoMeta]) {
    let mut by_stem: HashMap<String, (Option<usize>, Option<usize>)> =
        HashMap::with_capacity(photos.len());
    for (idx, meta) in photos.iter().enumerate() {
        let Some(stem) = meta
            .path
            .file_stem()
            .and_then(|s| s.to_str())
            .map(|s| s.to_ascii_lowercase())
        else {
            continue;
        };
        let slot = by_stem.entry(stem).or_insert((None, None));
        match meta.kind {
            PhotoKind::Jpeg | PhotoKind::Png => {
                if slot.0.is_none() {
                    slot.0 = Some(idx);
                }
            }
            PhotoKind::Raw => {
                if slot.1.is_none() {
                    slot.1 = Some(idx);
                }
            }
        }
    }
    for (_, (raster_idx, raw_idx)) in by_stem {
        if let (Some(a), Some(b)) = (raster_idx, raw_idx) {
            let id_a = photos[a].id;
            let id_b = photos[b].id;
            photos[a].pair = Some(id_b);
            photos[b].pair = Some(id_a);
        }
    }
}

pub fn classify(path: &Path) -> Option<PhotoKind> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    match ext.as_str() {
        "jpg" | "jpeg" => Some(PhotoKind::Jpeg),
        "png" => Some(PhotoKind::Png),
        other if RAW_EXTENSIONS.contains(&other) => Some(PhotoKind::Raw),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pairs_same_stem_jpeg_and_raw() {
        let base = std::env::temp_dir().join("puddupic-scan-pair-test");
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();
        fs::write(base.join("IMG_001.JPG"), b"jpg").unwrap();
        fs::write(base.join("IMG_001.CR3"), b"raw").unwrap();
        fs::write(base.join("IMG_002.ARW"), b"raw-only").unwrap();

        let index = scan_dir(&base).unwrap();
        assert_eq!(index.len(), 3);
        assert_eq!(index.pair_count(), 1);
        assert_eq!(index.counts_by_kind(), (3, 1, 2));

        let p0 = index.get_index(0).unwrap();
        let p1 = index.get_index(1).unwrap();
        let p2 = index.get_index(2).unwrap();
        assert_eq!(p0.pair, Some(p1.id));
        assert_eq!(p1.pair, Some(p0.id));
        assert_eq!(p2.pair, None);
        let _ = fs::remove_dir_all(&base);
    }
}
