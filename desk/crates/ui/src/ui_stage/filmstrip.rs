use std::sync::Arc;

use gpui::{
    Context, ObjectFit, RenderImage, ScrollWheelEvent, SharedString, div, img, prelude::*, px, rgb,
};
use puddupic_core::{CullMark, PhotoId};

use crate::DeskRoot;
use crate::state::{THUMB_H, THUMB_W};

pub(crate) struct FilmstripThumb {
    pub(crate) idx: usize,
    pub(crate) id: PhotoId,
    pub(crate) image: Option<Arc<RenderImage>>,
    pub(crate) cull: Option<CullMark>,
    pub(crate) is_raw: bool,
}

pub(crate) fn filmstrip(
    thumbs: Vec<FilmstripThumb>,
    cursor: usize,
    compare_a: Option<PhotoId>,
    compare_b: Option<PhotoId>,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .id("filmstrip")
        .flex()
        .items_center()
        .justify_start()
        .gap_1()
        .h(px(84.))
        .px_2()
        .bg(rgb(0x101010))
        .border_t_1()
        .border_color(rgb(0x242424))
        .overflow_hidden()
        .on_scroll_wheel(cx.listener(|this, event: &ScrollWheelEvent, _, cx| {
            let delta = event.delta.pixel_delta(px(20.));
            if delta.y < px(0.) || delta.x < px(0.) {
                this.scroll_strip(2, cx);
            } else if delta.y > px(0.) || delta.x > px(0.) {
                this.scroll_strip(-2, cx);
            }
        }))
        .children(thumbs.into_iter().map(|thumb| {
            let FilmstripThumb {
                idx,
                id,
                image,
                cull,
                is_raw,
            } = thumb;
            let is_a = compare_a == Some(id);
            let is_b = compare_b == Some(id);
            let selected = compare_a.is_none() && idx == cursor;
            div()
                .id(SharedString::from(format!("thumb-{}", id.0)))
                .w(px(THUMB_W))
                .h(px(THUMB_H))
                .flex_shrink_0()
                .bg(rgb(0x333333))
                .overflow_hidden()
                .cursor_pointer()
                .relative()
                .when(selected || is_a, |el| {
                    el.border_2().border_color(rgb(0xe67e22))
                })
                .when(is_b, |el| el.border_2().border_color(rgb(0x5dade2)))
                .when(cull == Some(CullMark::Rejected), |el| el.opacity(0.35))
                .child(match image {
                    Some(image) => img(image)
                        .object_fit(ObjectFit::Cover)
                        .size_full()
                        .into_any_element(),
                    None => div().size_full().bg(rgb(0x2f2f2f)).into_any_element(),
                })
                .when(is_raw, |el| {
                    el.child(
                        div()
                            .absolute()
                            .bottom_0()
                            .left_0()
                            .px_1()
                            .bg(rgb(0x111111))
                            .text_color(rgb(0xcccccc))
                            .text_xs()
                            .child("RAW"),
                    )
                })
                .when(cull == Some(CullMark::Kept), |el| {
                    el.child(
                        div()
                            .absolute()
                            .top_0()
                            .right_0()
                            .px_1()
                            .bg(rgb(0xe67e22))
                            .text_color(rgb(0x111111))
                            .text_xs()
                            .child("Keep"),
                    )
                })
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.select_index(idx, false, cx);
                }))
        }))
}
