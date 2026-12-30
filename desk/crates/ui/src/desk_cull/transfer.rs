use std::collections::HashSet;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::time::Duration;

use gpui::{Context, prelude::*};
use puddupic_core::{PhotoId, copy_many, move_many};

use crate::DeskRoot;
use crate::state::CullRunState;

impl DeskRoot {
    pub(crate) fn refine_cull_pass(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .cull
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        let kept_ids: HashSet<PhotoId> = self
            .state
            .index
            .kept_jobs()
            .into_iter()
            .map(|(id, _)| id)
            .collect();
        if let Some(session) = self.state.cull.as_mut() {
            session.pass += 1;
            if !kept_ids.is_empty() {
                session.pool = Some(kept_ids);
            }
        }
        self.state.cursor = 0;
        self.state.strip_offset = 0;
        self.state.rebuild_visible();
        self.state.status = format!(
            "Pass {} · {} photos",
            self.state.cull.as_ref().map_or(1, |c| c.pass),
            self.state.visible.len()
        )
        .into();
        self.refresh_media(cx);
        self.persist_selection(cx);
        cx.notify();
    }

    pub(crate) fn reset_cull_pool(&mut self, cx: &mut Context<Self>) {
        if self
            .state
            .cull
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        let current_meta = self
            .state
            .visible_meta(self.state.cursor)
            .map(|m| (m.id, m.pair));
        if let Some(session) = self.state.cull.as_mut() {
            session.pool = None;
        }
        self.state.rebuild_visible();
        if let Some((cur_id, pair_id)) = current_meta {
            if let Some(pos) = self.state.visible_pos_of(cur_id) {
                self.state.cursor = pos;
            } else if let Some(sib_id) = pair_id
                && let Some(pos) = self.state.visible_pos_of(sib_id)
            {
                self.state.cursor = pos;
            }
        }
        self.ensure_cursor_in_strip();
        self.refresh_media(cx);
        cx.notify();
    }

    pub(crate) fn start_cull_transfer(&mut self, is_move: bool, cx: &mut Context<Self>) {
        if self
            .state
            .cull
            .as_ref()
            .is_some_and(|c| c.running.is_some())
        {
            return;
        }
        let Some(dest_dir) = self.state.cull.as_ref().map(|c| c.dest_dir.clone()) else {
            return;
        };
        let jobs = self.state.index.kept_jobs_with_pairs(self.state.pair_sync);
        if jobs.is_empty() {
            self.state.status = "No kept photos (Space to mark)".into();
            cx.notify();
            return;
        }

        let total = jobs.len();
        let done = Arc::new(AtomicUsize::new(0));
        let cancel = Arc::new(AtomicBool::new(false));
        let folder_gen = self.state.folder_gen;

        if let Some(session) = self.state.cull.as_mut() {
            session.running = Some(CullRunState {
                is_move,
                done: Arc::clone(&done),
                total,
                cancel: Arc::clone(&cancel),
            });
        }
        let verb = if is_move { "Moving" } else { "Copying" };
        self.state.status = format!("{verb} 0/{total}…").into();
        cx.notify();

        Self::spawn_cull_poll(Arc::clone(&done), folder_gen, cx);
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let on_progress = |p: puddupic_core::CullProgress| {
                        done.store(p.done, Ordering::Relaxed);
                    };
                    if is_move {
                        move_many(jobs, &dest_dir, &cancel, on_progress)
                    } else {
                        copy_many(jobs, &dest_dir, &cancel, on_progress)
                    }
                })
                .await;
            this.update(cx, |this, cx| {
                this.finish_cull_transfer(folder_gen, is_move, result, cx);
            })
            .ok();
        })
        .detach();
    }

    fn spawn_cull_poll(done_poll: Arc<AtomicUsize>, folder_gen: u64, cx: &mut Context<Self>) {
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
                        let Some(run) = this.state.cull.as_ref().and_then(|c| c.running.as_ref())
                        else {
                            return false;
                        };
                        let d = done_poll.load(Ordering::Relaxed);
                        let verb = if run.is_move { "Moving" } else { "Copying" };
                        this.state.status = format!("{verb} {d}/{}…", run.total).into();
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

    fn finish_cull_transfer(
        &mut self,
        folder_gen: u64,
        is_move: bool,
        result: std::io::Result<puddupic_core::CullOutcome>,
        cx: &mut Context<Self>,
    ) {
        if self.state.folder_gen != folder_gen {
            return;
        }
        if let Some(session) = self.state.cull.as_mut() {
            session.running = None;
        }
        match result {
            Ok(outcome) => {
                if is_move && !outcome.succeeded_ids.is_empty() {
                    self.apply_moved_cull_ids(&outcome.succeeded_ids, cx);
                }
                self.state.status = format_cull_outcome(is_move, &outcome).into();
            }
            Err(err) => {
                self.state.status = format!("Transfer failed: {err}").into();
            }
        }
        cx.notify();
    }

    fn apply_moved_cull_ids(&mut self, moved_ids: &[PhotoId], cx: &mut Context<Self>) {
        for id in moved_ids {
            if let Some(img) = self.state.thumbs.remove(id) {
                self.state.pending_drops.push(img);
            }
            if let Some(img) = self.state.previews.remove(id) {
                self.state.pending_drops.push(img);
            }
        }
        if let Some(pool) = self.state.cull.as_mut().and_then(|c| c.pool.as_mut()) {
            for id in moved_ids {
                pool.remove(id);
            }
        }
        self.state.index.remove_ids(moved_ids);
        self.state.rebuild_visible();
        self.persist_selection(cx);
        self.refresh_media(cx);
    }

    pub(crate) fn cancel_cull_transfer(&mut self, cx: &mut Context<Self>) {
        if let Some(run) = self.state.cull.as_ref().and_then(|c| c.running.as_ref()) {
            run.cancel.store(true, Ordering::Relaxed);
            self.state.status = "Cancelling…".into();
            cx.notify();
        }
    }
}

fn format_cull_outcome(is_move: bool, outcome: &puddupic_core::CullOutcome) -> String {
    let count = outcome.succeeded_ids.len();
    let err_count = outcome.errors.len();
    let verb = if is_move { "Moved" } else { "Copied" };
    if outcome.cancelled {
        format!("{verb} {count} (cancelled)")
    } else if err_count > 0 {
        format!("{verb} {count}, {err_count} errors")
    } else {
        format!("{verb} {count} photos")
    }
}
