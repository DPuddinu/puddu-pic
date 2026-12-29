use std::fs;
use std::path::PathBuf;
use std::sync::Arc;

use gpui::{
    AppContext, Bounds, Entity, Focusable, Modifiers, MouseButton, ObjectFit, Pixels, RenderImage,
    ScrollDelta, ScrollWheelEvent, TestAppContext, TouchPhase, VisualTestContext, WindowBounds,
    WindowOptions, point, px, size,
};
use image::{ImageEncoder, codecs::jpeg::JpegEncoder};
use puddupic_core::{CullMark, PhotoId, PhotoIndex, PhotoKind, PhotoMeta, Raster, decode_jpeg_bytes};

use super::{CompareSession, CullSession, DeskRoot, HeaderFilter, Mode, raster_to_render_image};

const EPS: f32 = 1.5;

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

    pub(super) fn painted_contain_bounds(
        &mut self,
        img_selector: &'static str,
        image: &Arc<RenderImage>,
    ) -> Bounds<Pixels> {
        let img_bounds = self.bounds(img_selector);
        ObjectFit::Contain.get_bounds(img_bounds, image.size(0))
    }

    pub(super) fn assert_contained_preview(
        &mut self,
        viewport_selector: &'static str,
        img_selector: &'static str,
        image: &Arc<RenderImage>,
    ) -> Bounds<Pixels> {
        let vp = self.bounds(viewport_selector);
        let img_bounds = self.bounds(img_selector);
        let painted = ObjectFit::Contain.get_bounds(img_bounds, image.size(0));

        let vp_w = f32::from(vp.size.width);
        let vp_h = f32::from(vp.size.height);
        assert!(
            vp_w > 100.0 && vp_h > 100.0,
            "viewport `{viewport_selector}` too small: {vp:?}"
        );

        let img_w = f32::from(img_bounds.size.width);
        let img_h = f32::from(img_bounds.size.height);
        assert!(
            img_w <= vp_w + EPS && img_h <= vp_h + EPS,
            "image element `{img_selector}` ({img_w}x{img_h}) overflowed viewport `{viewport_selector}` ({vp_w}x{vp_h})"
        );

        let painted_w = f32::from(painted.size.width);
        let painted_h = f32::from(painted.size.height);
        assert!(
            painted_w > 0.0 && painted_h > 0.0,
            "painted image `{img_selector}` collapsed: {painted:?}"
        );
        assert!(
            f32::from(painted.origin.x) >= f32::from(vp.origin.x) - EPS
                && f32::from(painted.origin.y) >= f32::from(vp.origin.y) - EPS
                && f32::from(painted.origin.x + painted.size.width)
                    <= f32::from(vp.origin.x + vp.size.width) + EPS
                && f32::from(painted.origin.y + painted.size.height)
                    <= f32::from(vp.origin.y + vp.size.height) + EPS,
            "painted image `{img_selector}` ({painted:?}) clipped outside viewport `{viewport_selector}` ({vp:?})"
        );

        let natural = image.size(0);
        let expected_ratio = u32::from(natural.width) as f32 / u32::from(natural.height) as f32;
        let actual_ratio = painted_w / painted_h;
        assert!(
            (actual_ratio - expected_ratio).abs() <= 0.01,
            "aspect ratio mismatch for `{img_selector}`: expected {expected_ratio:.4}, got {actual_ratio:.4} (painted {painted_w}x{painted_h})"
        );

        let touches_width = (vp_w - painted_w).abs() <= EPS;
        let touches_height = (vp_h - painted_h).abs() <= EPS;
        assert!(
            touches_width || touches_height,
            "painted image `{img_selector}` ({painted_w}x{painted_h}) did not fit tightly to viewport `{viewport_selector}` ({vp_w}x{vp_h})"
        );

        let vp_cx = f32::from(vp.origin.x) + vp_w / 2.0;
        let vp_cy = f32::from(vp.origin.y) + vp_h / 2.0;
        let p_cx = f32::from(painted.origin.x) + painted_w / 2.0;
        let p_cy = f32::from(painted.origin.y) + painted_h / 2.0;
        assert!(
            (vp_cx - p_cx).abs() <= EPS && (vp_cy - p_cy).abs() <= EPS,
            "painted image `{img_selector}` not centered in `{viewport_selector}`: painted center ({p_cx}, {p_cy}) vs viewport center ({vp_cx}, {vp_cy})"
        );

        painted
    }
}

