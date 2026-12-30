mod cards;

use std::collections::HashSet;
use std::sync::Arc;

use gpui::{
    Context, MouseButton, MouseDownEvent, RenderImage, ScrollWheelEvent, div, prelude::*, px, rgb,
    rgba, uniform_list,
};

use crate::DeskRoot;
use crate::galleries::{
    CardRect, ClipboardMode, GalleryMarquee, gallery_grid_columns, gallery_row_count,
    gallery_row_photo_range,
};
use crate::state::GalleryUi;

use cards::{gallery_cards_stage, gallery_photo_card, photo_count_label};

pub(crate) fn gallery_stage(gallery: GalleryUi, cx: &mut Context<DeskRoot>) -> impl IntoElement {
    let open_gallery = gallery.open.is_some();
    let body = if let Some(open) = gallery.open.clone() {
        open_gallery_stage(open, gallery, cx).into_any_element()
    } else {
        gallery_cards_stage(gallery, cx).into_any_element()
    };

    div()
        .id("gallery-stage")
        .flex_1()
        .min_h_0()
        .p_4()
        .when(open_gallery, |el| el.flex().flex_col().overflow_hidden())
        .when(!open_gallery, |el| el.overflow_y_scroll())
        .on_scroll_wheel(cx.listener(|this, event: &ScrollWheelEvent, _, cx| {
            if event.delta.pixel_delta(px(1.)).y < px(0.) {
                this.load_more_photos(cx);
            }
        }))
        .on_mouse_down(
            MouseButton::Left,
            cx.listener(|this, event: &MouseDownEvent, window, cx| {
                this.start_gallery_marquee(event, window, cx);
            }),
        )
        .child(body)
}

fn open_gallery_stage(
    open: Arc<crate::galleries::OpenGallery>,
    gallery: GalleryUi,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let cut_ids: HashSet<String> = gallery
        .clipboard
        .as_ref()
        .filter(|clipboard| clipboard.mode == ClipboardMode::Cut)
        .map(|clipboard| clipboard.photo_ids.iter().cloned().collect())
        .unwrap_or_default();
    let selected = gallery.selected.clone();
    let images = Arc::clone(&gallery.images);
    let card_bounds = Arc::clone(&gallery.card_bounds);
    if let Ok(mut stored) = card_bounds.lock() {
        stored.clear();
    }
    let columns = gallery_grid_columns(gallery.grid_width);
    let row_count = gallery_row_count(open.photos.len(), columns);
    let photos = open.clone();
    let photo_scroll = gallery.photo_scroll.clone();
    div()
        .id("gallery-photos")
        .flex()
        .flex_col()
        .gap_3()
        .flex_1()
        .min_h_0()
        .child(open_gallery_header(open.name.clone(), open.total_count, cx))
        .when(!open.photos.is_empty(), |el| {
            el.child(open_gallery_photo_rows(
                PhotoRowsProps {
                    row_count,
                    columns,
                    photos,
                    images,
                    selected,
                    cut_ids,
                    card_bounds,
                    photo_scroll,
                },
                cx,
            ))
        })
        .when(open.loading, |el| {
            el.child(
                div()
                    .text_xs()
                    .text_color(rgb(0x9a968e))
                    .child("Loading photos…"),
            )
        })
        .when(!open.loading && open.photos.is_empty(), |el| {
            let empty = if gallery.search.trim().is_empty()
                && gallery.min_rating.is_none()
                && gallery.color.is_none()
            {
                "No photos yet."
            } else {
                "No photos match these filters."
            };
            el.child(div().text_sm().text_color(rgb(0x9a968e)).child(empty))
        })
}

