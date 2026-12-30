use std::sync::Arc;
use std::sync::atomic::Ordering;

use gpui::{Context, Window, div, prelude::*, rgb};
use puddupic_core::{CullMark, PhotoKind};

use crate::DeskRoot;
use crate::desk_media::visible_range;
use crate::state::{CompressSidebarInfo, CullSidebarInfo, GalleryUi, Mode, UploadSidebarInfo};
use crate::ui_galleries::gallery_stage;
use crate::ui_inspector::{InspectorProps, inspector};
use crate::ui_stage::{CompareStageProps, FilmstripThumb, compare_stage, stage};

impl DeskRoot {
    pub(super) fn build_gallery_and_upload_ui(
        &self,
        window: &Window,
    ) -> (GalleryUi, UploadSidebarInfo, bool) {
        let name_focused = self.gallery_name_focus.is_focused(window);
        let search_focused = self.gallery_search_focus.is_focused(window);
        let rename_focused = self.gallery_rename_focus.is_focused(window);
        let create_focused = self.gallery_create_focus.is_focused(window);
        let any_input_focused = name_focused || search_focused || rename_focused || create_focused;
        let upload_progress = self
            .state
            .upload_progress
            .as_ref()
            .and_then(|progress| progress.lock().ok().map(|guard| guard.clone()));
        let kept_count = self.state.index.kept_count();
        let gallery_ui = GalleryUi {
            galleries: Arc::clone(&self.state.galleries.galleries),
            open: self.state.galleries.open.clone(),
            images: Arc::clone(&self.state.galleries.images),
            loading: self.state.galleries.loading,
            error: self.state.galleries.error.clone(),
            sort: self.state.galleries.sort,
            min_rating: self.state.galleries.min_rating,
            color: self.state.galleries.color,
            search: self.state.galleries.search.value.clone(),
            search_error: self.state.galleries.search.error.clone(),
            search_focused,
            rename: self.state.galleries.rename.value.clone(),
            rename_error: self.state.galleries.rename.error.clone(),
            rename_focused,
            renaming: self.state.galleries.renaming,
            create: self.state.galleries.create.value.clone(),
            create_error: self.state.galleries.create.error.clone(),
            create_focused,
            create_mode: self.state.gallery_create_mode,
            creating: self.state.galleries.creating,
            creating_running: self.state.galleries.creating_running,
            confirm: self.state.galleries.confirm.clone(),
            uploading: self.state.upload_running,
            upload_progress: upload_progress.clone(),
            upload_message: self.state.upload_message.clone(),
            selected: Arc::clone(&self.state.galleries.selected),
            clipboard: self.state.galleries.clipboard.clone(),
            marquee: self.state.galleries.marquee.clone(),
            card_bounds: Arc::clone(&self.state.galleries.card_bounds),
            photo_scroll: self.state.galleries.photo_scroll.clone(),
            grid_width: self.gallery_grid_width(),
        };
        let upload_ui = UploadSidebarInfo {
            name: self.state.gallery_name.value.clone(),
            error: self.state.gallery_name.error.clone(),
            disabled: self.state.gallery_name.disabled || self.state.upload_running,
            focused: name_focused,
            running: self.state.upload_running,
            progress: upload_progress,
            message: self.state.upload_message.clone(),
            kept_count,
            mode: self.state.upload_gallery_mode,
        };
        (gallery_ui, upload_ui, any_input_focused)
    }

