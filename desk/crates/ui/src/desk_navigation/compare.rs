use gpui::Context;

use crate::DeskRoot;
use crate::state::{CompareSession, CompareSlot};

impl DeskRoot {
    pub(crate) fn step_compare(&mut self, delta: isize, cx: &mut Context<Self>) {
        let len = self.state.visible.len();
        if len == 0 {
            return;
        }
        let Some((id_a_cur, id_b_cur, locked_a, locked_b)) = self
            .state
            .compare
            .as_ref()
            .map(|s| (s.a, s.b, s.locked_a, s.locked_b))
        else {
            return;
        };
        if locked_a && locked_b {
            return;
        }
        let cur_a = self.state.visible_pos_of(id_a_cur).unwrap_or(0) as isize;
        let cur_b = self.state.visible_pos_of(id_b_cur).unwrap_or(0) as isize;
        let max_idx = (len - 1) as isize;

        let next_a = if locked_a {
            cur_a
        } else {
            (cur_a + delta).clamp(0, max_idx)
        };
        let next_b = if locked_b {
            cur_b
        } else {
            (cur_b + delta).clamp(0, max_idx)
        };

        let Some(id_a) = self.state.visible_meta(next_a as usize).map(|m| m.id) else {
            return;
        };
        let Some(id_b) = self.state.visible_meta(next_b as usize).map(|m| m.id) else {
            return;
        };
        let preview_a = self.state.touch_preview(id_a);
        let preview_b = self.state.touch_preview(id_b);

        if let Some(session) = self.state.compare.as_mut() {
            if session.a == id_a && session.b == id_b {
                return;
            }
            session.a = id_a;
            session.b = id_b;
            session.preview_a = preview_a;
            session.preview_b = preview_b;
        }
        self.state.cursor = if !locked_a {
            next_a as usize
        } else {
            next_b as usize
        };
        self.ensure_cursor_in_strip();
        self.request_compare_previews(cx);
        self.pump_thumbs(cx);
        cx.notify();
    }

    pub(crate) fn toggle_compare(&mut self, cx: &mut Context<Self>) {
        if self.state.compare.is_some() {
            self.exit_compare(cx);
            return;
        }
        if self.state.visible.len() < 2 {
            self.state.status = "Need at least 2 photos to compare".into();
            cx.notify();
            return;
        }
        let a = self.state.cursor.min(self.state.visible.len() - 2);
        let b = a + 1;
        self.start_compare(a, b, cx);
    }

    pub(crate) fn exit_compare(&mut self, cx: &mut Context<Self>) {
        if let Some(session) = self.state.compare.take() {
            self.state.cursor = self.state.visible_pos_of(session.a).unwrap_or(0);
        }
        self.state.status = format!("{} photos", self.state.visible.len()).into();
        self.refresh_media(cx);
        cx.notify();
    }

    pub(crate) fn start_compare(&mut self, a: usize, b: usize, cx: &mut Context<Self>) {
        let Some(id_a) = self.state.visible_meta(a).map(|m| m.id) else {
            return;
        };
        let Some(id_b) = self.state.visible_meta(b).map(|m| m.id) else {
            return;
        };
        self.state.cursor = a;
        self.state.reset_zoom();
        self.ensure_cursor_in_strip();
        self.state.compare = Some(CompareSession {
            a: id_a,
            b: id_b,
            locked_a: false,
            locked_b: false,
            selected: None,
            preview_a: self.state.touch_preview(id_a),
            preview_b: self.state.touch_preview(id_b),
            preview_gen: 0,
        });
        self.state.status = "Compare · click pane + thumb · lock · ←/→ · Esc".into();
        self.request_compare_previews(cx);
        self.pump_thumbs(cx);
        cx.notify();
    }

    pub(crate) fn select_compare_slot(&mut self, slot: CompareSlot, cx: &mut Context<Self>) {
        let Some(session) = self.state.compare.as_mut() else {
            return;
        };
        let locked = match slot {
            CompareSlot::A => session.locked_a,
            CompareSlot::B => session.locked_b,
        };
        if locked {
            return;
        }
        session.selected = if session.selected == Some(slot) {
            None
        } else {
            Some(slot)
        };
        cx.notify();
    }

    pub(crate) fn toggle_compare_lock(&mut self, slot: CompareSlot, cx: &mut Context<Self>) {
        let Some(session) = self.state.compare.as_mut() else {
            return;
        };
        match slot {
            CompareSlot::A => {
                session.locked_a = !session.locked_a;
                if session.locked_a && session.selected == Some(CompareSlot::A) {
                    session.selected = None;
                }
            }
            CompareSlot::B => {
                session.locked_b = !session.locked_b;
                if session.locked_b && session.selected == Some(CompareSlot::B) {
                    session.selected = None;
                }
            }
        }
        cx.notify();
    }
}
