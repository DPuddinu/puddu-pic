use std::sync::Arc;

use gpui::{Bounds, ObjectFit, Pixels, RenderImage};

use super::DeskHarness;

pub(super) const EPS: f32 = 1.5;

impl DeskHarness {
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