fn open_gallery_header(
    name: String,
    total_count: u32,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .flex()
        .items_center()
        .gap_2()
        .child(
            div()
                .id("gallery-back")
                .px_2()
                .py_1()
                .rounded_sm()
                .bg(rgb(0x1a1a1a))
                .cursor_pointer()
                .hover(|el| el.bg(rgb(0x222222)))
                .child("Back")
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|_, _, _, cx| {
                        cx.stop_propagation();
                    }),
                )
                .on_click(cx.listener(|this, _, _, cx| this.close_gallery(cx))),
        )
        .child(div().text_lg().child(name))
        .child(
            div()
                .text_xs()
                .text_color(rgb(0x9a968e))
                .child(photo_count_label(total_count)),
        )
}

struct PhotoRowsProps {
    row_count: usize,
    columns: usize,
    photos: Arc<crate::galleries::OpenGallery>,
    images: Arc<std::collections::HashMap<String, Arc<RenderImage>>>,
    selected: Arc<HashSet<String>>,
    cut_ids: HashSet<String>,
    card_bounds: Arc<std::sync::Mutex<Vec<(String, CardRect)>>>,
    photo_scroll: gpui::UniformListScrollHandle,
}

fn open_gallery_photo_rows(props: PhotoRowsProps, cx: &mut Context<DeskRoot>) -> impl IntoElement {
    let PhotoRowsProps {
        row_count,
        columns,
        photos,
        images,
        selected,
        cut_ids,
        card_bounds,
        photo_scroll,
    } = props;
    uniform_list(
        "gallery-photo-rows",
        row_count,
        cx.processor(move |this, range: std::ops::Range<usize>, _window, cx| {
            if let Some(size) = this.state.galleries.photo_scroll.0.borrow().last_item_size {
                let width = f32::from(size.item.width);
                let previous_columns = gallery_grid_columns(this.state.galleries.grid_width);
                this.state.galleries.grid_width = width;
                if gallery_grid_columns(width) != previous_columns {
                    cx.notify();
                }
            }
            this.prefetch_gallery_images(cx);
            let mut rows = Vec::with_capacity(range.end.saturating_sub(range.start));
            for row in range {
                let photo_range = gallery_row_photo_range(row, columns, photos.photos.len());
                let row_ids: Vec<String> = photos.photos[photo_range.clone()]
                    .iter()
                    .map(|photo| photo.id.clone())
                    .collect();
                let mut cards = Vec::new();
                for photo in &photos.photos[photo_range] {
                    cards.push(gallery_photo_card(
                        photo,
                        images.get(&photo.id).cloned(),
                        selected.contains(&photo.id),
                        cut_ids.contains(&photo.id),
                        cx,
                    ));
                }
                let row_bounds = Arc::clone(&card_bounds);
                rows.push(
                    div()
                        .w_full()
                        .flex()
                        .flex_row()
                        .gap_4()
                        .pb_4()
                        .on_children_prepainted(move |children, _, _| {
                            if let Ok(mut stored) = row_bounds.lock() {
                                for (id, bounds) in row_ids.iter().zip(children.iter()) {
                                    stored.push((
                                        id.clone(),
                                        CardRect {
                                            x: f32::from(bounds.origin.x),
                                            y: f32::from(bounds.origin.y),
                                            w: f32::from(bounds.size.width),
                                            h: f32::from(bounds.size.height),
                                        },
                                    ));
                                }
                            }
                        })
                        .children(cards),
                );
            }
            rows
        }),
    )
    .flex_1()
    .min_h_0()
    .w_full()
    .track_scroll(photo_scroll)
    .on_scroll_wheel(cx.listener(|this, event: &ScrollWheelEvent, _, cx| {
        if event.delta.pixel_delta(px(1.)).y < px(0.) {
            this.load_more_photos(cx);
        }
        this.prefetch_gallery_images(cx);
        this.evict_gallery_images();
        cx.notify();
    }))
}

pub(crate) fn marquee_overlay(marquee: GalleryMarquee) -> impl IntoElement {
    let rect = marquee.rect();
    div()
        .absolute()
        .left(px(rect.x))
        .top(px(rect.y))
        .w(px(rect.w.max(1.0)))
        .h(px(rect.h.max(1.0)))
        .bg(rgba(0xe67e2233))
        .border_1()
        .border_color(rgb(0xe67e22))
}
