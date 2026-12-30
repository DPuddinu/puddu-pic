mod assertions;
mod fixtures;
mod tests;

use std::path::PathBuf;
use std::sync::Arc;

use gpui::{
    AppContext, Bounds, Entity, Focusable, Modifiers, MouseButton, Pixels, RenderImage,
    ScrollDelta, ScrollWheelEvent, TestAppContext, TouchPhase, VisualTestContext, WindowBounds,
    WindowOptions, point, px, size,
};
use puddupic_core::{CullMark, PhotoId, PhotoIndex, PhotoKind};

use super::{CompareSession, CullSession, DeskRoot, HeaderFilter, Mode};
use fixtures::make_photo_meta;

pub(super) struct DeskHarness {
    pub(super) root: Entity<DeskRoot>,
    pub(super) cx: VisualTestContext,
}

impl DeskHarness {
    pub(super) fn open(cx: &mut TestAppContext, width: f32, height: f32) -> Self {
        let bounds = Bounds::new(point(px(0.), px(0.)), size(px(width), px(height)));
        let window = cx.update(|cx| {
            cx.open_window(
                WindowOptions {
                    window_bounds: Some(WindowBounds::Windowed(bounds)),
                    ..Default::default()
                },
                |window, cx| {
                    let root = cx.new(DeskRoot::new);
                    window.focus(&root.focus_handle(cx));
                    root
                },
            )
            .unwrap()
        });
        let root = window.root(cx).unwrap();
        let visual_cx = VisualTestContext::from_window(window.into(), cx);
        visual_cx.run_until_parked();
        let mut harness = Self {
            root,
            cx: visual_cx,
        };
        harness.redraw();
        harness
    }

    pub(super) fn open_default(cx: &mut TestAppContext) -> Self {
        Self::open(cx, 1440., 900.)
    }

    pub(super) fn open_with_prefs(cx: &mut TestAppContext, prefs_path: PathBuf) -> Self {
        let bounds = Bounds::new(point(px(0.), px(0.)), size(px(1440.), px(900.)));
        let window = cx.update(|cx| {
            cx.open_window(
                WindowOptions {
                    window_bounds: Some(WindowBounds::Windowed(bounds)),
                    ..Default::default()
                },
                move |window, cx| {
                    let root = cx.new(|cx| DeskRoot::from_prefs_path(Some(prefs_path), cx));
                    window.focus(&root.focus_handle(cx));
                    root
                },
            )
            .unwrap()
        });
        let root = window.root(cx).unwrap();
        let visual_cx = VisualTestContext::from_window(window.into(), cx);
        visual_cx.run_until_parked();
        let mut harness = Self {
            root,
            cx: visual_cx,
        };
        harness.redraw();
        harness
    }

    pub(super) fn click(&mut self, selector: &'static str) {
        let target = self.bounds(selector);
        let center = point(
            target.origin.x + target.size.width / 2.0,
            target.origin.y + target.size.height / 2.0,
        );
        self.cx
            .simulate_mouse_down(center, MouseButton::Left, Modifiers::none());
        self.cx
            .simulate_mouse_up(center, MouseButton::Left, Modifiers::none());
        self.redraw();
    }

    pub(super) fn header_filter(&mut self) -> HeaderFilter {
        let root = self.root.clone();
        self.cx.update(|_, cx| root.read(cx).state.header_filter)
    }

    pub(super) fn visible_len(&mut self) -> usize {
        let root = self.root.clone();
        self.cx.update(|_, cx| root.read(cx).state.visible.len())
    }

