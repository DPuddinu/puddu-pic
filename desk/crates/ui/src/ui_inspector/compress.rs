use gpui::{Context, SharedString, div, prelude::*, rgb};

use crate::DeskRoot;
use crate::state::CompressSidebarInfo;

pub(super) fn inspector_compress_section(
    comp: CompressSidebarInfo,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let is_running = comp.running.is_some();
    div()
        .mt_5()
        .flex()
        .flex_col()
        .gap_2()
        .child(inspector_compress_options(&comp, is_running, cx))
        .when(comp.kept_count > 0, |p| {
            p.child(
                div()
                    .id("compress-scope")
                    .mt_1()
                    .px_2()
                    .py_1()
                    .rounded_sm()
                    .bg(rgb(0x2f2f2f))
                    .border_1()
                    .border_color(if comp.kept_only {
                        rgb(0xe67e22)
                    } else {
                        rgb(0x3a3a3a)
                    })
                    .when(!is_running, |b| {
                        b.cursor_pointer().hover(|h| h.bg(rgb(0x383838)))
                    })
                    .text_xs()
                    .child(if comp.kept_only {
                        format!("Scope: Selected ({})", comp.kept_count)
                    } else {
                        "Scope: Visible strip".to_string()
                    })
                    .on_click(cx.listener(|this, _, _, cx| this.toggle_compress_kept_only(cx))),
            )
        })
        .child(
            div()
                .mt_1()
                .text_xs()
                .text_color(rgb(0x888888))
                .child("DESTINATION"),
        )
        .child(
            div()
                .id("compress-dest")
                .px_2()
                .py_2()
                .rounded_sm()
                .bg(rgb(0x2f2f2f))
                .border_1()
                .border_color(rgb(0x3a3a3a))
                .when(!is_running, |b| {
                    b.cursor_pointer().hover(|h| h.bg(rgb(0x383838)))
                })
                .text_xs()
                .child(format!("📁 {}", comp.dest_label))
                .on_click(cx.listener(|this, _, _, cx| this.change_compress_dest(cx))),
        )
        .child(
            div()
                .id("compress-run")
                .mt_1()
                .px_2()
                .py_2()
                .rounded_sm()
                .bg(rgb(0xe67e22))
                .text_color(rgb(0x111111))
                .font_weight(gpui::FontWeight::SEMIBOLD)
                .when(!is_running, |b| {
                    b.cursor_pointer().hover(|h| h.bg(rgb(0xf39c12)))
                })
                .child("Compress")
                .on_click(cx.listener(|this, _, _, cx| this.start_compress(cx))),
        )
        .when_some(comp.running, |p, (done, total)| {
            p.child(
                div()
                    .mt_1()
                    .p_2()
                    .rounded_sm()
                    .bg(rgb(0x1e1e1e))
                    .flex()
                    .flex_col()
                    .gap_1()
                    .child(div().text_xs().child(format!("Compressing {done}/{total}")))
                    .child(
                        div()
                            .id("compress-cancel")
                            .px_2()
                            .py_1()
                            .rounded_sm()
                            .bg(rgb(0x5a2a2a))
                            .cursor_pointer()
                            .text_xs()
                            .child("Cancel")
                            .on_click(cx.listener(|this, _, _, cx| this.cancel_compress(cx))),
                    ),
            )
        })
}

fn inspector_compress_options(
    comp: &CompressSidebarInfo,
    is_running: bool,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let q_buttons = [75u8, 85, 92].into_iter().map(|q| {
        let on = comp.quality == q;
        div()
            .id(SharedString::from(format!("q-{q}")))
            .flex_1()
            .py_1()
            .rounded_sm()
            .text_xs()
            .flex()
            .items_center()
            .justify_center()
            .when(!is_running, |b| b.cursor_pointer())
            .when(on, |b| {
                b.bg(rgb(0xe67e22))
                    .text_color(rgb(0x111111))
                    .font_weight(gpui::FontWeight::SEMIBOLD)
            })
            .when(!on, |b| {
                b.bg(rgb(0x2f2f2f))
                    .text_color(rgb(0xaaaaaa))
                    .hover(|h| h.bg(rgb(0x383838)))
            })
            .child(format!("Q{q}"))
            .on_click(cx.listener(move |this, _, _, cx| this.set_compress_quality(q, cx)))
    });
    let edge_buttons = [(1600u32, "1600"), (2048, "2048"), (3000, "3000"), (0, "Orig")]
        .into_iter()
        .map(|(edge, label)| {
            let on = comp.max_long_edge == edge;
            div()
                .id(SharedString::from(format!("edge-{edge}")))
                .flex_1()
                .py_1()
                .rounded_sm()
                .text_xs()
                .flex()
                .items_center()
                .justify_center()
                .when(!is_running, |b| b.cursor_pointer())
                .when(on, |b| {
                    b.bg(rgb(0xe67e22))
                        .text_color(rgb(0x111111))
                        .font_weight(gpui::FontWeight::SEMIBOLD)
                })
                .when(!on, |b| {
                    b.bg(rgb(0x2f2f2f))
                        .text_color(rgb(0xaaaaaa))
                        .hover(|h| h.bg(rgb(0x383838)))
                })
                .child(label)
                .on_click(cx.listener(move |this, _, _, cx| this.set_compress_edge(edge, cx)))
        });
    div()
        .flex()
        .flex_col()
        .gap_2()
        .child(
            div()
                .text_xs()
                .text_color(rgb(0x888888))
                .child("JPEG QUALITY"),
        )
        .child(div().flex().gap_1().children(q_buttons))
        .child(
            div()
                .mt_1()
                .text_xs()
                .text_color(rgb(0x888888))
                .child("MAX LONG EDGE"),
        )
        .child(div().flex().gap_1().children(edge_buttons))
}
