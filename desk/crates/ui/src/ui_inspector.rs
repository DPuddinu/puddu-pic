mod compress;
mod review;

use std::sync::{Arc, LazyLock};

use gpui::{Context, FocusHandle, SharedString, div, img, prelude::*, px, rgb};
use puddupic_core::CullMark;

use crate::DeskRoot;
use crate::desk_upload::upload_sidebar;
use crate::state::{
    CompressSidebarInfo, CullSidebarInfo, GalleryUi, HeaderFilter, Mode, UploadSidebarInfo,
};
use crate::ui_gallery_sidebar::gallery_sidebar;

use compress::inspector_compress_section;
use review::{inspector_cull_section, inspector_review_filters};

pub(crate) fn desk_logo(edge: f32) -> impl IntoElement {
    static LOGO: LazyLock<Arc<gpui::Image>> = LazyLock::new(|| {
        Arc::new(gpui::Image::from_bytes(
            gpui::ImageFormat::Png,
            include_bytes!("../assets/desk.png").to_vec(),
        ))
    });
    img(LOGO.clone()).size(px(edge)).flex_shrink_0()
}

pub(crate) struct InspectorProps<'a> {
    pub(crate) folder_label: SharedString,
    pub(crate) mode: Mode,
    pub(crate) comparing: bool,
    pub(crate) current_name: &'a str,
    pub(crate) rating: Option<u8>,
    pub(crate) kept: bool,
    pub(crate) rejected: bool,
    pub(crate) pair_sync: bool,
    pub(crate) pair_count: usize,
    pub(crate) header_filter: HeaderFilter,
    pub(crate) kept_count: usize,
    pub(crate) unrated_count: usize,
    pub(crate) photo_count: usize,
    pub(crate) cull: Option<CullSidebarInfo>,
    pub(crate) compress: Option<CompressSidebarInfo>,
    pub(crate) upload: UploadSidebarInfo,
    pub(crate) gallery: GalleryUi,
    pub(crate) gallery_name_focus: FocusHandle,
    pub(crate) gallery_search_focus: FocusHandle,
    pub(crate) gallery_rename_focus: FocusHandle,
}

pub(crate) fn inspector(props: InspectorProps<'_>, cx: &mut Context<DeskRoot>) -> impl IntoElement {
    let InspectorProps {
        folder_label,
        mode,
        comparing,
        current_name,
        rating,
        kept,
        rejected,
        pair_sync,
        pair_count,
        header_filter,
        kept_count,
        unrated_count,
        photo_count,
        cull,
        compress,
        upload,
        gallery,
        gallery_name_focus,
        gallery_search_focus,
        gallery_rename_focus,
    } = props;
    div()
        .w(px(280.))
        .h_full()
        .flex()
        .flex_col()
        .gap_3()
        .bg(rgb(0x121212))
        .border_l_1()
        .border_color(rgb(0x242424))
        .p_4()
        .child(section_label(if comparing {
            "Compare"
        } else {
            mode.label()
        }))
        .when(mode != Mode::Galleries, |el| {
            el.child(inspector_folder_section(
                FolderSectionProps {
                    folder_label,
                    mode,
                    current_name,
                    rating,
                    kept,
                    rejected,
                    photo_count,
                    kept_count,
                    unrated_count,
                },
                cx,
            ))
        })
        .when(mode == Mode::Upload, |el| {
            el.child(upload_sidebar(upload, gallery_name_focus, cx))
        })
        .when(mode == Mode::Galleries, |el| {
            el.child(gallery_sidebar(
                gallery,
                gallery_search_focus,
                gallery_rename_focus,
                cx,
            ))
        })
        .when(mode == Mode::Review, |el| {
            el.child(inspector_review_filters(
                header_filter,
                pair_sync,
                pair_count,
                cx,
            ))
        })
        .when(mode == Mode::Review, |el| {
            let Some(cull) = cull else {
                return el;
            };
            el.child(inspector_cull_section(cull, cx))
        })
        .when(mode == Mode::Compress, |el| {
            let Some(comp) = compress else {
                return el;
            };
            el.child(inspector_compress_section(comp, cx))
        })
        .child(
            div()
                .mt_auto()
                .text_xs()
                .text_color(rgb(0x666666))
                .child(if comparing {
                    "Click pane + thumb · 🔒 lock · ←/→ or Q/E · Esc"
                } else {
                    "Ctrl+O · ←/→ or Q/E · Space keep · 1–5 · C compare"
                }),
        )
}

struct FolderSectionProps<'a> {
    folder_label: SharedString,
    mode: Mode,
    current_name: &'a str,
    rating: Option<u8>,
    kept: bool,
    rejected: bool,
    photo_count: usize,
    kept_count: usize,
    unrated_count: usize,
}