    pub(super) fn set_mixed_index(&mut self) {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.update(cx, |this, cx| {
                let mut raw = make_photo_meta(1, "photo-1.cr3");
                raw.kind = PhotoKind::Raw;
                this.state.index = PhotoIndex::from_photos(
                    PathBuf::from("shoot"),
                    vec![make_photo_meta(0, "photo-0.jpg"), raw],
                );
                this.state.rebuild_visible();
                cx.notify();
            });
        });
        self.redraw();
    }

    pub(super) fn redraw(&mut self) {
        self.cx.update(|window, cx| {
            window.refresh();
            let _ = window.draw(cx);
        });
        self.cx.run_until_parked();
    }

    pub(super) fn resize(&mut self, width: f32, height: f32) {
        self.cx.simulate_resize(size(px(width), px(height)));
        self.redraw();
    }

    pub(super) fn set_mode(&mut self, mode: Mode) {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.update(cx, |this, cx| {
                this.state.mode = mode;
                cx.notify();
            });
        });
        self.redraw();
    }

    pub(super) fn set_review_photos(&mut self, images: Vec<Arc<RenderImage>>) {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.update(cx, |this, cx| {
                let metas = (0..images.len())
                    .map(|i| make_photo_meta(i as u32, &format!("photo-{i}.jpg")))
                    .collect();
                this.state.mode = Mode::Review;
                this.state.compare = None;
                this.state.index = PhotoIndex::from_photos(PathBuf::from("shoot"), metas);
                this.state.visible = (0..images.len()).collect();
                this.state.cursor = 0;
                this.state.previews.clear();
                this.state.preview_order.clear();
                for (i, image) in images.iter().enumerate() {
                    this.state.insert_preview(PhotoId(i as u32), image.clone());
                }
                this.state.preview = images.first().cloned();
                this.state.thumbs.clear();
                this.state.reset_zoom();
                cx.notify();
            });
        });
        self.redraw();
    }

    pub(super) fn set_review_preview(&mut self, image: Arc<RenderImage>) {
        self.set_review_photos(vec![image]);
    }

    pub(super) fn set_review_fallback_thumb(&mut self, thumb: Arc<RenderImage>) {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.update(cx, |this, cx| {
                let meta = make_photo_meta(0, "photo.jpg");
                this.state.mode = Mode::Review;
                this.state.compare = None;
                this.state.index = PhotoIndex::from_photos(PathBuf::from("shoot"), vec![meta]);
                this.state.visible = vec![0];
                this.state.cursor = 0;
                this.state.preview = None;
                this.state.previews.clear();
                this.state.preview_order.clear();
                this.state.thumbs.clear();
                this.state.thumbs.insert(PhotoId(0), thumb);
                this.state.reset_zoom();
                cx.notify();
            });
        });
        self.redraw();
    }

    pub(super) fn set_compare_previews(&mut self, a: Arc<RenderImage>, b: Arc<RenderImage>) {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.update(cx, |this, cx| {
                let metas = vec![make_photo_meta(0, "a.jpg"), make_photo_meta(1, "b.jpg")];
                this.state.mode = Mode::Review;
                this.state.index = PhotoIndex::from_photos(PathBuf::from("shoot"), metas);
                this.state.visible = vec![0, 1];
                this.state.cursor = 0;
                this.state.reset_zoom();
                this.state.compare = Some(CompareSession {
                    a: PhotoId(0),
                    b: PhotoId(1),
                    locked_a: false,
                    locked_b: false,
                    selected: None,
                    preview_a: Some(a),
                    preview_b: Some(b),
                    preview_gen: 1,
                });
                cx.notify();
            });
        });
        self.redraw();
    }

    pub(super) fn next_photo(&mut self) {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.update(cx, |this, cx| {
                this.next_photo(cx);
            });
        });
        self.redraw();
    }

    pub(super) fn enable_cull_session(&mut self) {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.update(cx, |this, cx| {
                this.state.cull = Some(CullSession {
                    dest_dir: PathBuf::from("shoot_selects"),
                    pass: 1,
                    pool: None,
                    running: None,
                });
                cx.notify();
            });
        });
        self.redraw();
    }

    pub(super) fn toggle_keep(&mut self) {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.update(cx, |this, cx| {
                this.toggle_keep(cx);
            });
        });
        self.redraw();
    }

    pub(super) fn deselect_all(&mut self) {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.update(cx, |this, cx| {
                this.deselect_all(cx);
            });
        });
        self.redraw();
    }

    pub(super) fn current_photo_id(&mut self) -> Option<PhotoId> {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            let state = &root.read(cx).state;
            state.visible_meta(state.cursor).map(|m| m.id)
        })
    }

    pub(super) fn cull_mark(&mut self, id: PhotoId) -> Option<CullMark> {
        let root = self.root.clone();
        self.cx
            .update(|_, cx| root.read(cx).state.index.get(id).and_then(|m| m.cull))
    }

    pub(super) fn kept_count(&mut self) -> usize {
        let root = self.root.clone();
        self.cx
            .update(|_, cx| root.read(cx).state.index.kept_count())
    }

    pub(super) fn cull_pass(&mut self) -> u32 {
        let root = self.root.clone();
        self.cx
            .update(|_, cx| root.read(cx).state.cull.as_ref().map_or(0, |c| c.pass))
    }

    pub(super) fn cull_narrowed(&mut self) -> bool {
        let root = self.root.clone();
        self.cx.update(|_, cx| {
            root.read(cx)
                .state
                .cull
                .as_ref()
                .is_some_and(|c| c.pool.is_some())
        })
    }

    pub(super) fn zoom(&mut self) -> f32 {
        let root = self.root.clone();
        self.cx.update(|_, cx| root.read(cx).state.zoom)
    }

    pub(super) fn scroll_stage(&mut self, delta_y: f32) {
        let vp = self.bounds("stage-viewport");
        let center = point(
            vp.origin.x + vp.size.width / 2.0,
            vp.origin.y + vp.size.height / 2.0,
        );
        self.cx.simulate_event(ScrollWheelEvent {
            position: center,
            delta: ScrollDelta::Pixels(point(px(0.), px(delta_y))),
            modifiers: Modifiers::none(),
            touch_phase: TouchPhase::Moved,
        });
        self.redraw();
    }

    pub(super) fn bounds(&mut self, selector: &'static str) -> Bounds<Pixels> {
        self.cx
            .debug_bounds(selector)
            .unwrap_or_else(|| panic!("missing debug bounds for selector `{selector}`"))
    }
}