pub(super) fn make_render_image(width: u32, height: u32) -> Arc<RenderImage> {
    let bgra = vec![128u8; (width as usize) * (height as usize) * 4];
    raster_to_render_image(Raster {
        width,
        height,
        bgra,
    })
    .unwrap()
}

fn make_photo_meta(id: u32, name: &str) -> PhotoMeta {
    PhotoMeta {
        id: PhotoId(id),
        path: PathBuf::from("shoot").join(name),
        kind: PhotoKind::Jpeg,
        mtime: None,
        size: 1024,
        rating: None,
        rating_loaded: true,
        cull: None,
        pair: None,
    }
}

fn make_jpeg_with_exif_orientation(width: u32, height: u32, orientation: u16) -> Vec<u8> {
    let rgb = vec![180u8; (width as usize) * (height as usize) * 3];
    let mut jpeg = Vec::new();
    JpegEncoder::new_with_quality(&mut jpeg, 85)
        .write_image(&rgb, width, height, image::ExtendedColorType::Rgb8)
        .unwrap();

    let mut tiff = Vec::new();
    tiff.extend_from_slice(b"MM");
    tiff.extend_from_slice(&42u16.to_be_bytes());
    tiff.extend_from_slice(&8u32.to_be_bytes());
    tiff.extend_from_slice(&1u16.to_be_bytes());
    tiff.extend_from_slice(&0x0112u16.to_be_bytes());
    tiff.extend_from_slice(&3u16.to_be_bytes());
    tiff.extend_from_slice(&1u32.to_be_bytes());
    tiff.extend_from_slice(&orientation.to_be_bytes());
    tiff.extend_from_slice(&0u16.to_be_bytes());
    tiff.extend_from_slice(&0u32.to_be_bytes());

    let mut payload = Vec::new();
    payload.extend_from_slice(b"Exif\0\0");
    payload.extend_from_slice(&tiff);
    let seg_len = (payload.len() + 2) as u16;

    let mut out = Vec::with_capacity(jpeg.len() + payload.len() + 4);
    out.extend_from_slice(&jpeg[..2]);
    out.extend_from_slice(&[0xff, 0xe1]);
    out.extend_from_slice(&seg_len.to_be_bytes());
    out.extend_from_slice(&payload);
    out.extend_from_slice(&jpeg[2..]);
    out
}

#[gpui::test]
fn review_initial_vertical_photo_preserves_aspect_ratio_and_fits_viewport(cx: &mut TestAppContext) {
    let mut h = DeskHarness::open_default(cx);
    let portrait = make_render_image(1000, 1500);
    h.set_review_preview(portrait.clone());

    let vp = h.bounds("stage-viewport");
    let painted = h.assert_contained_preview("stage-viewport", "preview-image", &portrait);

    assert!(
        f32::from(painted.size.width) < f32::from(painted.size.height),
        "vertical photo should render taller than wide, got {:?}",
        painted.size
    );
    assert!(
        f32::from(painted.size.width) < f32::from(vp.size.width) - 50.0,
        "vertical photo should letterbox horizontally in landscape viewport, got {:?} in {:?}",
        painted.size,
        vp.size
    );
}

