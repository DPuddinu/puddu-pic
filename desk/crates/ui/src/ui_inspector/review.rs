use gpui::{Context, SharedString, div, prelude::*, px, rgb};

use crate::DeskRoot;
use crate::state::{CullSidebarInfo, HeaderFilter};
use crate::ui_inspector::section_label;

pub(super) fn inspector_review_filters(
    header_filter: HeaderFilter,
    pair_sync: bool,
    pair_count: usize,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let filter_row =
        div()
            .flex()
            .flex_wrap()
            .gap_1()
            .children(HeaderFilter::all().into_iter().map(|filter| {
                let on = filter == header_filter;
                div()
                    .id(SharedString::from(format!("filter-{}", filter.label())))
                    .debug_selector(move || format!("filter-{}", filter.label()))
                    .px_2()
                    .py_1()
                    .text_xs()
                    .border_1()
                    .cursor_pointer()
                    .when(on, |el| {
                        el.border_color(rgb(0xe67e22))
                            .text_color(rgb(0xe67e22))
                            .font_weight(gpui::FontWeight::SEMIBOLD)
                    })
                    .when(!on, |el| {
                        el.bg(rgb(0x1a1a1a))
                            .border_color(rgb(0x2a2a2a))
                            .text_color(rgb(0x9a968e))
                            .hover(|h| h.border_color(rgb(0x3a3a3a)).text_color(rgb(0xe8e6e1)))
                    })
                    .child(filter.label())
                    .on_click(cx.listener(move |this, _, _, cx| {
                        this.set_header_filter(filter, cx);
                    }))
            }));
    div()
        .flex()
        .flex_col()
        .gap_3()
        .child(
            div()
                .mt(px(8.))
                .flex()
                .flex_col()
                .gap_2()
                .child(section_label("Filter"))
                .child(filter_row),
        )
        .child(
            div()
                .id("pair-sync-toggle")
                .mt_2()
                .px_2()
                .py_1()
                .rounded_sm()
                .bg(rgb(0x2f2f2f))
                .border_1()
                .border_color(if pair_sync {
                    rgb(0xe67e22)
                } else {
                    rgb(0x3a3a3a)
                })
                .cursor_pointer()
                .hover(|el| el.bg(rgb(0x383838)))
                .text_xs()
                .text_color(if pair_sync {
                    rgb(0xf0f0f0)
                } else {
                    rgb(0x888888)
                })
                .child(if pair_count > 0 {
                    format!(
                        "Pair sync: {} ({pair_count})",
                        if pair_sync { "ON" } else { "OFF" }
                    )
                } else {
                    format!("Pair sync: {}", if pair_sync { "ON" } else { "OFF" })
                })
                .on_click(cx.listener(|this, _, _, cx| this.toggle_pair_sync(cx))),
        )
}

pub(super) fn inspector_cull_section(
    cull: CullSidebarInfo,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let is_running = cull.running.is_some();
    div()
        .mt_5()
        .flex()
        .flex_col()
        .gap_2()
        .child(
            div()
                .text_xs()
                .text_color(rgb(0x888888))
                .child(format!("PASS {} · {} KEPT", cull.pass, cull.kept_count)),
        )
        .child(
            div()
                .text_xs()
                .text_color(rgb(0x888888))
                .child("DESTINATION"),
        )
        .child(
            div()
                .id("cull-dest")
                .px_2()
                .py_2()
                .rounded_sm()
                .bg(rgb(0x2f2f2f))
                .border_1()
                .border_color(rgb(0x3a3a3a))
                .cursor_pointer()
                .hover(|el| el.bg(rgb(0x383838)))
                .text_xs()
                .child(format!("📁 {}", cull.dest_label))
                .on_click(cx.listener(|this, _, _, cx| this.change_cull_dest(cx))),
        )
        .child(
            div()
                .mt_2()
                .text_xs()
                .text_color(rgb(0x888888))
                .child("END CULLING"),
        )
        .child(
            div()
                .id("cull-refine")
                .debug_selector(|| "cull-refine".to_string())
                .px_2()
                .py_2()
                .rounded_sm()
                .bg(rgb(0x333333))
                .when(!is_running, |b| {
                    b.cursor_pointer().hover(|h| h.bg(rgb(0x3d3d3d)))
                })
                .child("New pass")
                .on_click(cx.listener(|this, _, _, cx| this.refine_cull_pass(cx))),
        )
        .when(cull.narrowed, |p| {
            p.child(
                div()
                    .id("cull-show-all")
                    .debug_selector(|| "cull-show-all".to_string())
                    .px_2()
                    .py_1()
                    .rounded_sm()
                    .bg(rgb(0x2c2c2c))
                    .cursor_pointer()
                    .hover(|h| h.bg(rgb(0x363636)))
                    .text_xs()
                    .text_color(rgb(0xaaaaaa))
                    .child("Show all photos")
                    .on_click(cx.listener(|this, _, _, cx| this.reset_cull_pool(cx))),
            )
        })
        .child(
            div()
                .id("cull-copy")
                .px_2()
                .py_2()
                .rounded_sm()
                .bg(rgb(0x2d4a3e))
                .when(!is_running, |b| {
                    b.cursor_pointer().hover(|h| h.bg(rgb(0x365b4c)))
                })
                .child("Copy selected")
                .on_click(cx.listener(|this, _, _, cx| this.start_cull_transfer(false, cx))),
        )
        .child(
            div()
                .id("cull-move")
                .px_2()
                .py_2()
                .rounded_sm()
                .bg(rgb(0xe67e22))
                .text_color(rgb(0x111111))
                .font_weight(gpui::FontWeight::SEMIBOLD)
                .when(!is_running, |b| {
                    b.cursor_pointer().hover(|h| h.bg(rgb(0xf39c12)))
                })
                .child("Move selected")
                .on_click(cx.listener(|this, _, _, cx| this.start_cull_transfer(true, cx))),
        )
        .when_some(cull.running, |el, (is_move, done, total)| {
            el.child(
                div()
                    .mt_2()
                    .p_2()
                    .rounded_sm()
                    .bg(rgb(0x1e1e1e))
                    .flex()
                    .flex_col()
                    .gap_1()
                    .child(div().text_xs().child(format!(
                        "{} {done}/{total}",
                        if is_move { "Moving" } else { "Copying" }
                    )))
                    .child(
                        div()
                            .id("cull-cancel")
                            .px_2()
                            .py_1()
                            .rounded_sm()
                            .bg(rgb(0x5a2a2a))
                            .cursor_pointer()
                            .text_xs()
                            .child("Cancel")
                            .on_click(cx.listener(|this, _, _, cx| this.cancel_cull_transfer(cx))),
                    ),
            )
        })
}
