mod controls;
mod overlays;

use gpui::{Context, FocusHandle, div, prelude::*, px, relative, rgb};

use crate::DeskRoot;
use crate::gallery_data_cache;
use crate::state::GalleryUi;

use controls::gallery_sidebar_open_controls;

pub(crate) use overlays::{confirm_overlay, create_gallery_overlay, create_mode_picker};

pub(crate) fn gallery_sidebar(
    gallery: GalleryUi,
    search_focus: FocusHandle,
    rename_focus: FocusHandle,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let open = gallery.open.is_some();

    div()
        .flex()
        .flex_col()
        .gap_3()
        .when(!open, |el| {
            el.child(gallery_sidebar_new_button(gallery.creating_running, cx))
        })
        .when(open, |el| {
            el.child(gallery_sidebar_upload_section(&gallery, cx))
        })
        .child(gallery_sidebar_refresh_button(cx))
        .when(open, |el| {
            el.child(gallery_sidebar_open_controls(
                &gallery,
                search_focus,
                rename_focus,
                cx,
            ))
        })
}

fn gallery_sidebar_new_button(
    creating_running: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .id("new-gallery")
        .mt(px(16.))
        .px_3()
        .py_2()
        .rounded_sm()
        .bg(if creating_running {
            rgb(0x2a2a2a)
        } else {
            rgb(0xe67e22)
        })
        .text_color(if creating_running {
            rgb(0x8a8680)
        } else {
            rgb(0x111111)
        })
        .when(!creating_running, |el| {
            el.cursor_pointer()
                .hover(|h| h.bg(rgb(0xf0a04a)))
                .on_click(cx.listener(|this, _, window, cx| this.start_new_gallery(window, cx)))
        })
        .child(if creating_running {
            "Creating…"
        } else {
            "New gallery"
        })
}

fn gallery_sidebar_upload_section(
    gallery: &GalleryUi,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let uploading = gallery.uploading;
    let progress = gallery.upload_progress.clone();
    let fraction = progress.as_ref().map(|p| p.fraction()).unwrap_or(0.0);
    let progress_label = if uploading {
        progress
            .as_ref()
            .map(|p| p.label())
            .unwrap_or_else(|| "0/0".to_string())
    } else if let Some(message) = gallery.upload_message.clone() {
        message
    } else if let Some(progress) = progress.as_ref().filter(|p| p.finished) {
        progress.label()
    } else {
        String::new()
    };
    div()
        .flex()
        .flex_col()
        .gap_3()
        .child(
            div()
                .id("upload-gallery-files")
                .mt(px(16.))
                .px_3()
                .py_2()
                .rounded_sm()
                .bg(if uploading {
                    rgb(0x2a2a2a)
                } else {
                    rgb(0xe67e22)
                })
                .text_color(if uploading {
                    rgb(0x8a8680)
                } else {
                    rgb(0x111111)
                })
                .when(!uploading, |el| {
                    el.cursor_pointer()
                        .hover(|h| h.bg(rgb(0xf0a04a)))
                        .on_click(cx.listener(|this, _, _, cx| this.start_gallery_upload(cx)))
                })
                .child(if uploading { "Uploading…" } else { "Upload" }),
        )
        .when(uploading, |el| {
            el.child(
                div()
                    .h(px(6.))
                    .w_full()
                    .bg(rgb(0x2a2a2a))
                    .rounded_sm()
                    .child(
                        div()
                            .h_full()
                            .w(relative(fraction))
                            .bg(rgb(0x3d8b6e))
                            .rounded_sm(),
                    ),
            )
        })
        .when(!progress_label.is_empty(), |el| {
            el.child(
                div()
                    .text_xs()
                    .text_color(rgb(0x9a968e))
                    .child(progress_label),
            )
        })
}

fn gallery_sidebar_refresh_button(cx: &mut Context<DeskRoot>) -> impl IntoElement {
    div()
        .id("reload-galleries")
        .px_2()
        .py_1()
        .bg(rgb(0x1a1a1a))
        .cursor_pointer()
        .child("Refresh")
        .on_click(cx.listener(|this, _, _, cx| {
            this.state.galleries.images_mut().clear();
            this.state.galleries.images_in_flight.clear();
            this.invalidate_gallery_image_queue();
            cx.spawn(async move |this, cx| {
                cx.background_spawn(async {
                    gallery_data_cache::clear();
                })
                .await;
                let _ = this.update(cx, |this, cx| {
                    if this.state.galleries.open.is_some() {
                        this.reload_open_gallery(cx, true);
                    } else {
                        this.load_galleries(cx, true);
                    }
                });
            })
            .detach();
        }))
}