    pub(super) fn build_workspace_row(
        &self,
        gallery_ui: &GalleryUi,
        upload_ui: UploadSidebarInfo,
        cx: &mut Context<Self>,
    ) -> impl IntoElement {
        let mode = self.state.mode;
        let photo_count = self.state.visible.len();
        let cursor = self.state.cursor;
        let comparing = self.state.compare.is_some();
        let compare_a = self.state.compare.as_ref().map(|s| s.a);
        let compare_b = self.state.compare.as_ref().map(|s| s.b);
        let current_meta = self.state.visible_meta(cursor);
        let current_thumb = current_meta.and_then(|m| self.state.thumbs.get(&m.id).cloned());
        let current_kept = current_meta.is_some_and(|m| m.cull == Some(CullMark::Kept));
        let current_rejected = current_meta.is_some_and(|m| m.cull == Some(CullMark::Rejected));
        let current_name = current_meta
            .and_then(|m| m.path.file_name().map(|n| n.to_string_lossy().into_owned()))
            .unwrap_or_default();
        let rating = current_meta.and_then(|m| m.rating);
        let kept_count = self.state.index.kept_count();
        let cull_ui = self.state.cull.as_ref().map(|c| CullSidebarInfo {
            pass: c.pass,
            kept_count,
            narrowed: c.pool.is_some(),
            dest_label: c
                .dest_dir
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| c.dest_dir.display().to_string()),
            running: c
                .running
                .as_ref()
                .map(|r| (r.is_move, r.done.load(Ordering::Relaxed), r.total)),
        });
        let compress_ui = self.state.compress.as_ref().map(|c| CompressSidebarInfo {
            quality: c.quality,
            max_long_edge: c.max_long_edge,
            kept_only: c.kept_only,
            kept_count,
            dest_label: c
                .dest_dir
                .file_name()
                .map(|n| n.to_string_lossy().into_owned())
                .unwrap_or_else(|| c.dest_dir.display().to_string()),
            running: c
                .running
                .as_ref()
                .map(|r| (r.done.load(Ordering::Relaxed), r.total)),
        });
        let main_stage = if comparing {
            let name_a = compare_a
                .and_then(|id| self.state.index.get(id))
                .and_then(|m| m.path.file_name().map(|n| n.to_string_lossy().into_owned()))
                .unwrap_or_default();
            let name_b = compare_b
                .and_then(|id| self.state.index.get(id))
                .and_then(|m| m.path.file_name().map(|n| n.to_string_lossy().into_owned()))
                .unwrap_or_default();
            compare_stage(
                CompareStageProps {
                    preview_a: self.state.compare.as_ref().and_then(|s| s.preview_a.clone()),
                    thumb_a: compare_a.and_then(|id| self.state.thumbs.get(&id).cloned()),
                    preview_b: self.state.compare.as_ref().and_then(|s| s.preview_b.clone()),
                    thumb_b: compare_b.and_then(|id| self.state.thumbs.get(&id).cloned()),
                    name_a,
                    name_b,
                    locked_a: self.state.compare.as_ref().is_some_and(|s| s.locked_a),
                    locked_b: self.state.compare.as_ref().is_some_and(|s| s.locked_b),
                    selected: self.state.compare.as_ref().and_then(|s| s.selected),
                },
                cx,
            )
            .into_any_element()
        } else if mode == Mode::Galleries {
            gallery_stage(gallery_ui.clone(), cx).into_any_element()
        } else {
            stage(
                self.state.preview.clone(),
                current_thumb,
                current_name.clone(),
                self.state.zoom,
                self.state.pan_x,
                self.state.pan_y,
                cx,
            )
            .into_any_element()
        };

        div()
            .flex_1()
            .min_h_0()
            .flex()
            .flex_row()
            .bg(rgb(0x0a0a0a))
            .child(main_stage)
            .child(inspector(
                InspectorProps {
                    folder_label: self.state.folder_label.clone(),
                    mode,
                    comparing,
                    current_name: &current_name,
                    rating,
                    kept: current_kept,
                    rejected: current_rejected,
                    pair_sync: self.state.pair_sync,
                    pair_count: self.state.index.pair_count(),
                    header_filter: self.state.header_filter,
                    kept_count,
                    unrated_count: self.state.index.unrated_count(),
                    photo_count,
                    cull: cull_ui,
                    compress: compress_ui,
                    upload: upload_ui,
                    gallery: gallery_ui.clone(),
                    gallery_name_focus: self.gallery_name_focus.clone(),
                    gallery_search_focus: self.gallery_search_focus.clone(),
                    gallery_rename_focus: self.gallery_rename_focus.clone(),
                },
                cx,
            ))
    }

    pub(super) fn visible_filmstrip_thumbs(&self) -> Vec<FilmstripThumb> {
        let (start, end) = visible_range(self.state.strip_offset, self.state.visible.len());
        (start..end)
            .filter_map(|vis_idx| {
                let meta = self.state.visible_meta(vis_idx)?;
                Some(FilmstripThumb {
                    idx: vis_idx,
                    id: meta.id,
                    image: self.state.thumbs.get(&meta.id).cloned(),
                    cull: meta.cull,
                    is_raw: meta.kind == PhotoKind::Raw,
                })
            })
            .collect()
    }
}
