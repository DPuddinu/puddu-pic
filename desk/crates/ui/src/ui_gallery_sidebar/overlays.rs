use gpui::{Context, FocusHandle, MouseButton, SharedString, div, prelude::*, px, rgb};

use crate::DeskRoot;
use crate::api::GalleryMode;
use crate::galleries::ConfirmDelete;
use crate::state::{GalleryField, GalleryUi};

use super::controls::{GalleryTextFieldProps, gallery_text_field};

pub(crate) fn create_mode_picker(
    id_prefix: &'static str,
    mode: Option<GalleryMode>,
    disabled: bool,
    for_create: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let helper = match mode {
        Some(GalleryMode::Easy) => {
            "One link. People can look and download. A username is enough to choose."
        }
        Some(GalleryMode::Pro) => "A look-only viewer link, and a reviewer link with a password.",
        None => "Choose Easy or Pro.",
    };
    div()
        .flex()
        .flex_col()
        .gap_2()
        .child(div().text_xs().text_color(rgb(0x9a968e)).child("Mode"))
        .child(
            div()
                .flex()
                .gap_2()
                .child(create_mode_button(
                    id_prefix,
                    GalleryMode::Easy,
                    mode == Some(GalleryMode::Easy),
                    disabled,
                    for_create,
                    cx,
                ))
                .child(create_mode_button(
                    id_prefix,
                    GalleryMode::Pro,
                    mode == Some(GalleryMode::Pro),
                    disabled,
                    for_create,
                    cx,
                )),
        )
        .child(div().text_xs().text_color(rgb(0x9a968e)).child(helper))
}

fn create_mode_button(
    id_prefix: &'static str,
    mode: GalleryMode,
    selected: bool,
    disabled: bool,
    for_create: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let label = match mode {
        GalleryMode::Easy => "Easy",
        GalleryMode::Pro => "Pro",
    };
    div()
        .id(SharedString::from(format!(
            "{id_prefix}-mode-{}",
            mode.as_str()
        )))
        .px_3()
        .py_1()
        .rounded_sm()
        .bg(if selected {
            rgb(0xe67e22)
        } else {
            rgb(0x2a2a2a)
        })
        .text_color(if selected {
            rgb(0x111111)
        } else {
            rgb(0xe8e6e1)
        })
        .when(!disabled, |el| {
            el.cursor_pointer()
                .on_click(cx.listener(move |this, _, _, cx| {
                    if for_create {
                        this.state.gallery_create_mode = Some(mode);
                        this.state.galleries.create.clear_error();
                    } else {
                        this.state.upload_gallery_mode = Some(mode);
                        this.state.gallery_name.clear_error();
                    }
                    cx.notify();
                }))
        })
        .child(label)
}

pub(crate) fn create_gallery_overlay(
    gallery: GalleryUi,
    create_focus: FocusHandle,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let creating_running = gallery.creating_running;
    div()
        .id("create-gallery-overlay")
        .absolute()
        .top_0()
        .left_0()
        .size_full()
        .flex()
        .items_center()
        .justify_center()
        .bg(gpui::rgba(0x00000099))
        .on_mouse_down(
            MouseButton::Left,
            cx.listener(|this, _, window, cx| {
                this.cancel_new_gallery(window, cx);
                cx.stop_propagation();
            }),
        )
        .child(
            div()
                .id("create-gallery-modal")
                .w(px(360.))
                .p_4()
                .bg(rgb(0x161616))
                .border_1()
                .border_color(rgb(0x2a2a2a))
                .flex()
                .flex_col()
                .gap_3()
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|_, _, _, cx| {
                        cx.stop_propagation();
                    }),
                )
                .child(div().text_lg().child("New gallery"))
                .child(gallery_text_field(
                    GalleryTextFieldProps {
                        id: "gallery-create-field",
                        value: &gallery.create,
                        error: gallery.create_error.clone(),
                        focused: gallery.create_focused,
                        placeholder: "Gallery name",
                        focus: create_focus,
                        field: GalleryField::Create,
                    },
                    cx,
                ))
                .child(create_mode_picker(
                    "create-gallery",
                    gallery.create_mode,
                    creating_running,
                    true,
                    cx,
                ))
                .child(
                    div()
                        .flex()
                        .gap_2()
                        .child(
                            div()
                                .id("create-gallery-cancel")
                                .px_3()
                                .py_1()
                                .bg(rgb(0x2a2a2a))
                                .when(!creating_running, |el| {
                                    el.cursor_pointer().on_click(cx.listener(
                                        |this, _, window, cx| this.cancel_new_gallery(window, cx),
                                    ))
                                })
                                .child("Cancel"),
                        )
                        .child(
                            div()
                                .id("create-gallery-submit")
                                .px_3()
                                .py_1()
                                .bg(if creating_running || gallery.create_mode.is_none() {
                                    rgb(0x2a2a2a)
                                } else {
                                    rgb(0xe67e22)
                                })
                                .text_color(if creating_running || gallery.create_mode.is_none() {
                                    rgb(0x8a8680)
                                } else {
                                    rgb(0x111111)
                                })
                                .when(!creating_running && gallery.create_mode.is_some(), |el| {
                                    el.cursor_pointer().hover(|h| h.bg(rgb(0xf0a04a))).on_click(
                                        cx.listener(|this, _, _, cx| this.save_new_gallery(cx)),
                                    )
                                })
                                .child(if creating_running {
                                    "Creating…"
                                } else {
                                    "Create"
                                }),
                        ),
                ),
        )
}

pub(crate) fn confirm_overlay(confirm: ConfirmDelete, cx: &mut Context<DeskRoot>) -> impl IntoElement {
    div()
        .absolute()
        .top_0()
        .left_0()
        .size_full()
        .flex()
        .items_center()
        .justify_center()
        .bg(gpui::rgba(0x00000099))
        .child(
            div()
                .w(px(360.))
                .p_4()
                .bg(rgb(0x161616))
                .border_1()
                .border_color(rgb(0x2a2a2a))
                .flex()
                .flex_col()
                .gap_3()
                .child(div().text_lg().child(confirm.title()))
                .child(
                    div()
                        .text_sm()
                        .text_color(rgb(0xc8c4bc))
                        .child(confirm.description()),
                )
                .child(
                    div()
                        .flex()
                        .gap_2()
                        .child(
                            div()
                                .id("confirm-cancel")
                                .px_3()
                                .py_1()
                                .bg(rgb(0x2a2a2a))
                                .cursor_pointer()
                                .child("Cancel")
                                .on_click(cx.listener(|this, _, _, cx| this.cancel_confirm(cx))),
                        )
                        .child(
                            div()
                                .id("confirm-delete")
                                .px_3()
                                .py_1()
                                .bg(rgb(0xc47a70))
                                .text_color(rgb(0x111111))
                                .cursor_pointer()
                                .child("Delete")
                                .on_click(cx.listener(|this, _, _, cx| this.confirm_delete(cx))),
                        ),
                ),
        )
}
