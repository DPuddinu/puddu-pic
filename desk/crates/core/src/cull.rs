use std::collections::HashSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use rayon::{ThreadPool, ThreadPoolBuilder};

use crate::index::PhotoId;

const CULL_WORKERS_MIN: usize = 2;

static CULL_POOL: OnceLock<ThreadPool> = OnceLock::new();

fn cull_worker_count() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get().max(CULL_WORKERS_MIN))
        .unwrap_or(CULL_WORKERS_MIN)
}

fn cull_pool() -> io::Result<&'static ThreadPool> {
    if let Some(pool) = CULL_POOL.get() {
        return Ok(pool);
    }
    let pool = ThreadPoolBuilder::new()
        .num_threads(cull_worker_count())
        .build()
        .map_err(|err| io::Error::new(io::ErrorKind::Other, err))?;
    Ok(CULL_POOL.get_or_init(|| pool))
}

#[derive(Debug, Clone)]
pub struct CullProgress {
    pub done: usize,
    pub total: usize,
    pub current: PathBuf,
    pub succeeded: usize,
    pub errors: usize,
    pub cancelled: bool,
}

#[derive(Debug, Default)]
pub struct CullOutcome {
    pub succeeded_ids: Vec<PhotoId>,
    pub errors: Vec<(PhotoId, String)>,
    pub cancelled: bool,
}

pub fn default_selects_dir(source_root: &Path) -> PathBuf {
    let folder_name = source_root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "photos".to_string());
    source_root.join(format!("{folder_name}_selects"))
}

pub fn copy_many(
    jobs: Vec<(PhotoId, PathBuf)>,
    dest_dir: &Path,
    cancel: &AtomicBool,
    on_progress: impl Fn(CullProgress) + Send + Sync,
) -> io::Result<CullOutcome> {
    run_many(jobs, dest_dir, false, cancel, on_progress)
}

pub fn move_many(
    jobs: Vec<(PhotoId, PathBuf)>,
    dest_dir: &Path,
    cancel: &AtomicBool,
    on_progress: impl Fn(CullProgress) + Send + Sync,
) -> io::Result<CullOutcome> {
    run_many(jobs, dest_dir, true, cancel, on_progress)
}

fn run_many(
    jobs: Vec<(PhotoId, PathBuf)>,
    dest_dir: &Path,
    is_move: bool,
    cancel: &AtomicBool,
    on_progress: impl Fn(CullProgress) + Send + Sync,
) -> io::Result<CullOutcome> {
    fs::create_dir_all(dest_dir)?;
    let total = jobs.len();
    if total == 0 {
        return Ok(CullOutcome::default());
    }

    let pool = cull_pool()?;
    let workers = cull_worker_count().min(total);

    let reserved = Arc::new(Mutex::new(snapshot_dest_names(dest_dir)?));
    let outcome = Arc::new(Mutex::new(CullOutcome::default()));
    let done_count = Arc::new(AtomicUsize::new(0));
    let ok_count = Arc::new(AtomicUsize::new(0));
    let err_count = Arc::new(AtomicUsize::new(0));
    let next_idx = Arc::new(AtomicUsize::new(0));
    let jobs = Arc::new(jobs);

    pool.scope(|s| {
        for _ in 0..workers {
            let jobs = Arc::clone(&jobs);
            let reserved = Arc::clone(&reserved);
            let outcome = Arc::clone(&outcome);
            let done_count = Arc::clone(&done_count);
            let ok_count = Arc::clone(&ok_count);
            let err_count = Arc::clone(&err_count);
            let next_idx = Arc::clone(&next_idx);
            let on_progress = &on_progress;

            s.spawn(move |_| {
                loop {
                    if cancel.load(Ordering::Relaxed) {
                        break;
                    }
                    let idx = next_idx.fetch_add(1, Ordering::Relaxed);
                    if idx >= total {
                        break;
                    }
                    let (id, ref src) = jobs[idx];
                    let res = transfer_one(src, dest_dir, is_move, &reserved);
                    match res {
                        Ok(()) => {
                            ok_count.fetch_add(1, Ordering::Relaxed);
                            if let Ok(mut guard) = outcome.lock() {
                                guard.succeeded_ids.push(id);
                            }
                        }
                        Err(err) => {
                            err_count.fetch_add(1, Ordering::Relaxed);
                            if let Ok(mut guard) = outcome.lock() {
                                guard.errors.push((id, err.to_string()));
                            }
                        }
                    }
                    let done = done_count.fetch_add(1, Ordering::Relaxed) + 1;
                    on_progress(CullProgress {
                        done,
                        total,
                        current: src.clone(),
                        succeeded: ok_count.load(Ordering::Relaxed),
                        errors: err_count.load(Ordering::Relaxed),
                        cancelled: cancel.load(Ordering::Relaxed),
                    });
                }
            });
        }
    });

    let mut result = Arc::try_unwrap(outcome)
        .map(|m| m.into_inner().unwrap_or_default())
        .unwrap_or_else(|arc| {
            let guard = arc.lock().unwrap_or_else(|err| err.into_inner());
            CullOutcome {
                succeeded_ids: guard.succeeded_ids.clone(),
                errors: guard.errors.clone(),
                cancelled: guard.cancelled,
            }
        });
    result.cancelled = cancel.load(Ordering::Relaxed);
    Ok(result)
}

