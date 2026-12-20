use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct PhotoId(pub u32);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PhotoKind {
    Jpeg,
    Png,
    Raw,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum ViewFilter {
    #[default]
    Both,
    JpegOnly,
    RawOnly,
}

impl ViewFilter {
    pub fn matches(self, kind: PhotoKind) -> bool {
        match self {
            Self::Both => true,
            Self::JpegOnly => matches!(kind, PhotoKind::Jpeg | PhotoKind::Png),
            Self::RawOnly => kind == PhotoKind::Raw,
        }
    }

    pub fn label(self) -> &'static str {
        match self {
            Self::Both => "All",
            Self::JpegOnly => "JPG",
            Self::RawOnly => "RAW",
        }
    }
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

#[derive(Debug, Clone, Default)]
pub struct PhotoIndex {
    photos: Vec<PhotoMeta>,
    root: Option<PathBuf>,
    kept_count: usize,
    unrated_count: usize,
    pair_count: usize,
}

impl PhotoIndex {
    pub fn new() -> Self {
        Self {
            photos: Vec::new(),
            root: None,
            kept_count: 0,
            unrated_count: 0,
            pair_count: 0,
        }
    }

    pub fn from_photos(root: PathBuf, photos: Vec<PhotoMeta>) -> Self {
        let mut index = Self {
            photos,
            root: Some(root),
            kept_count: 0,
            unrated_count: 0,
            pair_count: 0,
        };
        index.recompute_counts();
        index
    }

    fn recompute_counts(&mut self) {
        self.kept_count = 0;
        self.unrated_count = 0;
        self.pair_count = 0;
        for meta in &self.photos {
            if meta.cull == Some(CullMark::Kept) {
                self.kept_count += 1;
            }
            if meta.rating.is_none() {
                self.unrated_count += 1;
            }
            if meta.pair.is_some() {
                self.pair_count += 1;
            }
        }
        self.pair_count /= 2;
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

    pub fn position_of(&self, id: PhotoId) -> Option<usize> {
        self.photos.binary_search_by_key(&id.0, |m| m.id.0).ok()
    }

    pub fn get(&self, id: PhotoId) -> Option<&PhotoMeta> {
        self.position_of(id).and_then(|i| self.photos.get(i))
    }

    pub fn get_mut(&mut self, id: PhotoId) -> Option<&mut PhotoMeta> {
        self.position_of(id).and_then(|i| self.photos.get_mut(i))
    }

    pub fn get_index(&self, index: usize) -> Option<&PhotoMeta> {
        self.photos.get(index)
    }

    pub fn get_index_mut(&mut self, index: usize) -> Option<&mut PhotoMeta> {
        self.photos.get_mut(index)
    }

    pub fn set_rating(&mut self, id: PhotoId, rating: Option<u8>) {
        if let Some(meta) = self.get_mut(id) {
            let was_unrated = meta.rating.is_none();
            meta.rating = rating;
            meta.rating_loaded = true;
            match (was_unrated, rating.is_none()) {
                (true, false) => self.unrated_count = self.unrated_count.saturating_sub(1),
                (false, true) => self.unrated_count += 1,
                _ => {}
            }
        }
    }

    pub fn set_cull(&mut self, id: PhotoId, cull: Option<CullMark>) {
        if let Some(meta) = self.get_mut(id) {
            let was_kept = meta.cull == Some(CullMark::Kept);
            meta.cull = cull;
            let is_kept = meta.cull == Some(CullMark::Kept);
            match (was_kept, is_kept) {
                (false, true) => self.kept_count += 1,
                (true, false) => self.kept_count = self.kept_count.saturating_sub(1),
                _ => {}
            }
        }
    }

    pub fn toggle_keep(&mut self, id: PhotoId) -> Option<CullMark> {
        let current = self.get(id)?.cull;
        let next = if current == Some(CullMark::Kept) {
            None
        } else {
            Some(CullMark::Kept)
        };
        self.set_cull(id, next);
        next
    }

    pub fn kept_count(&self) -> usize {
        self.kept_count
    }

    pub fn unrated_count(&self) -> usize {
        self.unrated_count
    }

    pub fn kept_jobs(&self) -> Vec<(PhotoId, PathBuf)> {
        self.kept_jobs_with_pairs(false)
    }

    pub fn kept_jobs_with_pairs(&self, include_pairs: bool) -> Vec<(PhotoId, PathBuf)> {
        let mut seen = HashSet::new();
        let mut jobs = Vec::new();
        for meta in &self.photos {
            if meta.cull == Some(CullMark::Kept) {
                if seen.insert(meta.id) {
                    jobs.push((meta.id, meta.path.clone()));
                }
                if include_pairs {
                    if let Some(sib_id) = meta.pair {
                        if seen.insert(sib_id) {
                            if let Some(sib) = self.get(sib_id) {
                                jobs.push((sib.id, sib.path.clone()));
                            }
                        }
                    }
                }
            }
        }
        jobs
    }

    pub fn counts_by_kind(&self) -> (usize, usize, usize) {
        let mut raster = 0usize;
        let mut raw = 0usize;
        for m in &self.photos {
            match m.kind {
                PhotoKind::Jpeg | PhotoKind::Png => raster += 1,
                PhotoKind::Raw => raw += 1,
            }
        }
        (self.photos.len(), raster, raw)
    }

    pub fn pair_count(&self) -> usize {
        self.pair_count
    }

    pub fn clear_cull_marks(&mut self) {
        for meta in &mut self.photos {
            meta.cull = None;
        }
        self.kept_count = 0;
    }

    pub fn remove_ids(&mut self, ids: &[PhotoId]) {
        if ids.is_empty() {
            return;
        }
        let drop_set: HashSet<PhotoId> = ids.iter().copied().collect();
        self.photos.retain(|m| !drop_set.contains(&m.id));
        for meta in &mut self.photos {
            if let Some(pair_id) = meta.pair {
                if drop_set.contains(&pair_id) {
                    meta.pair = None;
                }
            }
        }
        self.recompute_counts();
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
