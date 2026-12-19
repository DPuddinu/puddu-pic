#[derive(Debug, Clone, Default)]
pub struct TextFieldState {
    pub value: String,
    pub error: Option<String>,
    pub disabled: bool,
}

impl TextFieldState {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn insert_text(&mut self, text: &str) {
        if self.disabled {
            return;
        }
        for ch in text.chars() {
            if ch.is_control() {
                continue;
            }
            self.value.push(ch);
        }
        self.error = None;
    }

    pub fn backspace(&mut self) {
        if self.disabled {
            return;
        }
        self.value.pop();
        self.error = None;
    }

    pub fn set_error(&mut self, error: impl Into<String>) {
        self.error = Some(error.into());
    }

    pub fn clear_error(&mut self) {
        self.error = None;
    }
}

pub fn apply_field_key(
    state: &mut TextFieldState,
    key: &str,
    key_char: Option<&str>,
) -> FieldKeyAction {
    if state.disabled {
        return FieldKeyAction::Consumed;
    }
    match key {
        "backspace" => {
            state.backspace();
            FieldKeyAction::Consumed
        }
        "enter" => FieldKeyAction::Submit,
        "escape" => FieldKeyAction::Blur,
        _ => {
            if let Some(chars) = key_char {
                state.insert_text(chars);
                FieldKeyAction::Consumed
            } else if key.chars().count() == 1 {
                state.insert_text(key);
                FieldKeyAction::Consumed
            } else {
                FieldKeyAction::Consumed
            }
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FieldKeyAction {
    Consumed,
    Submit,
    Blur,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn edits_and_clears_error() {
        let mut field = TextFieldState::new();
        field.set_error("bad");
        apply_field_key(&mut field, "w", Some("W"));
        apply_field_key(&mut field, "e", Some("e"));
        assert_eq!(field.value, "We");
        assert!(field.error.is_none());
        apply_field_key(&mut field, "backspace", None);
        assert_eq!(field.value, "W");
        field.disabled = true;
        apply_field_key(&mut field, "x", Some("x"));
        assert_eq!(field.value, "W");
    }
}