fn transfer_one(
    src: &Path,
    dest_dir: &Path,
    is_move: bool,
    reserved: &Mutex<HashSet<PathBuf>>,
) -> io::Result<()> {
    let dest = reserve_unique_dest(src, dest_dir, reserved)?;
    if is_move {
        if fs::rename(src, &dest).is_ok() {
            return Ok(());
        }
        let tmp = temp_dest_path(&dest);
        let src_len = fs::metadata(src)?.len();
        let copied = fs::copy(src, &tmp)?;
        if copied != src_len {
            let _ = fs::remove_file(&tmp);
            return Err(io::Error::new(
                io::ErrorKind::Other,
                "incomplete copy during move",
            ));
        }
        fs::rename(&tmp, &dest).inspect_err(|_| {
            let _ = fs::remove_file(&tmp);
        })?;
        fs::remove_file(src)?;
        Ok(())
    } else {
        fs::copy(src, &dest)?;
        Ok(())
    }
}

/// Collision policy: never overwrite an existing file; append `_1`, `_2`, ...
fn reserve_unique_dest(
    src: &Path,
    dest_dir: &Path,
    reserved: &Mutex<HashSet<PathBuf>>,
) -> io::Result<PathBuf> {
    let file_name = src
        .file_name()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "missing file name"))?;
    let stem = src.file_stem().and_then(|s| s.to_str()).unwrap_or("file");
    let ext = src.extension().and_then(|e| e.to_str());

    let mut guard = reserved
        .lock()
        .map_err(|_| io::Error::new(io::ErrorKind::Other, "lock poisoned"))?;

    let mut candidate = dest_dir.join(file_name);
    let mut suffix = 1usize;
    loop {
        if guard.contains(&candidate) {
            let next_name = match ext {
                Some(ext) if !ext.is_empty() => format!("{stem}_{suffix}.{ext}"),
                _ => format!("{stem}_{suffix}"),
            };
            candidate = dest_dir.join(next_name);
            suffix += 1;
            continue;
        }
        if candidate.exists() {
            guard.insert(candidate);
            let next_name = match ext {
                Some(ext) if !ext.is_empty() => format!("{stem}_{suffix}.{ext}"),
                _ => format!("{stem}_{suffix}"),
            };
            candidate = dest_dir.join(next_name);
            suffix += 1;
            continue;
        }
        guard.insert(candidate.clone());
        return Ok(candidate);
    }
}

fn snapshot_dest_names(dest_dir: &Path) -> io::Result<HashSet<PathBuf>> {
    let mut names = HashSet::new();
    match fs::read_dir(dest_dir) {
        Ok(entries) => {
            for entry in entries {
                let entry = entry?;
                names.insert(dest_dir.join(entry.file_name()));
            }
        }
        Err(err) if err.kind() == io::ErrorKind::NotFound => {}
        Err(err) => return Err(err),
    }
    Ok(names)
}

fn temp_dest_path(dest: &Path) -> PathBuf {
    let mut tmp = dest.as_os_str().to_os_string();
    tmp.push(".puddu-tmp");
    PathBuf::from(tmp)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_selects_dir_is_inside_source_root() {
        let root = PathBuf::from("tramonto");
        assert_eq!(
            default_selects_dir(&root),
            PathBuf::from("tramonto").join("tramonto_selects")
        );
    }

    #[test]
    fn copy_many_resolves_collisions_and_keeps_originals() {
        let base = std::env::temp_dir().join("puddupic-cull-copy-test");
        let _ = fs::remove_dir_all(&base);
        let src = base.join("src");
        let dst = base.join("dst");
        fs::create_dir_all(&src).unwrap();
        fs::create_dir_all(&dst).unwrap();

        let p1 = src.join("a.jpg");
        let p2 = src.join("b.jpg");
        fs::write(&p1, b"one").unwrap();
        fs::write(&p2, b"two").unwrap();
        // Pre-existing collision in dest
        fs::write(dst.join("a.jpg"), b"existing").unwrap();

        let cancel = AtomicBool::new(false);
        let out = copy_many(
            vec![(PhotoId(0), p1.clone()), (PhotoId(1), p2.clone())],
            &dst,
            &cancel,
            |_| {},
        )
        .unwrap();

        assert_eq!(out.succeeded_ids.len(), 2);
        assert!(out.errors.is_empty());
        assert!(p1.exists());
        assert!(p2.exists());
        assert_eq!(fs::read(dst.join("a.jpg")).unwrap(), b"existing");
        assert_eq!(fs::read(dst.join("a_1.jpg")).unwrap(), b"one");
        assert_eq!(fs::read(dst.join("b.jpg")).unwrap(), b"two");
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn move_many_removes_originals_and_honors_cancel() {
        let base = std::env::temp_dir().join("puddupic-cull-move-test");
        let _ = fs::remove_dir_all(&base);
        let src = base.join("src");
        let dst = base.join("dst");
        fs::create_dir_all(&src).unwrap();

        let p1 = src.join("one.jpg");
        let p2 = src.join("two.jpg");
        fs::write(&p1, b"111").unwrap();
        fs::write(&p2, b"222").unwrap();

        let cancel = AtomicBool::new(false);
        let out = move_many(
            vec![(PhotoId(0), p1.clone()), (PhotoId(1), p2.clone())],
            &dst,
            &cancel,
            |_| {},
        )
        .unwrap();

        assert_eq!(out.succeeded_ids.len(), 2);
        assert!(!p1.exists());
        assert!(!p2.exists());
        assert_eq!(fs::read(dst.join("one.jpg")).unwrap(), b"111");
        assert_eq!(fs::read(dst.join("two.jpg")).unwrap(), b"222");

        // Cancel before starting
        let p3 = src.join("three.jpg");
        fs::write(&p3, b"333").unwrap();
        cancel.store(true, Ordering::Relaxed);
        let cancelled = move_many(vec![(PhotoId(2), p3.clone())], &dst, &cancel, |_| {}).unwrap();
        assert!(cancelled.cancelled);
        assert!(p3.exists());
        let _ = fs::remove_dir_all(&base);
    }
}
