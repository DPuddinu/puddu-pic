mod builders;

use gpui::{
    Context, MouseButton, MouseMoveEvent, MouseUpEvent, Render, Window, div, prelude::*, rgb,
};

use crate::state::Mode;
use crate::toast::toast_overlay;
use crate::ui_galleries::marquee_overlay;
use crate::ui_gallery_sidebar::{confirm_overlay, create_gallery_overlay};
use crate::ui_inspector::page_bar;
use crate::ui_stage::filmstrip;
use crate::{
    ClearGallerySelection, CopyGalleryPhotos, CutGalleryPhotos, DeleteGalleryPhotos, DeselectAll,
    DeskRoot, ExitCompare, FirstPhoto, LastPhoto, NextPhoto, OpenFolder, PasteGalleryPhotos,
    PrevPhoto, Rate1, Rate2, Rate3, Rate4, Rate5, SelectAll, ToggleCompare, ToggleKeep,
};

impl DeskRoot {
    fn bind_root_actions(el: gpui::Div, cx: &mut Context<Self>) -> gpui::Div {
        el.on_action(cx.listener(|this, _: &OpenFolder, _, cx| this.open_folder(cx)))
            .on_action(cx.listener(|this, _: &NextPhoto, _, cx| this.next_photo(cx)))
            .on_action(cx.listener(|this, _: &PrevPhoto, _, cx| this.prev_photo(cx)))
            .on_action(cx.listener(|this, _: &FirstPhoto, _, cx| this.first_photo(cx)))
            .on_action(cx.listener(|this, _: &LastPhoto, _, cx| this.last_photo(cx)))
            .on_action(cx.listener(|this, _: &Rate1, _, cx| this.rate_current(1, cx)))
            .on_action(cx.listener(|this, _: &Rate2, _, cx| this.rate_current(2, cx)))
            .on_action(cx.listener(|this, _: &Rate3, _, cx| this.rate_current(3, cx)))
            .on_action(cx.listener(|this, _: &Rate4, _, cx| this.rate_current(4, cx)))
            .on_action(cx.listener(|this, _: &Rate5, _, cx| this.rate_current(5, cx)))
            .on_action(cx.listener(|this, _: &ToggleKeep, _, cx| this.toggle_keep(cx)))
            .on_action(cx.listener(|this, _: &SelectAll, _, cx| this.select_all(cx)))
            .on_action(cx.listener(|this, _: &DeselectAll, _, cx| this.deselect_all(cx)))
            .on_action(cx.listener(|this, _: &ToggleCompare, _, cx| this.toggle_compare(cx)))
            .on_action(cx.listener(|this, _: &ExitCompare, _, cx| this.exit_compare(cx)))
            .on_action(cx.listener(|this, _: &CopyGalleryPhotos, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.copy_gallery_photos(cx);
                }
            }))
            .on_action(cx.listener(|this, _: &CutGalleryPhotos, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.cut_gallery_photos(cx);
                }
            }))
            .on_action(cx.listener(|this, _: &PasteGalleryPhotos, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.paste_gallery_photos(cx);
                }
            }))
            .on_action(cx.listener(|this, _: &DeleteGalleryPhotos, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.ask_delete_selected_photos(cx);
                }
            }))
            .on_action(cx.listener(|this, _: &ClearGallerySelection, window, cx| {
                if this.gallery_shortcuts_active(window) {
                    this.clear_gallery_selection(cx);
                }
            }))
    }
}

impl Render for DeskRoot {
    fn render(&mut self, window: &mut Window, cx: &mut Context<Self>) -> impl IntoElement {
        for dropped in self.state.pending_drops.drain(..) {
            let _ = window.drop_image(dropped);
        }

        let mode = self.state.mode;
        let photo_count = self.state.visible.len();
        let cursor = self.state.cursor;
        let comparing = self.state.compare.is_some();
        let compare_a = self.state.compare.as_ref().map(|s| s.a);
        let compare_b = self.state.compare.as_ref().map(|s| s.b);
        let kept_count = self.state.index.kept_count();
        let folder_open = self.state.index.root().is_some();
        let (gallery_ui, upload_ui, any_input_focused) = self.build_gallery_and_upload_ui(window);
        let thumbs = self.visible_filmstrip_thumbs();
        let toast_layer = toast_overlay(&self.state.toast);

        let root = div()
            .relative()
            .track_focus(&self.focus_handle)
            .size_full()
            .flex()
            .flex_col()
            .bg(rgb(0x0d0d0d))
            .text_color(rgb(0xe8e6e1))
            .text_sm()
            .key_context(if any_input_focused {
                "GalleryName"
            } else if comparing {
                "Compare"
            } else {
                "Desk"
            })
            .on_mouse_down(
                MouseButton::Left,
                cx.listener(|this, _, window, _| {
                    if this.gallery_name_focus.is_focused(window)
                        || this.gallery_search_focus.is_focused(window)
                        || this.gallery_rename_focus.is_focused(window)
                        || this.gallery_create_focus.is_focused(window)
                    {
                        window.focus(&this.focus_handle);
                    }
                }),
            )
            .on_mouse_move(cx.listener(|this, event: &MouseMoveEvent, _, cx| {
                if event.dragging() {
                    this.update_gallery_marquee(event.position, cx);
                }
            }))
            .on_mouse_up(
                MouseButton::Left,
                cx.listener(|this, event: &MouseUpEvent, _, cx| {
                    this.end_gallery_marquee(event.position, cx);
                }),
            )
            .on_mouse_up_out(
                MouseButton::Left,
                cx.listener(|this, event: &MouseUpEvent, _, cx| {
                    this.end_gallery_marquee(event.position, cx);
                }),
            );

        Self::bind_root_actions(root, cx)
            .child(self.build_workspace_row(&gallery_ui, upload_ui, cx))
            .when(mode != Mode::Galleries, |el| {
                el.child(filmstrip(thumbs, cursor, compare_a, compare_b, cx))
            })
            .child(page_bar(
                mode,
                folder_open,
                photo_count,
                cursor,
                kept_count,
                cx,
            ))
            .when_some(toast_layer, |el, toast| el.child(toast))
            .when(gallery_ui.creating, |el| {
                el.child(create_gallery_overlay(
                    gallery_ui.clone(),
                    self.gallery_create_focus.clone(),
                    cx,
                ))
            })
            .when_some(gallery_ui.confirm.clone(), |el, confirm| {
                el.child(confirm_overlay(confirm, cx))
            })
            .when_some(
                gallery_ui
                    .marquee
                    .as_ref()
                    .filter(|marquee| marquee.dragging)
                    .cloned(),
                |el, marquee| el.child(marquee_overlay(marquee)),
            )
    }
}
