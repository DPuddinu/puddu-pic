use std::collections::HashSet;
use std::sync::Arc;

use gpui::{Context, MouseDownEvent, Pixels, Point, Window, prelude::*};

use crate::DeskRoot;
use crate::api::{self, login_with_env};
use crate::galleries::{
    CardRect, ClipboardMode, ConfirmDelete, GalleryClipboard, GalleryMarquee,
    drag_exceeds_threshold, photo_id_at, photo_ids_in_marquee,
};
use crate::gallery_data_cache;
use crate::state::Mode;
use crate::toast::ToastRequest;

impl DeskRoot {
    pub(crate) fn gallery_shortcuts_active(&self, window: &Window) -> bool {
        self.state.mode == Mode::Galleries
            && self.state.galleries.open.is_some()
            && self.state.galleries.confirm.is_none()
            && !self.state.galleries.creating
            && !self.gallery_search_focus.is_focused(window)
            && !self.gallery_rename_focus.is_focused(window)
            && !self.gallery_create_focus.is_focused(window)
    }

    pub(crate) fn gallery_card_bounds(&self) -> Vec<(String, CardRect)> {
        self.state
            .galleries
            .card_bounds
            .lock()
            .map(|bounds| bounds.clone())
            .unwrap_or_default()
    }

    pub(crate) fn remove_open_gallery_photos(&mut self, ids: &[String]) {
        let removed: HashSet<String> = ids.iter().cloned().collect();
        if let Some(open) = self.state.galleries.open_mut() {
            let before = open.photos.len();
            open.photos.retain(|photo| !removed.contains(&photo.id));
            let deleted = before.saturating_sub(open.photos.len()) as u32;
            open.total_count = open.total_count.saturating_sub(deleted);
        }
        for id in ids {
            self.state.galleries.selected_mut().remove(id);
            self.state.galleries.images_mut().remove(id);
        }
        self.invalidate_gallery_image_queue();
        if let Some(open) = self.state.galleries.open.as_ref() {
            let query = self.state.galleries.photo_query(0);
            let gallery_id = open.id.clone();
            let photos = open.photos.clone();
            let total_count = open.total_count;
            std::thread::spawn(move || {
                gallery_data_cache::invalidate_list();
                gallery_data_cache::invalidate_gallery_photos(&gallery_id);
                gallery_data_cache::write_photos(&gallery_id, &query, &photos, total_count);
            });
        } else {
            std::thread::spawn(gallery_data_cache::invalidate_list);
        }
    }

    pub(crate) fn start_gallery_marquee(
        &mut self,
        event: &MouseDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if self.state.galleries.open.is_none()
            || self.state.galleries.confirm.is_some()
            || self.state.galleries.creating
        {
            return;
        }
        window.focus(&self.focus_handle);
        let x = f32::from(event.position.x);
        let y = f32::from(event.position.y);
        let bounds = self.gallery_card_bounds();
        let origin_id = photo_id_at(&bounds, x, y);
        let additive = event.modifiers.secondary();
        if !additive && origin_id.is_none() {
            self.state.galleries.selected_mut().clear();
        }
        self.state.galleries.marquee = Some(GalleryMarquee {
            start_x: x,
            start_y: y,
            current_x: x,
            current_y: y,
            additive,
            dragging: false,
            origin_id,
            base_selection: (*self.state.galleries.selected).clone(),
        });
        cx.stop_propagation();
        cx.notify();
    }

    pub(crate) fn update_gallery_marquee(&mut self, pos: Point<Pixels>, cx: &mut Context<Self>) {
        let Some(marquee) = self.state.galleries.marquee.as_mut() else {
            return;
        };
        marquee.current_x = f32::from(pos.x);
        marquee.current_y = f32::from(pos.y);
        if !marquee.dragging
            && drag_exceeds_threshold(
                marquee.start_x,
                marquee.start_y,
                marquee.current_x,
                marquee.current_y,
            )
        {
            marquee.dragging = true;
        }
        if !marquee.dragging {
            return;
        }
        let additive = marquee.additive;
        let base = marquee.base_selection.clone();
        let rect = marquee.rect();
        let hit = photo_ids_in_marquee(&self.gallery_card_bounds(), rect);
        self.state.galleries.selected = Arc::new(if additive {
            base.union(&hit).cloned().collect()
        } else {
            hit
        });
        cx.notify();
    }

    pub(crate) fn end_gallery_marquee(&mut self, pos: Point<Pixels>, cx: &mut Context<Self>) {
        let Some(mut marquee) = self.state.galleries.marquee.take() else {
            return;
        };
        marquee.current_x = f32::from(pos.x);
        marquee.current_y = f32::from(pos.y);
        if marquee.dragging
            || drag_exceeds_threshold(
                marquee.start_x,
                marquee.start_y,
                marquee.current_x,
                marquee.current_y,
            )
        {
            let hit = photo_ids_in_marquee(&self.gallery_card_bounds(), marquee.rect());
            self.state.galleries.selected = Arc::new(if marquee.additive {
                marquee.base_selection.union(&hit).cloned().collect()
            } else {
                hit
            });
        } else if let Some(id) = marquee.origin_id {
            if marquee.additive {
                if !self.state.galleries.selected_mut().remove(&id) {
                    self.state.galleries.selected_mut().insert(id);
                }
            } else {
                self.state.galleries.selected_mut().clear();
                self.state.galleries.selected_mut().insert(id);
            }
        } else if !marquee.additive {
            self.state.galleries.selected_mut().clear();
        }
        cx.notify();
    }

