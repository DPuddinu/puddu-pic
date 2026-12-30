use gpui::Context;

use crate::DeskRoot;
use crate::gallery_data_cache;
use crate::gallery_name;
use crate::toast::ToastRequest;
use crate::upload;

impl DeskRoot {
    fn uploaded_done_count(&self) -> usize {
        self.state
            .upload_progress
            .as_ref()
            .and_then(|progress| progress.lock().ok().map(|guard| guard.done))
            .unwrap_or(0)
    }

    pub(super) fn finish_publish_upload(
        &mut self,
        result: (Option<String>, upload::UploadOutcome),
        name: &str,
        cx: &mut Context<Self>,
    ) {
        self.state.upload_running = false;
        self.state.gallery_name.disabled = false;
        self.state.remember_api_token(result.0);
        match result.1 {
            upload::UploadOutcome::DuplicateName => {
                self.state
                    .gallery_name
                    .set_error(gallery_name::DUPLICATE_GALLERY_NAME_ERROR);
                self.state.status = "Gallery name already exists".into();
            }
            upload::UploadOutcome::Failed(message) => {
                self.show_toast(ToastRequest::error(message.clone()), cx);
                self.state.status = message.into();
            }
            upload::UploadOutcome::PreviewWarning(message) => {
                self.show_toast(ToastRequest::error(message), cx);
                let uploaded = self.uploaded_done_count();
                self.state.upload_message = Some(format!("Uploaded {uploaded} photos to {name}"));
                self.state.status = format!("Uploaded {uploaded} photos").into();
                std::thread::spawn(gallery_data_cache::invalidate_list);
            }
            upload::UploadOutcome::Succeeded {
                uploaded,
                gallery_name,
            } => {
                self.state.upload_message =
                    Some(format!("Uploaded {uploaded} photos to {gallery_name}"));
                self.state.status = format!("Uploaded {uploaded} photos").into();
                self.show_toast(
                    ToastRequest::success(format!("Uploaded {uploaded} photos to {gallery_name}")),
                    cx,
                );
                std::thread::spawn(gallery_data_cache::invalidate_list);
            }
        }
        cx.notify();
    }

    pub(super) fn finish_gallery_upload(
        &mut self,
        result: (Option<String>, upload::UploadOutcome),
        gallery_id: &str,
        gallery_name: &str,
        cx: &mut Context<Self>,
    ) {
        self.state.upload_running = false;
        self.state.remember_api_token(result.0);
        match result.1 {
            upload::UploadOutcome::DuplicateName => {
                self.state.status = "Gallery name already exists".into();
            }
            upload::UploadOutcome::Failed(message) => {
                self.show_toast(ToastRequest::error(message.clone()), cx);
                self.state.status = message.into();
            }
            upload::UploadOutcome::PreviewWarning(message) => {
                self.show_toast(ToastRequest::error(message), cx);
                let uploaded = self.uploaded_done_count();
                self.state.upload_message =
                    Some(format!("Uploaded {uploaded} photos to {gallery_name}"));
                self.state.status = format!("Uploaded {uploaded} photos").into();
                self.invalidate_and_reload_gallery(gallery_id, cx);
            }
            upload::UploadOutcome::Succeeded {
                uploaded,
                gallery_name,
            } => {
                self.state.upload_message =
                    Some(format!("Uploaded {uploaded} photos to {gallery_name}"));
                self.state.status = format!("Uploaded {uploaded} photos").into();
                self.show_toast(
                    ToastRequest::success(format!("Uploaded {uploaded} photos to {gallery_name}")),
                    cx,
                );
                self.invalidate_and_reload_gallery(gallery_id, cx);
            }
        }
        cx.notify();
    }

    fn invalidate_and_reload_gallery(&mut self, gallery_id: &str, cx: &mut Context<Self>) {
        let gallery_id = gallery_id.to_string();
        std::thread::spawn(move || {
            gallery_data_cache::invalidate_list();
            gallery_data_cache::invalidate_gallery_photos(&gallery_id);
        });
        self.reload_open_gallery(cx, true);
    }
}