#[gpui::test]
fn review_zoom_in_and_out_scales_vertical_photo_continuously(cx: &mut TestAppContext) {
    let mut h = DeskHarness::open_default(cx);
    let portrait = make_render_image(1000, 1500);
    h.set_review_preview(portrait.clone());

    let initial = h.assert_contained_preview("stage-viewport", "preview-image", &portrait);
    assert!((h.zoom() - 1.0).abs() < 1e-4);

    for _ in 0..3 {
        h.scroll_stage(20.0);
        let zoom = h.zoom();
        assert!(zoom > 1.1, "expected scroll up to zoom in, got {zoom}");

        let zoomed = h.painted_contain_bounds("preview-image", &portrait);
        let expected_w = f32::from(initial.size.width) * zoom;
        let expected_h = f32::from(initial.size.height) * zoom;
        let actual_ratio = f32::from(zoomed.size.width) / f32::from(zoomed.size.height);
        assert!(
            (actual_ratio - (1000.0 / 1500.0)).abs() <= 0.01,
            "zoomed aspect ratio drifted: {actual_ratio:.4}"
        );
        assert!(
            (f32::from(zoomed.size.width) - expected_w).abs() <= EPS
                && (f32::from(zoomed.size.height) - expected_h).abs() <= EPS,
            "zoomed size {:?} did not scale continuously by {zoom}x from initial {:?}",
            zoomed.size,
            initial.size
        );
    }

    for _ in 0..3 {
        h.scroll_stage(-20.0);
    }
    assert!((h.zoom() - 1.0).abs() < 1e-4);
    let reset = h.assert_contained_preview("stage-viewport", "preview-image", &portrait);
    assert!(
        (f32::from(reset.size.width) - f32::from(initial.size.width)).abs() <= EPS
            && (f32::from(reset.size.height) - f32::from(initial.size.height)).abs() <= EPS,
        "zoom reset size {:?} differed from initial {:?}",
        reset.size,
        initial.size
    );
}

#[gpui::test]
fn review_navigation_resets_zoom_and_keeps_vertical_aspect_ratio(cx: &mut TestAppContext) {
    let mut h = DeskHarness::open_default(cx);
    let landscape = make_render_image(1500, 1000);
    let portrait = make_render_image(1000, 1500);
    h.set_review_photos(vec![landscape.clone(), portrait.clone()]);

    h.assert_contained_preview("stage-viewport", "preview-image", &landscape);
    h.scroll_stage(20.0);
    assert!(h.zoom() > 1.1);

    h.next_photo();
    assert!((h.zoom() - 1.0).abs() < 1e-4);
    let painted = h.assert_contained_preview("stage-viewport", "preview-image", &portrait);
    assert!(f32::from(painted.size.width) < f32::from(painted.size.height));
}

#[gpui::test]
fn review_all_aspect_ratios_fit_viewport_without_clipping(cx: &mut TestAppContext) {
    let mut h = DeskHarness::open_default(cx);
    let cases = [
        (1000, 1500),
        (600, 1800),
        (1000, 1000),
        (1500, 1000),
        (2400, 800),
    ];

    for (win_w, win_h) in [(1440., 900.), (960., 1200.)] {
        h.resize(win_w, win_h);
        for (img_w, img_h) in cases {
            let image = make_render_image(img_w, img_h);
            h.set_review_preview(image.clone());
            h.assert_contained_preview("stage-viewport", "preview-image", &image);
        }
    }
}

#[gpui::test]
fn stage_modes_preserve_vertical_aspect_ratio(cx: &mut TestAppContext) {
    let mut h = DeskHarness::open_default(cx);
    let portrait = make_render_image(1000, 1500);
    h.set_review_preview(portrait.clone());

    for mode in [Mode::Review, Mode::Compress, Mode::Upload] {
        h.set_mode(mode);
        let painted = h.assert_contained_preview("stage-viewport", "preview-image", &portrait);
        assert!(f32::from(painted.size.width) < f32::from(painted.size.height));
    }
}

#[gpui::test]
fn review_fallback_thumb_preserves_vertical_aspect_ratio_and_zoom(cx: &mut TestAppContext) {
    let mut h = DeskHarness::open_default(cx);
    let portrait_thumb = make_render_image(85, 128);
    h.set_review_fallback_thumb(portrait_thumb.clone());

    let initial = h.assert_contained_preview("stage-viewport", "preview-image", &portrait_thumb);
    assert!(f32::from(initial.size.width) < f32::from(initial.size.height));

    h.scroll_stage(20.0);
    let zoom = h.zoom();
    assert!(zoom > 1.1);
    let zoomed = h.painted_contain_bounds("preview-image", &portrait_thumb);
    assert!(
        (f32::from(zoomed.size.width) - f32::from(initial.size.width) * zoom).abs() <= EPS
            && (f32::from(zoomed.size.height) - f32::from(initial.size.height) * zoom).abs() <= EPS
    );
}

