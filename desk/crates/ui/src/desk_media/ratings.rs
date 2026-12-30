use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

use gpui::{Context, prelude::*};
use puddupic_core::{PhotoId, PhotoMeta, read_rating, write_rating};

use super::helpers::in_visible_window;
use crate::DeskRoot;
use crate::state::{AppState, MAX_RATING_WORKERS};

impl DeskRoot {
    pub(crate) fn prefetch_all_ratings(&mut self, cx: &mut Context<Self>) {
        self.state.rating_cancel.store(true, Ordering::Relaxed);
        self.state.ratings_gen = self.state.ratings_gen.wrapping_add(1);
        let ratings_gen = self.state.ratings_gen;
        let folder_gen = self.state.folder_gen;
        let cancel = Arc::new(AtomicBool::new(false));
        self.state.rating_cancel = Arc::clone(&cancel);
        let jobs = rating_prefetch_jobs(&self.state);
        if jobs.is_empty() {
            return;
        }
        cx.spawn(async move |this, cx| {
            let loaded = cx
                .background_spawn(async move { read_ratings_bounded(jobs, cancel) })
                .await;
            let _ = this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen || this.state.ratings_gen != ratings_gen {
                    return;
                }
                for (id, rating) in loaded {
                    if this
                        .state
                        .index
                        .get(id)
                        .is_some_and(|meta| !meta.rating_loaded)
                    {
                        this.state.index.set_rating(id, rating);
                    }
                }
                this.refilter_strip(cx);
                cx.notify();
            });
        })
        .detach();
    }

    pub(crate) fn rate_current(&mut self, stars: u8, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            return;
        }
        let folder_gen = self.state.folder_gen;
        let Some(&raw_idx) = self.state.visible.get(self.state.cursor) else {
            return;
        };
        let Some((id, path, kind, pair, next)) =
            self.state.index.get_index_mut(raw_idx).map(|meta| {
                let next = if meta.rating == Some(stars) {
                    None
                } else {
                    Some(stars)
                };
                meta.rating = next;
                meta.rating_loaded = true;
                (meta.id, meta.path.clone(), meta.kind, meta.pair, next)
            })
        else {
            return;
        };

        let mut writes = vec![(id, path, kind)];
        if self.state.pair_sync {
            if let Some(sib_id) = pair {
                if let Some(sib) = self.state.index.get_mut(sib_id) {
                    sib.rating = next;
                    sib.rating_loaded = true;
                    writes.push((sib.id, sib.path.clone(), sib.kind));
                }
            }
        }

        let mut tokens = Vec::with_capacity(writes.len());
        for (wid, wpath, wkind) in writes {
            let gen_entry = self.state.rate_gen.entry(wid).or_insert(0);
            *gen_entry += 1;
            tokens.push((wid, wpath, wkind, *gen_entry));
        }
        self.refilter_strip(cx);
        cx.notify();

        for (wid, wpath, wkind, generation) in tokens {
            cx.spawn(async move |this, cx| {
                let result = cx
                    .background_spawn(async move { write_rating(&wpath, wkind, next) })
                    .await;
                this.update(cx, |this, cx| {
                    if this.state.folder_gen != folder_gen {
                        return;
                    }
                    if this.state.rate_gen.get(&wid).copied() != Some(generation) {
                        return;
                    }
                    if let Err(err) = result {
                        this.state.status = format!("Rating save failed: {err}").into();
                        cx.notify();
                    }
                })
                .ok();
            })
            .detach();
        }
    }

    pub(crate) fn request_rating(&mut self, cx: &mut Context<Self>) {
        let folder_gen = self.state.folder_gen;
        let Some(meta) = self.state.visible_meta(self.state.cursor) else {
            return;
        };
        if meta.rating_loaded {
            return;
        }
        let id = meta.id;
        let path = meta.path.clone();
        cx.spawn(async move |this, cx| {
            let rating = cx.background_spawn(async move { read_rating(&path) }).await;
            this.update(cx, |this, cx| {
                if this.state.folder_gen != folder_gen {
                    return;
                }
                if this.state.index.get(id).is_some_and(|m| m.rating_loaded) {
                    return;
                }
                match rating {
                    Ok(value) => this.state.index.set_rating(id, value),
                    Err(_) => this.state.index.set_rating(id, None),
                }
                this.refilter_strip(cx);
                cx.notify();
            })
            .ok();
        })
        .detach();
    }
}

fn rating_prefetch_workers() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get().clamp(1, MAX_RATING_WORKERS))
        .unwrap_or(MAX_RATING_WORKERS)
}

fn rating_prefetch_jobs(state: &AppState) -> Vec<(PhotoId, PathBuf)> {
    let len = state.visible.len();
    let mut seen = HashSet::new();
    let mut jobs = Vec::new();
    let mut push = |meta: &PhotoMeta| {
        if !meta.rating_loaded && seen.insert(meta.id) {
            jobs.push((meta.id, meta.path.clone()));
        }
    };
    for vis_pos in 0..len {
        if in_visible_window(vis_pos, state.cursor, state.strip_offset, len) {
            if let Some(meta) = state.visible_meta(vis_pos) {
                push(meta);
            }
        }
    }
    for vis_pos in 0..len {
        if !in_visible_window(vis_pos, state.cursor, state.strip_offset, len) {
            if let Some(meta) = state.visible_meta(vis_pos) {
                push(meta);
            }
        }
    }
    for meta in state.index.iter() {
        push(meta);
    }
    jobs
}

fn read_ratings_bounded(
    jobs: Vec<(PhotoId, PathBuf)>,
    cancel: Arc<AtomicBool>,
) -> Vec<(PhotoId, Option<u8>)> {
    if jobs.is_empty() {
        return Vec::new();
    }
    let workers = rating_prefetch_workers().min(jobs.len()).max(1);
    let next = AtomicUsize::new(0);
    std::thread::scope(|scope| {
        let mut handles = Vec::with_capacity(workers);
        for _ in 0..workers {
            let jobs = &jobs;
            let next = &next;
            let cancel = &cancel;
            handles.push(scope.spawn(move || {
                let mut local = Vec::new();
                loop {
                    if cancel.load(Ordering::Relaxed) {
                        break;
                    }
                    let i = next.fetch_add(1, Ordering::Relaxed);
                    let Some((id, path)) = jobs.get(i) else {
                        break;
                    };
                    local.push((*id, read_rating(path).ok().flatten()));
                }
                local
            }));
        }
        let mut loaded = Vec::with_capacity(jobs.len());
        for handle in handles {
            if let Ok(part) = handle.join() {
                loaded.extend(part);
            }
        }
        loaded
    })
}
