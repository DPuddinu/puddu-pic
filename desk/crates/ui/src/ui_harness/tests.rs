use std::fs;

use gpui::TestAppContext;
use puddupic_core::{CullMark, PhotoId, decode_jpeg_bytes};

use super::assertions::EPS;
use super::fixtures::{make_jpeg_with_exif_orientation, make_render_image};
use super::DeskHarness;
use crate::{HeaderFilter, Mode, raster_to_render_image};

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