#[gpui::test]
fn compare_mode_preserves_aspect_ratio_for_vertical_and_horizontal_photos(cx: &mut TestAppContext) {
    let mut h = DeskHarness::open_default(cx);
    let portrait = make_render_image(1000, 1500);
    let landscape = make_render_image(1500, 1000);
    h.set_compare_previews(portrait.clone(), landscape.clone());

    for (win_w, win_h) in [(1440., 900.), (960., 1200.)] {
        h.resize(win_w, win_h);
        let painted_a =
            h.assert_contained_preview("compare-pane-a", "compare-pane-a-image", &portrait);
        let painted_b =
            h.assert_contained_preview("compare-pane-b", "compare-pane-b-image", &landscape);

        assert!(f32::from(painted_a.size.width) < f32::from(painted_a.size.height));
        assert!(f32::from(painted_b.size.width) > f32::from(painted_b.size.height));
    }
}

#[gpui::test]
fn review_exif_rotated_vertical_jpeg_renders_vertically(cx: &mut TestAppContext) {
    let jpeg = make_jpeg_with_exif_orientation(300, 200, 6);
    let raster = decode_jpeg_bytes(&jpeg, 1600).unwrap();
    assert_eq!((raster.width, raster.height), (200, 300));
    let image = raster_to_render_image(raster).unwrap();

    let mut h = DeskHarness::open_default(cx);
    h.set_review_preview(image.clone());
    let painted = h.assert_contained_preview("stage-viewport", "preview-image", &image);
    assert!(f32::from(painted.size.width) < f32::from(painted.size.height));
}