fn inspector_folder_section(
    props: FolderSectionProps<'_>,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let FolderSectionProps {
        folder_label,
        mode,
        current_name,
        rating,
        kept,
        rejected,
        photo_count,
        kept_count,
        unrated_count,
    } = props;
    let stars = (1..=5u8).map(|stars| {
        let on = rating.is_some_and(|value| value >= stars);
        div()
            .id(SharedString::from(format!("rate-{stars}")))
            .px_1()
            .text_lg()
            .cursor_pointer()
            .text_color(if on { rgb(0xe67e22) } else { rgb(0x5c5954) })
            .child(if on { "★" } else { "☆" })
            .on_click(cx.listener(move |this, _, _, cx| this.rate_current(stars, cx)))
    });
    let star_row = div().flex().gap_1().children(stars);
    div()
        .flex()
        .flex_col()
        .gap_3()
        .child(
            div()
                .id("open-folder")
                .mt(px(16.))
                .px_2()
                .py_2()
                .bg(rgb(0x1a1a1a))
                .border_1()
                .border_color(rgb(0x2a2a2a))
                .text_color(rgb(0xe8e6e1))
                .cursor_pointer()
                .hover(|el| el.border_color(rgb(0xe67e22)))
                .child(folder_label)
                .on_click(cx.listener(|this, _, _, cx| this.open_folder(cx))),
        )
        .when(!current_name.is_empty(), |el| {
            let el = el.child(
                div()
                    .text_color(rgb(0xf3f1ec))
                    .child(current_name.to_string()),
            );
            if mode != Mode::Review {
                el
            } else {
                el.child(star_row).child(
                    div()
                        .flex()
                        .gap_2()
                        .child(mark_button(
                            "mark-keep",
                            "Keep",
                            kept,
                            0x3d8b6e,
                            cx,
                            CullMark::Kept,
                        ))
                        .child(mark_button(
                            "mark-reject",
                            "Reject",
                            rejected,
                            0xc47a70,
                            cx,
                            CullMark::Rejected,
                        )),
                )
            }
        })
        .child(
            div()
                .mt(px(16.))
                .text_xs()
                .text_color(rgb(0x9a968e))
                .child(format!(
                    "{photo_count} visible · {kept_count} kept · {unrated_count} unrated"
                )),
        )
}

pub(crate) fn page_bar(
    active: Mode,
    folder_open: bool,
    photo_count: usize,
    cursor: usize,
    kept_count: usize,
    cx: &mut Context<DeskRoot>,
) -> impl IntoElement {
    let pages = Mode::all().into_iter().map(|mode| {
        let on = mode == active;
        let done = match mode {
            Mode::Review => folder_open && photo_count > 0 && !on,
            _ => false,
        };
        let detail = match mode {
            Mode::Review => {
                if photo_count == 0 {
                    "no frames".to_string()
                } else {
                    format!("{} / {photo_count} · {kept_count} kept", cursor + 1)
                }
            }
            Mode::Compress => "quality".to_string(),
            Mode::Upload => format!("{kept_count} ready"),
            Mode::Galleries => "remote".to_string(),
        };
        div()
            .id(SharedString::from(format!("page-{}", mode.label())))
            .flex_1()
            .h_full()
            .flex()
            .flex_col()
            .items_center()
            .justify_center()
            .gap_1()
            .cursor_pointer()
            .border_r_1()
            .border_color(rgb(0x1c1c1c))
            .when(on, |el| {
                el.bg(rgb(0x1a140e))
                    .text_color(rgb(0xe67e22))
                    .border_t_2()
                    .border_color(rgb(0xe67e22))
            })
            .when(!on && done, |el| el.text_color(rgb(0x3d8b6e)))
            .when(!on && !done, |el| el.text_color(rgb(0x7a776f)))
            .hover(|el| el.bg(rgb(0x161616)))
            .child(
                div()
                    .text_xs()
                    .font_weight(gpui::FontWeight::SEMIBOLD)
                    .child(mode.label()),
            )
            .child(div().text_xs().text_color(rgb(0x8d8a84)).child(detail))
            .on_click(cx.listener(move |this, _, _, cx| this.set_mode(mode, cx)))
    });

    div()
        .flex()
        .h(px(68.))
        .bg(rgb(0x101010))
        .border_t_1()
        .border_color(rgb(0x242424))
        .children(pages)
}

pub(crate) fn section_label(text: &'static str) -> impl IntoElement {
    div()
        .text_xs()
        .font_weight(gpui::FontWeight::SEMIBOLD)
        .text_color(rgb(0x9a968e))
        .child(text)
}

pub(crate) fn mark_button(
    id: &'static str,
    label: &'static str,
    on: bool,
    color: u32,
    cx: &mut Context<DeskRoot>,
    mark: CullMark,
) -> impl IntoElement {
    let ink = rgb(color);
    div()
        .id(id)
        .debug_selector(move || id.to_string())
        .flex_1()
        .py_2()
        .flex()
        .items_center()
        .justify_center()
        .border_1()
        .border_color(ink)
        .text_color(if on { rgb(0x111111) } else { ink })
        .when(on, |el| el.bg(ink))
        .when(!on, |el| el.bg(rgb(0x1a1a1a)))
        .cursor_pointer()
        .child(label)
        .on_click(cx.listener(move |this, _, _, cx| this.set_cull_mark(mark, cx)))
}
