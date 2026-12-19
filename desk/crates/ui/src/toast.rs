use std::time::Duration;

use gpui::{Animation, AnimationExt, SharedString, div, prelude::*, px, rgb};

pub const TOAST_ENTER_MS: u64 = 180;
pub const TOAST_EXIT_MS: u64 = 180;
pub const TOAST_DEFAULT_DURATION_MS: u64 = 4200;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToastPhase {
    Hidden,
    Entering,
    Visible,
    Exiting,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(dead_code)]
pub enum ToastVariant {
    Error,
    Success,
    Info,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[allow(dead_code)]
pub enum ToastPosition {
    Bottom,
    Top,
}

#[derive(Debug, Clone, PartialEq)]
pub struct ToastStyle {
    pub background: u32,
    pub text: u32,
    pub border: u32,
    pub padding_x: f32,
    pub padding_y: f32,
    pub font_px: f32,
    pub max_width: f32,
    pub duration: Duration,
    pub position: ToastPosition,
}

impl ToastStyle {
    pub fn error() -> Self {
        Self {
            background: 0x2a1614,
            text: 0xf0d2cd,
            border: 0xc47a70,
            padding_x: 14.0,
            padding_y: 10.0,
            font_px: 13.0,
            max_width: 420.0,
            duration: Duration::from_millis(TOAST_DEFAULT_DURATION_MS),
            position: ToastPosition::Bottom,
        }
    }

    pub fn success() -> Self {
        Self {
            background: 0x14241e,
            text: 0xd5efe4,
            border: 0x3d8b6e,
            ..Self::error()
        }
    }

    pub fn info() -> Self {
        Self {
            background: 0x1a1a1a,
            text: 0xe8e6e1,
            border: 0xe67e22,
            ..Self::error()
        }
    }

