mod finish;
mod ui;

use std::path::PathBuf;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use gpui::{Context, KeyDownEvent, PathPromptOptions, Window, prelude::*};
use puddupic_core::classify;

use crate::DeskRoot;
use crate::gallery_name::{NOTHING_TO_UPLOAD_ERROR, validate_gallery_name};
use crate::text_field::{FieldKeyAction, apply_field_key};
use crate::toast::ToastRequest;
use crate::upload::{self, KeptPhoto, UploadProgress, append_photos_to_gallery, publish_kept_photos};

pub(crate) use ui::upload_sidebar;

struct UploadSessionHandles {
    progress: Arc<Mutex<UploadProgress>>,
    preview_warning: Arc<Mutex<Option<String>>>,
    cancel: Arc<AtomicBool>,
}

impl DeskRoot {
    pub(crate) fn handle_gallery_name_key(
        &mut self,
        event: &KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
    ) {
        if event.keystroke.modifiers.control
            || event.keystroke.modifiers.platform
            || event.keystroke.modifiers.alt
        {
            return;
        }
        let action = apply_field_key(
            &mut self.state.gallery_name,
            &event.keystroke.key,
            event.keystroke.key_char.as_deref(),
        );
        cx.stop_propagation();
        match action {
            FieldKeyAction::Submit => self.start_upload(cx),
            FieldKeyAction::Blur => window.focus(&self.focus_handle),
            FieldKeyAction::Consumed => {}
        }
        cx.notify();
    }

    pub(crate) fn start_upload(&mut self, cx: &mut Context<Self>) {
        if self.state.upload_running {
            return;
        }
        self.state.gallery_name.clear_error();
        self.state.upload_message = None;
        let name = match validate_gallery_name(&self.state.gallery_name.value) {
            Ok(name) => name,
            Err(err) => {
                self.state.gallery_name.set_error(err.message());
                cx.notify();
                return;
            }
        };
        let photos = self.kept_photos_for_upload();
        if photos.is_empty() {
            self.state.gallery_name.set_error(NOTHING_TO_UPLOAD_ERROR);
            cx.notify();
            return;
        }
        let Some(mode) = self.state.upload_gallery_mode else {
            self.state.gallery_name.set_error("Choose Easy or Pro");
            cx.notify();
            return;
        };

        let UploadSessionHandles {
            progress,
            preview_warning,
            cancel,
        } = self.begin_upload_session(photos.len(), &name, true, cx);
        let client = self.state.cloned_api_client();
        cx.spawn(async move |this, cx| {
            let name_bg = name.clone();
            let result = cx
                .background_spawn(async move {
                    let mut client = match client {
                        Ok(client) => client,
                        Err(err) => {
                            return (None, upload::UploadOutcome::Failed(err.message));
                        }
                    };
                    let outcome = publish_kept_photos(
                        &mut client,
                        &name_bg,
                        mode,
                        &photos,
                        &progress,
                        &cancel,
                        &preview_warning,
                    );
                    (client.token().map(|value| value.to_string()), outcome)
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.finish_publish_upload(result, &name, cx);
            });
        })
        .detach();
    }

    pub(crate) fn start_gallery_upload(&mut self, cx: &mut Context<Self>) {
        if self.state.upload_running {
            return;
        }
        if self.state.galleries.open.is_none() {
            self.show_toast(ToastRequest::error("Open a gallery first"), cx);
            return;
        }
        self.prompt_paths(
            PathPromptOptions {
                files: true,
                directories: false,
                multiple: true,
                prompt: Some("Upload".into()),
            },
            cx,
            |this, paths, cx| {
                this.upload_selected_gallery_paths(paths, cx);
            },
        );
    }

    pub(crate) fn upload_selected_gallery_paths(
        &mut self,
        paths: Vec<PathBuf>,
        cx: &mut Context<Self>,
    ) {
        if self.state.upload_running {
            return;
        }
        let Some(open) = self.state.galleries.open.clone() else {
            self.show_toast(ToastRequest::error("Open a gallery first"), cx);
            return;
        };
        let photos: Vec<KeptPhoto> = paths
            .into_iter()
            .filter_map(|path| {
                let kind = classify(&path)?;
                Some(KeptPhoto {
                    path,
                    kind,
                    rating: None,
                })
            })
            .collect();
        if photos.is_empty() {
            self.show_toast(ToastRequest::error("No photos selected"), cx);
            return;
        }

        let gallery_id = open.id.clone();
        let gallery_name = open.name.clone();
        let UploadSessionHandles {
            progress,
            preview_warning,
            cancel,
        } = self.begin_upload_session(photos.len(), &gallery_name, false, cx);
        let client = self.state.cloned_api_client();
        cx.spawn(async move |this, cx| {
            let gallery_id_bg = gallery_id.clone();
            let gallery_name_bg = gallery_name.clone();
            let result = cx
                .background_spawn(async move {
                    let mut client = match client {
                        Ok(client) => client,
                        Err(err) => {
                            return (None, upload::UploadOutcome::Failed(err.message));
                        }
                    };
                    let outcome = append_photos_to_gallery(
                        &mut client,
                        &gallery_id_bg,
                        &gallery_name_bg,
                        &photos,
                        &progress,
                        &cancel,
                        &preview_warning,
                    );
                    (client.token().map(|value| value.to_string()), outcome)
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.finish_gallery_upload(result, &gallery_id, &gallery_name, cx);
            });
        })
        .detach();
    }

    fn kept_photos_for_upload(&self) -> Vec<KeptPhoto> {
        self.state
            .index
            .kept_jobs()
            .into_iter()
            .filter_map(|(id, path)| {
                let meta = self.state.index.get(id)?;
                Some(KeptPhoto {
                    path,
                    kind: meta.kind,
                    rating: meta.rating,
                })
            })
            .collect()
    }

    fn begin_upload_session(
        &mut self,
        total: usize,
        gallery_name: &str,
        disable_name_field: bool,
        cx: &mut Context<Self>,
    ) -> UploadSessionHandles {
        let progress = Arc::new(Mutex::new(UploadProgress::new(
            total,
            gallery_name.to_string(),
        )));
        let preview_warning = Arc::new(Mutex::new(None::<String>));
        let cancel = Arc::new(AtomicBool::new(false));
        self.state.upload_running = true;
        if disable_name_field {
            self.state.gallery_name.disabled = true;
        }
        self.state.upload_message = None;
        self.state.upload_progress = Some(Arc::clone(&progress));
        self.state.status = format!("Uploading 0/{total}…").into();
        cx.notify();

        let progress_poll = Arc::clone(&progress);
        let warning_poll = Arc::clone(&preview_warning);
        cx.spawn(async move |this, cx| {
            loop {
                cx.background_executor()
                    .timer(Duration::from_millis(80))
                    .await;
                let cont = this
                    .update(cx, |this, cx| {
                        if !this.state.upload_running {
                            return false;
                        }
                        if let Ok(guard) = progress_poll.lock() {
                            this.state.status =
                                format!("Uploading {}/{}…", guard.done, guard.total).into();
                        }
                        if let Ok(mut guard) = warning_poll.lock() {
                            if let Some(message) = guard.take() {
                                this.show_toast(ToastRequest::error(message), cx);
                            }
                        }
                        cx.notify();
                        true
                    })
                    .unwrap_or(false);
                if !cont {
                    break;
                }
            }
        })
        .detach();

        UploadSessionHandles {
            progress,
            preview_warning,
            cancel,
        }
    }
}
