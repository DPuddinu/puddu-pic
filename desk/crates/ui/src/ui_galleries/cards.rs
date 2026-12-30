use std::sync::Arc;

use gpui::{
    Context, MouseButton, ObjectFit, RenderImage, SharedString, div, img, prelude::*, px, rgb, rgba,
};

use crate::DeskRoot;
use crate::api;
use crate::galleries::{GalleryColor, gallery_preview_image_key};
use crate::state::GalleryUi;

pub(super) fn photo_count_label(count: u32) -> String {
    if count == 1 {
        "1 photo".to_string()
    } else {
        format!("{count} photos")
    }
}

fn photo_rating_label(avg: f32, votes: u32) -> String {
    match votes {
        0 => "No votes".to_string(),
        1 => format!("{avg:.1} · 1 vote"),
        _ => format!("{avg:.1} · {votes} votes"),
    }
}

fn gallery_swatch(color: &str) -> Option<u32> {
    GalleryColor::all()
        .into_iter()
        .find(|swatch| swatch.api_value() == color)
        .map(|swatch| swatch.rgb())
}

fn gallery_initial(name: &str) -> String {
    name.chars()
        .next()
        .map(|ch| ch.to_uppercase().to_string())
        .unwrap_or_else(|| "G".to_string())
}

pub(super) fn gallery_photo_card(
    photo: &api::GalleryPhoto,
    image: Option<Arc<RenderImage>>,
    is_selected: bool,
    is_cut: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement + use<> {
    let photo_id = photo.id.clone();
    let filename = photo
        .filename
        .clone()
        .unwrap_or_else(|| "Photo".to_string());
    let rating = photo_rating_label(photo.avg_rating, photo.total_ratings);
    let swatch = photo.color.as_deref().and_then(gallery_swatch);
    div()
        .id(SharedString::from(format!("photo-card-{}", photo.id)))
        .w(px(196.))
        .flex()
        .flex_col()
        .rounded_lg()
        .overflow_hidden()
        .bg(rgb(0x161616))
        .border_1()
        .border_color(if is_selected {
            rgb(0xe67e22)
        } else {
            rgb(0x2a2a2a)
        })
        .hover(|el| {
            el.border_color(if is_selected {
                rgb(0xe67e22)
            } else {
                rgb(0x3a3a3a)
            })
        })
        .when(is_cut, |el| el.opacity(0.45))
        .child(
            div()
                .relative()
                .h(px(148.))
                .w_full()
                .bg(rgb(0x101010))
                .overflow_hidden()
                .when_some(image, |el, image| {
                    el.child(img(image).size_full().object_fit(ObjectFit::Cover))
                })
                .child(
                    div()
                        .absolute()
                        .left_1()
                        .bottom_1()
                        .px_2()
                        .py_1()
                        .rounded_sm()
                        .bg(rgba(0x000000b3))
                        .text_xs()
                        .text_color(rgb(0xe8e6e1))
                        .child(rating),
                )
                .when_some(swatch, |el, color| {
                    el.child(
                        div()
                            .absolute()
                            .right_1()
                            .bottom_1()
                            .size(px(10.))
                            .rounded_sm()
                            .bg(rgb(color))
                            .border_1()
                            .border_color(rgb(0x111111)),
                    )
                }),
        )
        .child(
            div()
                .px_2()
                .py_2()
                .flex()
                .items_center()
                .gap_2()
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .truncate()
                        .text_xs()
                        .text_color(rgb(0xe8e6e1))
                        .child(filename.clone()),
                )
                .child(
                    div()
                        .id(SharedString::from(format!("delete-photo-{}", photo.id)))
                        .flex_shrink_0()
                        .text_xs()
                        .text_color(rgb(0x8a6a64))
                        .cursor_pointer()
                        .hover(|el| el.text_color(rgb(0xc47a70)))
                        .child("Delete")
                        .on_mouse_down(
                            MouseButton::Left,
                            cx.listener(|_, _, _, cx| {
                                cx.stop_propagation();
                            }),
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.ask_delete_photo(photo_id.clone(), filename.clone(), cx);
                        })),
                ),
        )
}