    pub fn for_variant(variant: ToastVariant) -> Self {
        match variant {
            ToastVariant::Error => Self::error(),
            ToastVariant::Success => Self::success(),
            ToastVariant::Info => Self::info(),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct ToastRequest {
    pub message: String,
    pub variant: ToastVariant,
    pub style: ToastStyle,
}

impl ToastRequest {
    pub fn error(message: impl Into<String>) -> Self {
        Self::with_variant(message, ToastVariant::Error)
    }

    pub fn success(message: impl Into<String>) -> Self {
        Self::with_variant(message, ToastVariant::Success)
    }

    #[allow(dead_code)]
    pub fn info(message: impl Into<String>) -> Self {
        Self::with_variant(message, ToastVariant::Info)
    }

    pub fn with_variant(message: impl Into<String>, variant: ToastVariant) -> Self {
        Self {
            message: message.into(),
            variant,
            style: ToastStyle::for_variant(variant),
        }
    }
}

#[derive(Debug, Clone)]
pub struct ToastHost {
    pub phase: ToastPhase,
    pub generation: u64,
    pub message: String,
    pub style: ToastStyle,
    elapsed_visible: Duration,
}

impl Default for ToastHost {
    fn default() -> Self {
        Self {
            phase: ToastPhase::Hidden,
            generation: 0,
            message: String::new(),
            style: ToastStyle::error(),
            elapsed_visible: Duration::ZERO,
        }
    }
}

impl ToastHost {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn is_visible(&self) -> bool {
        self.phase != ToastPhase::Hidden
    }

    pub fn show(&mut self, request: ToastRequest) -> u64 {
        self.generation = self.generation.wrapping_add(1);
        self.message = request.message;
        self.style = request.style;
        self.phase = ToastPhase::Entering;
        self.elapsed_visible = Duration::ZERO;
        self.generation
    }

    pub fn finish_enter(&mut self, generation: u64) {
        if self.generation == generation && self.phase == ToastPhase::Entering {
            self.phase = ToastPhase::Visible;
            self.elapsed_visible = Duration::ZERO;
        }
    }

    #[allow(dead_code)]
    pub fn tick_visible(&mut self, generation: u64, dt: Duration) {
        if self.generation != generation || self.phase != ToastPhase::Visible {
            return;
        }
        self.elapsed_visible += dt;
        if self.elapsed_visible >= self.style.duration {
            self.phase = ToastPhase::Exiting;
        }
    }

    pub fn begin_exit(&mut self, generation: u64) {
        if self.generation == generation
            && matches!(self.phase, ToastPhase::Visible | ToastPhase::Entering)
        {
            self.phase = ToastPhase::Exiting;
        }
    }

    pub fn finish_exit(&mut self, generation: u64) {
        if self.generation == generation && self.phase == ToastPhase::Exiting {
            self.phase = ToastPhase::Hidden;
            self.message.clear();
        }
    }
}

pub fn toast_overlay(host: &ToastHost) -> Option<gpui::AnyElement> {
    if !host.is_visible() {
        return None;
    }
    let generation = host.generation;
    let phase = host.phase;
    let message = SharedString::from(host.message.clone());
    let style = host.style.clone();
    let entering = phase == ToastPhase::Entering;
    let exiting = phase == ToastPhase::Exiting;
    let anim_id = SharedString::from(format!(
        "toast-{}-{}",
        generation,
        if exiting {
            "exit"
        } else if entering {
            "enter"
        } else {
            "visible"
        }
    ));
    let duration = if exiting {
        Duration::from_millis(TOAST_EXIT_MS)
    } else {
        Duration::from_millis(TOAST_ENTER_MS)
    };

    let toast = div()
        .id("desk-toast")
        .px(px(style.padding_x))
        .py(px(style.padding_y))
        .max_w(px(style.max_width))
        .bg(rgb(style.background))
        .border_1()
        .border_color(rgb(style.border))
        .text_color(rgb(style.text))
        .text_size(px(style.font_px))
        .rounded_sm()
        .child(message);

    let animated = if entering || exiting {
        toast
            .with_animation(anim_id, Animation::new(duration), move |el, delta| {
                let t = if exiting { 1.0 - delta } else { delta };
                el.opacity(t).mt(px((1.0 - t) * 12.0))
            })
            .into_any_element()
    } else {
        toast.into_any_element()
    };

    let mut host_el = div()
        .absolute()
        .left_0()
        .right_0()
        .flex()
        .justify_center()
        .px_4();
    host_el = match style.position {
        ToastPosition::Bottom => host_el.bottom(px(28.)),
        ToastPosition::Top => host_el.top(px(56.)),
    };
    Some(host_el.child(animated).into_any_element())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn toast_lifecycle_show_exit_hide_and_replace() {
        let mut host = ToastHost::new();
        assert_eq!(host.phase, ToastPhase::Hidden);

        let first = host.show(ToastRequest::error("upload failed"));
        assert_eq!(host.phase, ToastPhase::Entering);
        assert_eq!(host.message, "upload failed");

        host.finish_enter(first);
        assert_eq!(host.phase, ToastPhase::Visible);

        host.tick_visible(first, Duration::from_millis(TOAST_DEFAULT_DURATION_MS));
        assert_eq!(host.phase, ToastPhase::Exiting);

        host.finish_exit(first);
        assert_eq!(host.phase, ToastPhase::Hidden);

        let second = host.show(ToastRequest::error("first"));
        host.finish_enter(second);
        let third = host.show(ToastRequest::success("replaced"));
        assert_eq!(host.phase, ToastPhase::Entering);
        assert_eq!(host.message, "replaced");
        host.finish_enter(second);
        assert_eq!(host.phase, ToastPhase::Entering);
        host.finish_enter(third);
        assert_eq!(host.phase, ToastPhase::Visible);
        host.begin_exit(third);
        assert_eq!(host.phase, ToastPhase::Exiting);
        host.finish_exit(second);
        assert_eq!(host.phase, ToastPhase::Exiting);
        host.finish_exit(third);
        assert_eq!(host.phase, ToastPhase::Hidden);
    }
}
