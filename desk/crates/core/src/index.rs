use std::path::{Path, PathBuf};
use std::time::SystemTime;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct PhotoId(pub u32);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PhotoKind {
    Jpeg,
    Png,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CullMark {
    Kept,
    Rejected,
}

#[derive(Debug, Clone)]
pub struct PhotoMeta {
    pub id: PhotoId,
    pub path: PathBuf,
    pub kind: PhotoKind,
    pub mtime: Option<SystemTime>,
    pub size: u64,
    pub rating: Option<u8>,
    pub rating_loaded: bool,
    pub cull: Option<CullMark>,
    pub pair: Option<PhotoId>,
}

#[derive(Debug, Default)]
pub struct PhotoIndex {
    photos: Vec<PhotoMeta>,
    root: Option<PathBuf>,
}

impl PhotoIndex {
    pub fn new() -> Self {
        Self {
            photos: Vec::new(),
            root: None,
        }
    }

    pub fn from_photos(root: PathBuf, photos: Vec<PhotoMeta>) -> Self {
        Self {
            photos,
            root: Some(root),
        }
    }

    pub fn root(&self) -> Option<&Path> {
        self.root.as_deref()
    }

    pub fn len(&self) -> usize {
        self.photos.len()
    }

    pub fn is_empty(&self) -> bool {
        self.photos.is_empty()
    }

    pub fn get(&self, id: PhotoId) -> Option<&PhotoMeta> {
        self.photos.get(id.0 as usize)
    }

    pub fn get_index(&self, index: usize) -> Option<&PhotoMeta> {
        self.photos.get(index)
    }

    pub fn get_index_mut(&mut self, index: usize) -> Option<&mut PhotoMeta> {
        self.photos.get_mut(index)
    }

    pub fn set_rating(&mut self, id: PhotoId, rating: Option<u8>) {
        if let Some(meta) = self.photos.get_mut(id.0 as usize) {
            meta.rating = rating;
            meta.rating_loaded = true;
        }
    }

    pub fn set_cull(&mut self, id: PhotoId, cull: Option<CullMark>) {
        if let Some(meta) = self.photos.get_mut(id.0 as usize) {
            meta.cull = cull;
        }
    }

    pub fn next_unmarked_pair(&self, from: usize) -> Option<(usize, usize)> {
        let mut first = None;
        for idx in from..self.photos.len() {
            if self.photos[idx].cull.is_none() {
                if let Some(a) = first {
                    return Some((a, idx));
                }
                first = Some(idx);
            }
        }
        None
    }

    pub fn iter(&self) -> impl Iterator<Item = &PhotoMeta> {
        self.photos.iter()
    }

    pub fn folder_name(&self) -> Option<String> {
        self.root
            .as_ref()
            .and_then(|p| p.file_name())
            .map(|n| n.to_string_lossy().into_owned())
    }
}
