use std::path::PathBuf;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::Duration;

use gpui::{Context, PathPromptOptions, prelude::*};
use puddupic_core::{
    CompressOptions, CompressProgress, CullMark, PhotoKind, compress_many, default_compressed_dir,
};

use crate::DeskRoot;
use crate::state::{CompressRunState, CompressSession};

impl DeskRoot {
    pub(crate) fn ensure_compress_session(&mut self) {
        if self.state.compress.is_some() {
            return;
        }
        let Some(root) = self.state.index.root() else {
            return;
        };
        let has_kept = self.state.index.kept_count() > 0;
        self.state.compress = Some(CompressSession {
            quality: 85,
            max_long_edge: 2048,
            kept_only: has_kept,
            dest_dir: default_compressed_dir(root),
            running: None,
        });
    }

    pub(crate) fn set_compress_quality(&mut self, quality: u8, cx: &mut Context<Self>) {
        if let Some(s) = self.state.compress.as_mut() {
            if s.running.is_none() {
                s.quality = quality;
                cx.notify();
            }
        }
    }

    pub(crate) fn set_compress_edge(&mut self, max_long_edge: u32, cx: &mut Context<Self>) {
        if let Some(s) = self.state.compress.as_mut() {
            if s.running.is_none() {
                s.max_long_edge = max_long_edge;
                cx.notify();
            }
        }
    }

    pub(crate) fn toggle_compress_kept_only(&mut self, cx: &mut Context<Self>) {
        if let Some(s) = self.state.compress.as_mut() {
            if s.running.is_none() {
                s.kept_only = !s.kept_only;
                cx.notify();
            }
        }
    }

    pub(crate) fn change_compress_dest(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .compress
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        self.prompt_paths(
            PathPromptOptions {
                files: false,
                directories: true,
                multiple: false,
                prompt: Some("Select Folder".into()),
            },
            cx,
            |this, paths, cx| {
                if this
                    .state
                    .compress
                    .as_ref()
                    .is_some_and(|c| c.running.is_some())
                {
                    return;
                }
                if let Some(path) = paths.into_iter().next()
                    && let Some(s) = this.state.compress.as_mut()
                {
                    s.dest_dir = path;
                    cx.notify();
                }
            },
        );
    }

    pub(crate) fn start_compress(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .compress
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        let Some((quality, max_long_edge, kept_only, dest_dir)) = self
            .state
            .compress
            .as_ref()
            .map(|c| (c.quality, c.max_long_edge, c.kept_only, c.dest_dir.clone()))
        else {
            return;
        };

        let jobs = self.collect_compress_jobs(kept_only);
        if jobs.is_empty() {
            self.state.status = "No JPEG/PNG files to compress".into();
            cx.notify();
            return;
        }

        let total = jobs.len();
        let done = Arc::new(AtomicUsize::new(0));
        let cancel = Arc::new(AtomicBool::new(false));
        let folder_gen = self.state.folder_gen;

        if let Some(s) = self.state.compress.as_mut() {
            s.running = Some(CompressRunState {
                done: Arc::clone(&done),
                total,
                cancel: Arc::clone(&cancel),
            });
        }
        self.state.status = format!("Compressing 0/{total}…").into();
        cx.notify();

        Self::spawn_compress_poll(Arc::clone(&done), folder_gen, cx);
        let opts = CompressOptions {
            quality,
            max_long_edge,
            dest_dir,
        };
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    compress_many(jobs, &opts, &cancel, |p: CompressProgress| {
                        done.store(p.done, Ordering::Relaxed);
                    })
                })
                .await;
            this.update(cx, |this, cx| {
                this.finish_compress_run(folder_gen, result, cx);
            })
            .ok();
        })
        .detach();
    }

    fn collect_compress_jobs(&self, kept_only: bool) -> Vec<PathBuf> {
        let use_kept = kept_only && self.state.index.kept_count() > 0;
        self.state
            .visible
            .iter()
            .filter_map(|&raw_idx| self.state.index.get_index(raw_idx))
            .filter(|m| matches!(m.kind, PhotoKind::Jpeg | PhotoKind::Png))
            .filter(|m| !use_kept || m.cull == Some(CullMark::Kept))
            .map(|m| m.path.clone())
            .collect()
    }

    fn spawn_compress_poll(
        done_poll: Arc<AtomicUsize>,
        folder_gen: u64,
        cx: &mut Context<Self>,
    ) {
        cx.spawn(async move |this, cx| {
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(60))
                    .await;
                let cont = this
                    .update(cx, |this, cx| {
                        if this.state.folder_gen != folder_gen {
                            return false;
                        }
                        let Some(run) = this
                            .state
                            .compress
                            .as_ref()
                            .and_then(|c| c.running.as_ref())
                        else {
                            return false;
                        };
                        let d = done_poll.load(Ordering::Relaxed);
                        this.state.status = format!("Compressing {d}/{}…", run.total).into();
                        cx.notify();
                        true
                    })
                    .unwrap_or(false);
                if !cont {
                    break;
                }
            }
        })
        .detach();
    }

    fn finish_compress_run(
        &mut self,
        folder_gen: u64,
        result: std::io::Result<puddupic_core::CompressOutcome>,
        cx: &mut Context<Self>,
    ) {
        if self.state.folder_gen != folder_gen {
            return;
        }
        if let Some(s) = self.state.compress.as_mut() {
            s.running = None;
        }
        self.state.status = match result {
            Ok(out) => format_compress_outcome(&out).into(),
            Err(err) => format!("Compress failed: {err}").into(),
        };
        cx.notify();
    }

    pub(crate) fn cancel_compress(&mut self, cx: &mut Context<Self>) {
        if let Some(run) = self
            .state
            .compress
            .as_ref()
            .and_then(|c| c.running.as_ref())
        {
            run.cancel.store(true, Ordering::Relaxed);
            self.state.status = "Cancelling…".into();
            cx.notify();
        }
    }
}

fn format_compress_outcome(out: &puddupic_core::CompressOutcome) -> String {
    let mb_in = out.bytes_in as f64 / (1024.0 * 1024.0);
    let mb_out = out.bytes_out as f64 / (1024.0 * 1024.0);
    if out.cancelled {
        format!("Compressed {} (cancelled)", out.succeeded)
    } else if !out.errors.is_empty() {
        format!(
            "Compressed {} ({} errors) · {:.1}→{:.1} MB",
            out.succeeded,
            out.errors.len(),
            mb_in,
            mb_out
        )
    } else {
        format!("Compressed {} · {:.1}→{:.1} MB", out.succeeded, mb_in, mb_out)
    }
}