pub(super) fn gallery_cards_stage(gallery: GalleryUi, cx: &mut Context<DeskRoot>) -> impl IntoElement {
    let mut cards = Vec::with_capacity(gallery.galleries.len());
    for card in gallery.galleries.iter() {
        let image = gallery
            .images
            .get(&gallery_preview_image_key(&card.id))
            .cloned();
        cards.push(gallery_summary_card(card, image, cx));
    }
    div()
        .id("gallery-cards")
        .flex()
        .flex_col()
        .gap_3()
        .child(div().text_lg().child("Galleries"))
        .when(gallery.loading && gallery.galleries.is_empty(), |el| {
            el.child(
                div()
                    .text_xs()
                    .text_color(rgb(0x9a968e))
                    .child("Loading galleries…"),
            )
        })
        .when_some(gallery.error.clone(), |el, error| {
            el.child(div().text_sm().text_color(rgb(0xc47a70)).child(error))
        })
        .child(div().flex().flex_wrap().gap_4().children(cards))
        .when(
            !gallery.loading && gallery.galleries.is_empty() && gallery.error.is_none(),
            |el| {
                el.child(
                    div()
                        .text_sm()
                        .text_color(rgb(0x9a968e))
                        .child("No galleries yet."),
                )
            },
        )
}

fn gallery_summary_card(
    card: &api::GallerySummary,
    image: Option<Arc<RenderImage>>,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement + use<> {
    let id = card.id.clone();
    let name = card.name.clone();
    let delete_id = card.id.clone();
    let delete_name = card.name.clone();
    let initial = gallery_initial(&card.name);
    let has_preview = image.is_some();
    div()
        .id(SharedString::from(format!("open-gallery-{}", card.id)))
        .w(px(256.))
        .flex()
        .flex_col()
        .rounded_lg()
        .overflow_hidden()
        .bg(rgb(0x161616))
        .border_1()
        .border_color(rgb(0x2a2a2a))
        .cursor_pointer()
        .hover(|el| el.border_color(rgb(0xe67e22)))
        .on_click(cx.listener(move |this, _, _, cx| {
            this.open_gallery(id.clone(), name.clone(), cx);
        }))
        .child(
            div()
                .relative()
                .h(px(152.))
                .w_full()
                .bg(rgb(0x101010))
                .overflow_hidden()
                .when_some(image, |el, image| {
                    el.child(img(image).size_full().object_fit(ObjectFit::Cover))
                })
                .when(!has_preview, |el| {
                    el.child(
                        div()
                            .size_full()
                            .flex()
                            .items_center()
                            .justify_center()
                            .text_lg()
                            .text_color(rgb(0x5c5954))
                            .child(initial),
                    )
                })
                .child(
                    div()
                        .absolute()
                        .right_2()
                        .bottom_2()
                        .px_2()
                        .py_1()
                        .rounded_sm()
                        .bg(rgba(0x000000b3))
                        .text_xs()
                        .text_color(rgb(0xe8e6e1))
                        .child(photo_count_label(card.photo_count)),
                ),
        )
        .child(
            div()
                .px_3()
                .py_2()
                .flex()
                .items_center()
                .gap_2()
                .child(
                    div()
                        .flex_1()
                        .min_w_0()
                        .truncate()
                        .text_sm()
                        .font_weight(gpui::FontWeight::SEMIBOLD)
                        .text_color(rgb(0xe8e6e1))
                        .child(card.name.clone()),
                )
                .child(
                    div()
                        .id(SharedString::from(format!("delete-gallery-{}", card.id)))
                        .flex_shrink_0()
                        .text_xs()
                        .text_color(rgb(0x8a6a64))
                        .cursor_pointer()
                        .hover(|el| el.text_color(rgb(0xc47a70)))
                        .child("Delete")
                        .on_mouse_down(
                            MouseButton::Left,
                            cx.listener(|_, _, _, cx| {
                                cx.stop_propagation();
                            }),
                        )
                        .on_click(cx.listener(move |this, _, _, cx| {
                            cx.stop_propagation();
                            this.ask_delete_gallery(delete_id.clone(), delete_name.clone(), cx);
                        })),
                ),
        )
}