    pub(crate) fn copy_gallery_photos(&mut self, cx: &mut Context<Self>) {
        self.store_gallery_clipboard(ClipboardMode::Copy, cx);
    }

    pub(crate) fn cut_gallery_photos(&mut self, cx: &mut Context<Self>) {
        self.store_gallery_clipboard(ClipboardMode::Cut, cx);
    }

    pub(crate) fn store_gallery_clipboard(&mut self, mode: ClipboardMode, cx: &mut Context<Self>) {
        let Some(open) = self.state.galleries.open.as_ref() else {
            return;
        };
        if self.state.galleries.selected.is_empty() {
            self.show_toast(ToastRequest::error("No photos selected"), cx);
            return;
        }
        let photo_ids: Vec<String> = open
            .photos
            .iter()
            .filter(|photo| self.state.galleries.selected.contains(&photo.id))
            .map(|photo| photo.id.clone())
            .collect();
        if photo_ids.is_empty() {
            self.show_toast(ToastRequest::error("No photos selected"), cx);
            return;
        }
        let count = photo_ids.len();
        self.state.galleries.clipboard = Some(GalleryClipboard {
            mode,
            photo_ids,
            source_gallery_id: open.id.clone(),
        });
        let verb = if mode == ClipboardMode::Cut {
            "Cut"
        } else {
            "Copied"
        };
        self.show_toast(
            ToastRequest::success(format!(
                "{verb} {count} photo{}",
                if count == 1 { "" } else { "s" }
            )),
            cx,
        );
    }

    pub(crate) fn paste_gallery_photos(&mut self, cx: &mut Context<Self>) {
        if self.state.galleries.transfer_running {
            return;
        }
        let Some(open) = self.state.galleries.open.as_ref() else {
            self.show_toast(ToastRequest::error("Open a gallery first"), cx);
            return;
        };
        let Some(clipboard) = self.state.galleries.clipboard.clone() else {
            return;
        };
        if clipboard.photo_ids.is_empty() {
            return;
        }
        if clipboard.mode == ClipboardMode::Cut && clipboard.source_gallery_id == open.id {
            self.show_toast(
                ToastRequest::error("Photos are already in this gallery"),
                cx,
            );
            return;
        }
        let gallery_id = open.id.clone();
        let source_gallery_id = clipboard.source_gallery_id.clone();
        let photo_ids = clipboard.photo_ids.clone();
        let is_move = clipboard.mode == ClipboardMode::Cut;
        let client = self.state.cloned_api_client();
        self.state.galleries.transfer_running = true;
        cx.notify();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let mut client = client?;
                    login_with_env(&mut client)?;
                    let count = if is_move {
                        client.move_photos(&photo_ids, &gallery_id)?
                    } else {
                        client.copy_photos(&photo_ids, &gallery_id)?
                    };
                    Ok::<_, api::ApiError>((client.token().map(str::to_string), count))
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.galleries.transfer_running = false;
                match result {
                    Ok((token, count)) => {
                        this.state.remember_api_token(token);
                        let source_gallery_id = source_gallery_id.clone();
                        let open_gallery_id = this
                            .state
                            .galleries
                            .open
                            .as_ref()
                            .map(|open| open.id.clone());
                        Self::spawn_disk_io(cx, move || {
                            gallery_data_cache::invalidate_list();
                            gallery_data_cache::invalidate_gallery_photos(&source_gallery_id);
                            if let Some(open_gallery_id) = open_gallery_id {
                                gallery_data_cache::invalidate_gallery_photos(&open_gallery_id);
                            }
                        });
                        if is_move {
                            this.state.galleries.clipboard = None;
                            this.state.galleries.selected_mut().clear();
                        }
                        this.reload_open_gallery(cx, true);
                        this.load_galleries(cx, true);
                        let verb = if is_move { "Moved" } else { "Copied" };
                        this.show_toast(
                            ToastRequest::success(format!(
                                "{verb} {count} photo{}",
                                if count == 1 { "" } else { "s" }
                            )),
                            cx,
                        );
                    }
                    Err(err) => {
                        this.show_toast(ToastRequest::error(err.message), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }

    pub(crate) fn ask_delete_selected_photos(&mut self, cx: &mut Context<Self>) {
        if self.state.galleries.selected.is_empty() {
            return;
        }
        let ids: Vec<String> = self.state.galleries.selected.iter().cloned().collect();
        self.state.galleries.confirm = Some(ConfirmDelete::Photos { ids });
        cx.notify();
    }

    pub(crate) fn clear_gallery_selection(&mut self, cx: &mut Context<Self>) {
        if self.state.mode != Mode::Galleries || self.state.galleries.open.is_none() {
            return;
        }
        if self.state.galleries.selected.is_empty() && self.state.galleries.marquee.is_none() {
            return;
        }
        self.state.galleries.selected_mut().clear();
        self.state.galleries.marquee = None;
        cx.notify();
    }
}
