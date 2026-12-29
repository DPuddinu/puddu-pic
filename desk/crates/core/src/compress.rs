use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{self, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex, OnceLock};

use image::codecs::jpeg::JpegEncoder;
use image::{ColorType, ImageEncoder};
use rayon::{ThreadPool, ThreadPoolBuilder};

use crate::decode::decode_rgb_fit;

const COMPRESS_WORKERS_MIN: usize = 2;

static COMPRESS_POOL: OnceLock<ThreadPool> = OnceLock::new();

fn compress_worker_count() -> usize {
    std::thread::available_parallelism()
        .map(|n| n.get().max(COMPRESS_WORKERS_MIN))
        .unwrap_or(COMPRESS_WORKERS_MIN)
}

fn compress_pool() -> io::Result<&'static ThreadPool> {
    if let Some(pool) = COMPRESS_POOL.get() {
        return Ok(pool);
    }
    let pool = ThreadPoolBuilder::new()
        .num_threads(compress_worker_count())
        .build()
        .map_err(|err| io::Error::new(io::ErrorKind::Other, err))?;
    Ok(COMPRESS_POOL.get_or_init(|| pool))
}

#[derive(Debug, Clone)]
pub struct CompressOptions {
    pub quality: u8,
    pub max_long_edge: u32,
    pub dest_dir: PathBuf,
}

#[derive(Debug, Clone)]
pub struct CompressProgress {
    pub done: usize,
    pub total: usize,
    pub bytes_out: u64,
    pub current: PathBuf,
    pub errors: usize,
    pub cancelled: bool,
}

#[derive(Debug, Default)]
pub struct CompressOutcome {
    pub succeeded: usize,
    pub bytes_in: u64,
    pub bytes_out: u64,
    pub errors: Vec<(PathBuf, String)>,
    pub cancelled: bool,
}

pub fn default_compressed_dir(source_root: &Path) -> PathBuf {
    let folder_name = source_root
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| "photos".to_string());
    match source_root.parent() {
        Some(parent) => parent.join(format!("{folder_name}_compressed")),
        None => source_root.join("compressed"),
    }
}

