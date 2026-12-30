use gpui::{
    Context, CursorStyle, FocusHandle, KeyDownEvent, MouseButton, div, prelude::*, px, relative,
    rgb,
};

use crate::DeskRoot;
use crate::state::UploadSidebarInfo;
use crate::ui_gallery_sidebar::create_mode_picker;
use crate::ui_inspector::section_label;

pub(crate) fn upload_sidebar(
    upload: UploadSidebarInfo,
    gallery_name_focus: FocusHandle,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let progress = upload.progress.clone();
    let fraction = progress.as_ref().map(|p| p.fraction()).unwrap_or(0.0);
    let progress_label = if upload.running {
        progress
            .as_ref()
            .map(|p| p.label())
            .unwrap_or_else(|| "0/0".to_string())
    } else if let Some(message) = upload.message.clone() {
        message
    } else if let Some(progress) = progress.as_ref().filter(|p| p.finished) {
        progress.label()
    } else {
        format!("{} keepers ready", upload.kept_count)
    };

    div()
        .flex()
        .flex_col()
        .gap_3()
        .child(section_label("Publish"))
        .child(upload_gallery_name_field(&upload, gallery_name_focus, cx))
        .child(create_mode_picker(
            "upload-gallery",
            upload.mode,
            upload.disabled,
            false,
            cx,
        ))
        .child(upload_submit_button(&upload, cx))
        .when(upload.running, |el| {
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
        .child(
            div()
                .text_xs()
                .text_color(rgb(0x9a968e))
                .child(progress_label),
        )
}

fn upload_gallery_name_field(
    upload: &UploadSidebarInfo,
    gallery_name_focus: FocusHandle,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let has_error = upload.error.is_some();
    let border = if has_error {
        rgb(0xc47a70)
    } else if upload.focused {
        rgb(0xe67e22)
    } else {
        rgb(0x3a3a3a)
    };
    let label_color = if has_error {
        rgb(0xc47a70)
    } else if upload.focused {
        rgb(0xe67e22)
    } else {
        rgb(0x9a968e)
    };
    let display = if upload.name.is_empty() {
        " ".to_string()
    } else {
        upload.name.clone()
    };
    div()
        .flex()
        .flex_col()
        .gap_1()
        .child(
            div()
                .text_xs()
                .text_color(label_color)
                .child("Gallery name"),
        )
        .child(
            div()
                .id("gallery-name-field")
                .track_focus(&gallery_name_focus)
                .key_context("GalleryName")
                .px_3()
                .py_2()
                .bg(rgb(0x161616))
                .border_1()
                .border_color(border)
                .rounded_sm()
                .cursor(if upload.disabled {
                    CursorStyle::Arrow
                } else {
                    CursorStyle::IBeam
                })
                .when(!upload.disabled, |el| {
                    el.on_mouse_down(
                        MouseButton::Left,
                        cx.listener(|this, _, window, cx| {
                            window.focus(&this.gallery_name_focus);
                            cx.stop_propagation();
                        }),
                    )
                    .on_key_down(
                        cx.listener(|this, event: &KeyDownEvent, window, cx| {
                            this.handle_gallery_name_key(event, window, cx);
                        }),
                    )
                })
                .child(
                    div()
                        .flex()
                        .items_center()
                        .min_h(px(20.))
                        .child(
                            div()
                                .flex_1()
                                .text_sm()
                                .text_color(if upload.name.is_empty() {
                                    rgb(0x6a6660)
                                } else {
                                    rgb(0xe8e6e1)
                                })
                                .child(if upload.name.is_empty() {
                                    "Wedding, reception…".to_string()
                                } else {
                                    display
                                }),
                        )
                        .when(upload.focused && !upload.disabled, |el| {
                            el.child(div().w(px(1.)).h(px(16.)).bg(rgb(0xe67e22)))
                        }),
                ),
        )
        .when_some(upload.error.clone(), |el, message| {
            el.child(div().text_xs().text_color(rgb(0xc47a70)).child(message))
        })
}

fn upload_submit_button(
    upload: &UploadSidebarInfo,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let blocked = upload.disabled || upload.mode.is_none();
    div()
        .id("upload-gallery")
        .px_3()
        .py_2()
        .rounded_sm()
        .bg(if blocked {
            rgb(0x2a2a2a)
        } else {
            rgb(0xe67e22)
        })
        .text_color(if blocked {
            rgb(0x8a8680)
        } else {
            rgb(0x111111)
        })
        .when(!blocked, |el| {
            el.cursor_pointer()
                .hover(|h| h.bg(rgb(0xf0a04a)))
                .on_click(cx.listener(|this, _, _, cx| this.start_upload(cx)))
        })
        .child(if upload.running {
            "Uploading…"
        } else {
            "Upload"
        })
}
