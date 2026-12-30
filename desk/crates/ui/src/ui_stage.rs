mod compare;
mod filmstrip;

use std::sync::Arc;

use gpui::{
    Context, MouseButton, MouseDownEvent, MouseMoveEvent, MouseUpEvent, ObjectFit, RenderImage,
    ScrollWheelEvent, div, img, prelude::*, px, relative, rgb,
};

use crate::DeskRoot;
use crate::ui_inspector::desk_logo;

pub(crate) use compare::{CompareStageProps, compare_stage};
pub(crate) use filmstrip::{FilmstripThumb, filmstrip};

pub(crate) fn stage(
    preview: Option<Arc<RenderImage>>,
    fallback_thumb: Option<Arc<RenderImage>>,
    current_name: String,
    zoom: f32,
    pan_x: f32,
    pan_y: f32,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .flex_1()
        .min_w_0()
        .min_h_0()
        .h_full()
        .flex()
        .flex_col()
        .items_center()
        .justify_center()
        .gap_3()
        .p_4()
        .bg(rgb(0x181818))
        .child(
            div()
                .id("stage-viewport")
                .debug_selector(|| "stage-viewport".to_string())
                .flex_1()
                .w_full()
                .min_w_0()
                .min_h_0()
                .flex()
                .items_center()
                .justify_center()
                .bg(rgb(0x141414))
                .overflow_hidden()
                .relative()
                .when(zoom > 1.0, |el| el.cursor_pointer())
                .on_scroll_wheel(cx.listener(|this, event: &ScrollWheelEvent, _, cx| {
                    let delta = event.delta.pixel_delta(px(20.));
                    if delta.y > px(0.) {
                        this.zoom_at(true, cx);
                    } else if delta.y < px(0.) {
                        this.zoom_at(false, cx);
                    }
                }))
                .on_mouse_down(
                    MouseButton::Left,
                    cx.listener(|this, event: &MouseDownEvent, _, cx| {
                        this.start_pan(event.position, cx);
                    }),
                )
                .on_mouse_move(cx.listener(|this, event: &MouseMoveEvent, _, cx| {
                    this.move_pan(event.position, cx);
                }))
                .on_mouse_up(
                    MouseButton::Left,
                    cx.listener(|this, _: &MouseUpEvent, _, cx| {
                        this.end_pan(cx);
                    }),
                )
                .child(zoomed_preview_content(
                    preview,
                    fallback_thumb,
                    current_name,
                    zoom,
                    pan_x,
                    pan_y,
                ))
                .when(zoom > 1.0, |el| {
                    el.child(
                        div()
                            .absolute()
                            .top_2()
                            .right_2()
                            .px_2()
                            .py_1()
                            .rounded_sm()
                            .bg(rgb(0x222222))
                            .text_xs()
                            .text_color(rgb(0xcccccc))
                            .child(format!("{zoom:.1}×")),
                    )
                }),
        )
}

fn zoomed_preview_content(
    preview: Option<Arc<RenderImage>>,
    fallback_thumb: Option<Arc<RenderImage>>,
    current_name: String,
    zoom: f32,
    pan_x: f32,
    pan_y: f32,
) -> impl IntoElement {
    if zoom > 1.0 {
        return div()
            .debug_selector(|| "preview-zoom-layer".to_string())
            .w(relative(zoom))
            .h(relative(zoom))
            .flex_shrink_0()
            .relative()
            .left(px(pan_x))
            .top(px(pan_y))
            .flex()
            .items_center()
            .justify_center()
            .child(match (preview, fallback_thumb) {
                (Some(image), _) => img(image)
                    .debug_selector(|| "preview-image".to_string())
                    .object_fit(ObjectFit::Contain)
                    .size_full()
                    .into_any_element(),
                (None, Some(thumb)) => img(thumb)
                    .debug_selector(|| "preview-image".to_string())
                    .object_fit(ObjectFit::Contain)
                    .size_full()
                    .into_any_element(),
                (None, None) => div().into_any_element(),
            })
            .into_any_element();
    }
    preview_frame("preview", preview, fallback_thumb, current_name).into_any_element()
}

pub(super) fn preview_frame(
    selector_prefix: &'static str,
    preview: Option<Arc<RenderImage>>,
    fallback_thumb: Option<Arc<RenderImage>>,
    current_name: String,
) -> impl IntoElement {
    div()
        .debug_selector(move || format!("{selector_prefix}-frame"))
        .size_full()
        .min_w_0()
        .min_h_0()
        .flex()
        .items_center()
        .justify_center()
        .bg(rgb(0x141414))
        .overflow_hidden()
        .relative()
        .child(match (preview, fallback_thumb) {
            (Some(image), _) => img(image)
                .debug_selector(move || format!("{selector_prefix}-image"))
                .object_fit(ObjectFit::Contain)
                .size_full()
                .into_any_element(),
            (None, Some(thumb)) => div()
                .size_full()
                .flex()
                .items_center()
                .justify_center()
                .relative()
                .child(
                    img(thumb)
                        .debug_selector(move || format!("{selector_prefix}-image"))
                        .object_fit(ObjectFit::Contain)
                        .size_full(),
                )
                .child(
                    div()
                        .absolute()
                        .bottom_2()
                        .right_2()
                        .px_2()
                        .py_1()
                        .rounded_sm()
                        .bg(rgb(0x222222))
                        .text_xs()
                        .text_color(rgb(0xaaaaaa))
                        .child("Loading…"),
                )
                .into_any_element(),
            (None, None) if current_name.is_empty() => desk_logo(80.).into_any_element(),
            (None, None) => div()
                .text_color(rgb(0x666666))
                .child(format!("Loading {current_name}…"))
                .into_any_element(),
        })
}
