use std::sync::Arc;

use gpui::{Context, RenderImage, div, prelude::*, rgb};

use crate::DeskRoot;
use crate::state::CompareSlot;

use super::preview_frame;

pub(crate) struct CompareStageProps {
    pub(crate) preview_a: Option<Arc<RenderImage>>,
    pub(crate) thumb_a: Option<Arc<RenderImage>>,
    pub(crate) preview_b: Option<Arc<RenderImage>>,
    pub(crate) thumb_b: Option<Arc<RenderImage>>,
    pub(crate) name_a: String,
    pub(crate) name_b: String,
    pub(crate) locked_a: bool,
    pub(crate) locked_b: bool,
    pub(crate) selected: Option<CompareSlot>,
}

struct ComparePaneProps {
    pane_id: &'static str,
    lock_id: &'static str,
    slot: CompareSlot,
    label: &'static str,
    accent: gpui::Rgba,
    preview: Option<Arc<RenderImage>>,
    thumb: Option<Arc<RenderImage>>,
    name: String,
    locked: bool,
    is_selected: bool,
}

pub(crate) fn compare_stage(
    props: CompareStageProps,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    div()
        .flex_1()
        .min_w_0()
        .min_h_0()
        .h_full()
        .flex()
        .flex_row()
        .justify_center()
        .gap_4()
        .p_4()
        .bg(rgb(0x181818))
        .child(compare_pane(
            ComparePaneProps {
                pane_id: "compare-pane-a",
                lock_id: "compare-lock-a",
                slot: CompareSlot::A,
                label: "A",
                accent: rgb(0xe67e22),
                preview: props.preview_a,
                thumb: props.thumb_a,
                name: props.name_a,
                locked: props.locked_a,
                is_selected: props.selected == Some(CompareSlot::A),
            },
            cx,
        ))
        .child(compare_pane(
            ComparePaneProps {
                pane_id: "compare-pane-b",
                lock_id: "compare-lock-b",
                slot: CompareSlot::B,
                label: "B",
                accent: rgb(0x5dade2),
                preview: props.preview_b,
                thumb: props.thumb_b,
                name: props.name_b,
                locked: props.locked_b,
                is_selected: props.selected == Some(CompareSlot::B),
            },
            cx,
        ))
}

fn compare_pane(props: ComparePaneProps, cx: &mut Context<DeskRoot>) -> impl IntoElement {
    let ComparePaneProps {
        pane_id,
        lock_id,
        slot,
        label,
        accent,
        preview,
        thumb,
        name,
        locked,
        is_selected,
    } = props;
    div()
        .flex_1()
        .h_full()
        .min_w_0()
        .min_h_0()
        .flex()
        .flex_col()
        .gap_2()
        .items_center()
        .child(
            div()
                .id(pane_id)
                .debug_selector(move || pane_id.to_string())
                .flex_1()
                .w_full()
                .min_w_0()
                .min_h_0()
                .flex()
                .when(!locked, |el| el.cursor_pointer())
                .when(is_selected, |el| el.border_2().border_color(accent))
                .on_click(cx.listener(move |this, _, _, cx| {
                    this.select_compare_slot(slot, cx);
                }))
                .child(preview_frame(pane_id, preview, thumb, name)),
        )
        .child(
            div()
                .flex_shrink_0()
                .flex()
                .items_center()
                .gap_2()
                .child(
                    div()
                        .text_color(accent)
                        .font_weight(gpui::FontWeight::SEMIBOLD)
                        .child(label),
                )
                .child(
                    div()
                        .id(lock_id)
                        .px_2()
                        .py_1()
                        .rounded_sm()
                        .cursor_pointer()
                        .bg(if locked { rgb(0x3a3a3a) } else { rgb(0x262626) })
                        .border_1()
                        .border_color(if locked { accent } else { rgb(0x3a3a3a) })
                        .text_xs()
                        .text_color(if locked { rgb(0xf0f0f0) } else { rgb(0x888888) })
                        .hover(|el| el.bg(rgb(0x333333)))
                        .child(if locked { "🔒" } else { "🔓" })
                        .on_click(cx.listener(move |this, _, _, cx| {
                            this.toggle_compare_lock(slot, cx);
                        })),
                ),
        )
}
