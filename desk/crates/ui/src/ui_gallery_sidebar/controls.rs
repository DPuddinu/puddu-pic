use gpui::{
    Context, CursorStyle, FocusHandle, KeyDownEvent, MouseButton, SharedString, div, prelude::*,
    px, rgb,
};

use crate::DeskRoot;
use crate::galleries::{GalleryColor, GallerySort};
use crate::state::{GalleryField, GalleryUi};
use crate::ui_inspector::section_label;

pub(super) fn gallery_sidebar_open_controls(
    gallery: &GalleryUi,
    search_focus: FocusHandle,
    rename_focus: FocusHandle,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let sort_row = div()
        .flex()
        .flex_wrap()
        .gap_1()
        .children(GallerySort::all().into_iter().map(|sort| {
            let on = gallery.sort == sort;
            div()
                .id(SharedString::from(format!(
                    "gallery-sort-{}",
                    sort.api_value()
                )))
                .px_2()
                .py_1()
                .text_xs()
                .border_1()
                .cursor_pointer()
                .when(on, |el| {
                    el.border_color(rgb(0xe67e22)).text_color(rgb(0xe67e22))
                })
                .when(!on, |el| {
                    el.border_color(rgb(0x2a2a2a)).text_color(rgb(0x9a968e))
                })
                .child(sort.label())
                .on_click(cx.listener(move |this, _, _, cx| this.set_gallery_sort(sort, cx)))
        }));
    let rating_row = div().flex().gap_1().children((1..=5u8).map(|rating| {
        let on = gallery.min_rating == Some(rating);
        div()
            .id(SharedString::from(format!("gallery-rating-{rating}")))
            .px_1()
            .cursor_pointer()
            .text_color(if on { rgb(0xe67e22) } else { rgb(0x5c5954) })
            .child(if on { "★" } else { "☆" })
            .on_click(cx.listener(move |this, _, _, cx| {
                this.set_gallery_rating_filter(rating, cx);
            }))
    }));
    let color_row = div()
        .flex()
        .gap_1()
        .children(GalleryColor::all().into_iter().map(|color| {
            let on = gallery.color == Some(color);
            div()
                .id(SharedString::from(format!(
                    "gallery-color-{}",
                    color.api_value()
                )))
                .size(px(16.))
                .rounded_sm()
                .bg(rgb(color.rgb()))
                .border_1()
                .border_color(if on { rgb(0xe67e22) } else { rgb(0x2a2a2a) })
                .cursor_pointer()
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.set_gallery_color_filter(color, cx);
                }))
        }));

    div()
        .flex()
        .flex_col()
        .gap_3()
        .child(section_label("Search"))
        .child(gallery_text_field(
            GalleryTextFieldProps {
                id: "gallery-search-field",
                value: &gallery.search,
                error: gallery.search_error.clone(),
                focused: gallery.search_focused,
                placeholder: "File name",
                focus: search_focus,
                field: GalleryField::Search,
            },
            cx,
        ))
        .child(section_label("Sort"))
        .child(sort_row)
        .child(section_label("Rating"))
        .child(rating_row)
        .child(section_label("Color"))
        .child(color_row)
        .child(section_label("Name"))
        .when(gallery.renaming, |el| {
            el.child(gallery_text_field(
                GalleryTextFieldProps {
                    id: "gallery-rename-field",
                    value: &gallery.rename,
                    error: gallery.rename_error.clone(),
                    focused: gallery.rename_focused,
                    placeholder: "Gallery name",
                    focus: rename_focus.clone(),
                    field: GalleryField::Rename,
                },
                cx,
            ))
            .child(
                div()
                    .id("save-gallery-name")
                    .px_2()
                    .py_1()
                    .bg(rgb(0xe67e22))
                    .text_color(rgb(0x111111))
                    .cursor_pointer()
                    .child("Save name")
                    .on_click(cx.listener(|this, _, _, cx| this.save_gallery_rename(cx))),
            )
        })
        .when(!gallery.renaming, |el| {
            el.child(
                div()
                    .id("rename-gallery")
                    .px_2()
                    .py_1()
                    .bg(rgb(0x1a1a1a))
                    .cursor_pointer()
                    .child("Rename gallery")
                    .on_click(cx.listener(|this, _, _, cx| this.start_gallery_rename(cx))),
            )
        })
        .child(
            div()
                .id("delete-open-gallery")
                .px_2()
                .py_1()
                .text_color(rgb(0xc47a70))
                .cursor_pointer()
                .child("Delete gallery")
                .on_click(cx.listener(|this, _, _, cx| {
                    if let Some(open) = this.state.galleries.open.as_ref() {
                        this.ask_delete_gallery(open.id.clone(), open.name.clone(), cx);
                    }
                })),
        )
}

pub(super) struct GalleryTextFieldProps<'a> {
    pub(super) id: &'static str,
    pub(super) value: &'a str,
    pub(super) error: Option<String>,
    pub(super) focused: bool,
    pub(super) placeholder: &'static str,
    pub(super) focus: FocusHandle,
    pub(super) field: GalleryField,
}

pub(super) fn gallery_text_field(
    props: GalleryTextFieldProps<'_>,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let GalleryTextFieldProps {
        id,
        value,
        error,
        focused,
        placeholder,
        focus,
        field,
    } = props;
    let border = if error.is_some() {
        rgb(0xc47a70)
    } else if focused {
        rgb(0xe67e22)
    } else {
        rgb(0x3a3a3a)
    };
    div()
        .flex()
        .flex_col()
        .gap_1()
        .child(
            div()
                .id(id)
                .track_focus(&focus)
                .px_2()
                .py_2()
                .bg(rgb(0x161616))
                .border_1()
                .border_color(border)
                .cursor(CursorStyle::IBeam)
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(move |this, _, window, cx| {
                        match field {
                            GalleryField::Rename => window.focus(&this.gallery_rename_focus),
                            GalleryField::Create => window.focus(&this.gallery_create_focus),
                            GalleryField::Search => window.focus(&this.gallery_search_focus),
                        }
                        cx.stop_propagation();
                    }),
                )
                .on_key_down(cx.listener(move |this, event: &KeyDownEvent, window, cx| {
                    this.handle_gallery_field_key(event, window, cx, field);
                }))
                .child(
                    div()
                        .when(value.is_empty(), |el| el.text_color(rgb(0x5c5954)))
                        .child(if value.is_empty() {
                            placeholder.to_string()
                        } else {
                            value.to_string()
                        }),
                ),
        )
        .when_some(error, |el, message| {
            el.child(div().text_xs().text_color(rgb(0xc47a70)).child(message))
        })
}