pub fn compress_many(
    jobs: Vec<PathBuf>,
    opts: &CompressOptions,
    cancel: &AtomicBool,
    on_progress: impl Fn(CompressProgress) + Send + Sync,
) -> io::Result<CompressOutcome> {
    fs::create_dir_all(&opts.dest_dir)?;
    let total = jobs.len();
    if total == 0 {
        return Ok(CompressOutcome::default());
    }

    let pool = compress_pool()?;
    let workers = compress_worker_count().min(total);

    let quality = opts.quality.clamp(1, 100);
    let max_long_edge = opts.max_long_edge;
    let dest_dir = &opts.dest_dir;
    let reserved = Arc::new(Mutex::new(snapshot_dest_names(dest_dir)?));
    let outcome = Arc::new(Mutex::new(CompressOutcome::default()));
    let done_count = Arc::new(AtomicUsize::new(0));
    let err_count = Arc::new(AtomicUsize::new(0));
    let bytes_out_total = Arc::new(AtomicU64::new(0));
    let next_idx = Arc::new(AtomicUsize::new(0));
    let jobs = Arc::new(jobs);

    pool.scope(|s| {
        for _ in 0..workers {
            let jobs = Arc::clone(&jobs);
            let reserved = Arc::clone(&reserved);
            let outcome = Arc::clone(&outcome);
            let done_count = Arc::clone(&done_count);
            let err_count = Arc::clone(&err_count);
            let bytes_out_total = Arc::clone(&bytes_out_total);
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
                    let src = &jobs[idx];
                    match compress_one(src, dest_dir, quality, max_long_edge, &reserved) {
                        Ok((b_in, b_out)) => {
                            bytes_out_total.fetch_add(b_out, Ordering::Relaxed);
                            if let Ok(mut guard) = outcome.lock() {
                                guard.succeeded += 1;
                                guard.bytes_in += b_in;
                                guard.bytes_out += b_out;
                            }
                        }
                        Err(err) => {
                            err_count.fetch_add(1, Ordering::Relaxed);
                            if let Ok(mut guard) = outcome.lock() {
                                guard.errors.push((src.clone(), err.to_string()));
                            }
                        }
                    }
                    let done = done_count.fetch_add(1, Ordering::Relaxed) + 1;
                    on_progress(CompressProgress {
                        done,
                        total,
                        bytes_out: bytes_out_total.load(Ordering::Relaxed),
                        current: src.clone(),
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
            CompressOutcome {
                succeeded: guard.succeeded,
                bytes_in: guard.bytes_in,
                bytes_out: guard.bytes_out,
                errors: guard.errors.clone(),
                cancelled: guard.cancelled,
            }
        });
    result.cancelled = cancel.load(Ordering::Relaxed);
    Ok(result)
}

fn compress_one(
    src: &Path,
    dest_dir: &Path,
    quality: u8,
    max_long_edge: u32,
    reserved: &Mutex<HashSet<PathBuf>>,
) -> io::Result<(u64, u64)> {
    let bytes_in = fs::metadata(src)?.len();
    let (w, h, rgb) = decode_rgb_fit(src, max_long_edge)?;
    let dest = reserve_unique_jpg_dest(src, dest_dir, reserved)?;
    let tmp = temp_path(&dest);

    let write_res = (|| -> io::Result<()> {
        let file = File::create(&tmp)?;
        let mut writer = BufWriter::with_capacity(64 * 1024, file);
        JpegEncoder::new_with_quality(&mut writer, quality)
            .write_image(&rgb, w, h, ColorType::Rgb8.into())
            .map_err(|err| io::Error::new(io::ErrorKind::Other, err))?;
        writer.flush()?;
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp);
        return Err(err);
    }

    if let Err(err) = fs::rename(&tmp, &dest) {
        let _ = fs::remove_file(&tmp);
        return Err(err);
    }

    let bytes_out = fs::metadata(&dest).map(|m| m.len()).unwrap_or(0);
    Ok((bytes_in, bytes_out))
}

fn reserve_unique_jpg_dest(
    src: &Path,
    dest_dir: &Path,
    reserved: &Mutex<HashSet<PathBuf>>,
) -> io::Result<PathBuf> {
    let stem = src
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "missing file stem"))?;

    let mut guard = reserved
        .lock()
        .map_err(|_| io::Error::new(io::ErrorKind::Other, "lock poisoned"))?;

    let mut candidate = dest_dir.join(format!("{stem}.jpg"));
    let mut suffix = 1usize;
    loop {
        if guard.contains(&candidate) {
            candidate = dest_dir.join(format!("{stem}_{suffix}.jpg"));
            suffix += 1;
            continue;
        }
        if candidate.exists() {
            guard.insert(candidate);
            candidate = dest_dir.join(format!("{stem}_{suffix}.jpg"));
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

fn temp_path(dest: &Path) -> PathBuf {
    let mut tmp = dest.as_os_str().to_os_string();
    tmp.push(".puddu-tmp");
    PathBuf::from(tmp)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compress_many_resizes_and_resolves_collisions() {
        let base = std::env::temp_dir().join("puddupic-compress-test");
        let _ = fs::remove_dir_all(&base);
        let src_dir = base.join("src");
        let dst_dir = base.join("dst");
        fs::create_dir_all(&src_dir).unwrap();
        fs::create_dir_all(&dst_dir).unwrap();

        let src = src_dir.join("photo.jpg");
        let pixels = vec![120u8; 800 * 400 * 3];
        let mut jpeg = Vec::new();
        JpegEncoder::new_with_quality(&mut jpeg, 95)
            .write_image(&pixels, 800, 400, ColorType::Rgb8.into())
            .unwrap();
        fs::write(&src, &jpeg).unwrap();
        fs::write(dst_dir.join("photo.jpg"), b"existing").unwrap();

        let opts = CompressOptions {
            quality: 80,
            max_long_edge: 400,
            dest_dir: dst_dir.clone(),
        };
        let cancel = AtomicBool::new(false);
        let out = compress_many(vec![src.clone()], &opts, &cancel, |_| {}).unwrap();

        assert_eq!(out.succeeded, 1);
        assert!(out.errors.is_empty());
        let out_path = dst_dir.join("photo_1.jpg");
        assert!(out_path.exists());
        let (w, h, _) = decode_rgb_fit(&out_path, 0).unwrap();
        assert_eq!((w, h), (400, 200));
        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn compress_many_honors_cancel() {
        let base = std::env::temp_dir().join("puddupic-compress-cancel-test");
        let _ = fs::remove_dir_all(&base);
        let src_dir = base.join("src");
        let dst_dir = base.join("dst");
        fs::create_dir_all(&src_dir).unwrap();

        let src = src_dir.join("photo.jpg");
        fs::write(&src, b"not-even-read").unwrap();
        let opts = CompressOptions {
            quality: 80,
            max_long_edge: 400,
            dest_dir: dst_dir.clone(),
        };
        let cancel = AtomicBool::new(true);
        let out = compress_many(vec![src], &opts, &cancel, |_| {}).unwrap();
        assert!(out.cancelled);
        assert_eq!(out.succeeded, 0);
        let _ = fs::remove_dir_all(&base);
    }
}