#[gpui::test]
fn header_filter_is_saved_and_restored_at_startup(cx: &mut TestAppContext) {
    let dir = std::env::temp_dir().join(format!(
        "puddupic-ui-filter-restore-{}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&dir);
    let prefs_path = dir.join("prefs.json");

    {
        let mut h = DeskHarness::open_with_prefs(cx, prefs_path.clone());
        assert_eq!(h.header_filter(), HeaderFilter::All);
        h.click("filter-RAW");
        assert_eq!(h.header_filter(), HeaderFilter::Raw);
    }

    {
        let mut h = DeskHarness::open_with_prefs(cx, prefs_path.clone());
        assert_eq!(h.header_filter(), HeaderFilter::Raw);
        h.set_mixed_index();
        assert_eq!(h.visible_len(), 1);
        h.click("filter-JPEG");
        assert_eq!(h.header_filter(), HeaderFilter::Jpeg);
        assert_eq!(h.visible_len(), 1);
        h.click("filter-Kept");
        assert_eq!(h.header_filter(), HeaderFilter::Kept);
    }

    {
        let mut h = DeskHarness::open_with_prefs(cx, prefs_path.clone());
        assert_eq!(h.header_filter(), HeaderFilter::Kept);
        h.click("filter-Unrated");
        assert_eq!(h.header_filter(), HeaderFilter::Unrated);
    }

    {
        let mut h = DeskHarness::open_with_prefs(cx, prefs_path.clone());
        assert_eq!(h.header_filter(), HeaderFilter::Unrated);
        h.click("filter-All");
        assert_eq!(h.header_filter(), HeaderFilter::All);
    }

    {
        let mut h = DeskHarness::open_with_prefs(cx, prefs_path.clone());
        assert_eq!(h.header_filter(), HeaderFilter::All);
    }

    let _ = fs::remove_dir_all(&dir);
}

#[gpui::test]
fn invalid_saved_filter_falls_back_to_all_at_startup(cx: &mut TestAppContext) {
    let dir = std::env::temp_dir().join(format!(
        "puddupic-ui-filter-invalid-{}",
        std::process::id()
    ));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let prefs_path = dir.join("prefs.json");
    fs::write(&prefs_path, br#"{"header_filter":"unknown"}"#).unwrap();

    let mut h = DeskHarness::open_with_prefs(cx, prefs_path);
    assert_eq!(h.header_filter(), HeaderFilter::All);

    let _ = fs::remove_dir_all(&dir);
}

#[gpui::test]
fn kept_photos_persist_across_new_pass_show_all_and_other_buttons_until_rejected(
    cx: &mut TestAppContext,
) {
    let mut h = DeskHarness::open_default(cx);
    let photos = (0..5).map(|_| make_render_image(1200, 800)).collect();
    h.set_review_photos(photos);
    h.enable_cull_session();

    h.next_photo();
    assert_eq!(h.current_photo_id(), Some(PhotoId(1)));
    h.click("mark-keep");
    assert_eq!(h.cull_mark(PhotoId(1)), Some(CullMark::Kept));

    h.click("mark-keep");
    assert_eq!(h.cull_mark(PhotoId(1)), None);

    h.toggle_keep();
    assert_eq!(h.cull_mark(PhotoId(1)), Some(CullMark::Kept));

    h.next_photo();
    h.next_photo();
    assert_eq!(h.current_photo_id(), Some(PhotoId(3)));
    h.toggle_keep();
    assert_eq!(h.cull_mark(PhotoId(3)), Some(CullMark::Kept));
    assert_eq!(h.kept_count(), 2);

    h.deselect_all();
    assert_eq!(h.cull_mark(PhotoId(1)), Some(CullMark::Kept));
    assert_eq!(h.cull_mark(PhotoId(3)), Some(CullMark::Kept));
    assert_eq!(h.kept_count(), 2);

    h.click("cull-refine");
    assert_eq!(h.cull_pass(), 2);
    assert!(h.cull_narrowed());
    assert_eq!(h.visible_len(), 2);
    assert_eq!(h.kept_count(), 2);
    assert_eq!(h.cull_mark(PhotoId(1)), Some(CullMark::Kept));
    assert_eq!(h.cull_mark(PhotoId(3)), Some(CullMark::Kept));
    assert_eq!(h.current_photo_id(), Some(PhotoId(1)));

    h.next_photo();
    assert_eq!(h.current_photo_id(), Some(PhotoId(3)));

    h.click("cull-show-all");
    assert!(!h.cull_narrowed());
    assert_eq!(h.cull_pass(), 2);
    assert_eq!(h.visible_len(), 5);
    assert_eq!(h.current_photo_id(), Some(PhotoId(3)));
    assert_eq!(h.kept_count(), 2);
    assert_eq!(h.cull_mark(PhotoId(1)), Some(CullMark::Kept));
    assert_eq!(h.cull_mark(PhotoId(3)), Some(CullMark::Kept));

    h.click("filter-Kept");
    assert_eq!(h.visible_len(), 2);
    assert_eq!(h.current_photo_id(), Some(PhotoId(3)));
    h.click("filter-All");
    assert_eq!(h.visible_len(), 5);
    assert_eq!(h.current_photo_id(), Some(PhotoId(3)));
    assert_eq!(h.kept_count(), 2);

    h.click("mark-reject");
    assert_eq!(h.cull_mark(PhotoId(3)), Some(CullMark::Rejected));
    assert_eq!(h.cull_mark(PhotoId(1)), Some(CullMark::Kept));
    assert_eq!(h.kept_count(), 1);

    h.click("cull-refine");
    assert_eq!(h.cull_pass(), 3);
    assert!(h.cull_narrowed());
    assert_eq!(h.visible_len(), 1);
    assert_eq!(h.current_photo_id(), Some(PhotoId(1)));
    assert_eq!(h.kept_count(), 1);
    assert_eq!(h.cull_mark(PhotoId(1)), Some(CullMark::Kept));
    assert_eq!(h.cull_mark(PhotoId(3)), Some(CullMark::Rejected));
}
