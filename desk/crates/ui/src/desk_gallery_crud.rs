use gpui::{Context, KeyDownEvent, Window, prelude::*};

use crate::DeskRoot;
use crate::api::{self, login_with_env};
use crate::galleries::ConfirmDelete;
use crate::gallery_data_cache;
use crate::gallery_name::{
    self, DUPLICATE_GALLERY_NAME_ERROR, is_duplicate_gallery_name, validate_gallery_name,
};
use crate::state::GalleryField;
use crate::text_field::{FieldKeyAction, apply_field_key};
use crate::toast::ToastRequest;

impl DeskRoot {
    fn set_creating_gallery(&mut self, creating: bool, window: &mut Window, cx: &mut Context<Self>) {
        self.state.galleries.creating = creating;
        self.state.gallery_create_mode = None;
        self.state.galleries.create.value.clear();
        self.state.galleries.create.clear_error();
        if creating {
            window.focus(&self.gallery_create_focus);
        } else {
            window.focus(&self.focus_handle);
        }
        cx.notify();
    }

    pub(crate) fn start_new_gallery(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if self.state.galleries.creating_running {
            return;
        }
        self.set_creating_gallery(true, window, cx);
    }

    pub(crate) fn cancel_new_gallery(&mut self, window: &mut Window, cx: &mut Context<Self>) {
        if !self.state.galleries.creating || self.state.galleries.creating_running {
            return;
        }
        self.set_creating_gallery(false, window, cx);
    }

    pub(crate) fn save_new_gallery(&mut self, cx: &mut Context<Self>) {
        if self.state.galleries.creating_running {
            return;
        }
        let name = match validate_gallery_name(&self.state.galleries.create.value) {
            Ok(name) => name,
            Err(err) => {
                self.state.galleries.create.set_error(err.message());
                cx.notify();
                return;
            }
        };
        let Some(mode) = self.state.gallery_create_mode else {
            self.state.galleries.create.set_error("Choose Easy or Pro");
            cx.notify();
            return;
        };
        if is_duplicate_gallery_name(
            &name,
            self.state
                .galleries
                .galleries
                .iter()
                .map(|gallery| gallery.name.as_str()),
        ) {
            self.state
                .galleries
                .create
                .set_error(DUPLICATE_GALLERY_NAME_ERROR);
            cx.notify();
            return;
        }
        self.state.galleries.creating_running = true;
        self.state.galleries.create.clear_error();
        cx.notify();
        let client = self.state.cloned_api_client();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let mut client = client?;
                    login_with_env(&mut client)?;
                    let gallery = client.create_gallery(&name, mode)?;
                    Ok::<_, api::ApiError>((client.token().map(str::to_string), gallery))
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.galleries.creating_running = false;
                match result {
                    Ok((token, gallery)) => {
                        this.state.remember_api_token(token);
                        this.state
                            .galleries
                            .mutate_galleries(|list| list.insert(0, gallery.clone()));
                        let galleries = this.state.galleries.galleries.to_vec();
                        Self::spawn_disk_io(cx, move || {
                            gallery_data_cache::write_list(&galleries);
                        });
                        this.state.galleries.creating = false;
                        this.state.gallery_create_mode = None;
                        this.state.galleries.create.value.clear();
                        this.state.galleries.create.clear_error();
                        this.open_gallery(gallery.id, gallery.name, cx);
                    }
                    Err(err) if err.is_conflict() => {
                        this.state
                            .galleries
                            .create
                            .set_error(DUPLICATE_GALLERY_NAME_ERROR);
                        cx.notify();
                    }
                    Err(err) => {
                        this.show_toast(ToastRequest::error(err.message), cx);
                        cx.notify();
                    }
                }
            });
        })
        .detach();
    }

    pub(crate) fn start_gallery_rename(&mut self, cx: &mut Context<Self>) {
        if let Some(open) = self.state.galleries.open.as_ref() {
            self.state.galleries.rename.value = open.name.clone();
            self.state.galleries.rename.clear_error();
            self.state.galleries.renaming = true;
            cx.notify();
        }
    }

    pub(crate) fn save_gallery_rename(&mut self, cx: &mut Context<Self>) {
        let Some(open) = self.state.galleries.open.as_ref() else {
            return;
        };
        let id = open.id.clone();
        let name = match validate_gallery_name(&self.state.galleries.rename.value) {
            Ok(name) => name,
            Err(err) => {
                self.state.galleries.rename.set_error(err.message());
                cx.notify();
                return;
            }
        };
        let client = self.state.cloned_api_client();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let mut client = client?;
                    login_with_env(&mut client)?;
                    let gallery = client.rename_gallery(&id, &name)?;
                    Ok::<_, api::ApiError>((client.token().map(str::to_string), gallery))
                })
                .await;
            let _ = this.update(cx, |this, cx| match result {
                Ok((token, gallery)) => {
                    this.state.remember_api_token(token);
                    if let Some(open) = this.state.galleries.open_mut() {
                        open.name = gallery.name.clone();
                    }
                    this.state.galleries.mutate_galleries(|list| {
                        if let Some(card) = list.iter_mut().find(|card| card.id == gallery.id) {
                            card.name = gallery.name;
                        }
                    });
                    let galleries = this.state.galleries.galleries.to_vec();
                    Self::spawn_disk_io(cx, move || {
                        gallery_data_cache::write_list(&galleries);
                    });
                    this.state.galleries.renaming = false;
                    this.state.galleries.rename.clear_error();
                    cx.notify();
                }
                Err(err) if err.is_conflict() => {
                    this.state
                        .galleries
                        .rename
                        .set_error(gallery_name::DUPLICATE_GALLERY_NAME_ERROR);
                    cx.notify();
                }
                Err(err) => {
                    this.show_toast(ToastRequest::error(err.message), cx);
                    cx.notify();
                }
            });
        })
        .detach();
    }

    pub(crate) fn ask_delete_gallery(&mut self, id: String, name: String, cx: &mut Context<Self>) {
        self.state.galleries.confirm = Some(ConfirmDelete::Gallery { id, name });
        cx.notify();
    }

    pub(crate) fn ask_delete_photo(&mut self, id: String, filename: String, cx: &mut Context<Self>) {
        self.state.galleries.confirm = Some(ConfirmDelete::Photo { id, filename });
        cx.notify();
    }


    pub(crate) fn cancel_confirm(&mut self, cx: &mut Context<Self>) {
        self.state.galleries.confirm = None;
        cx.notify();
    }

    pub(crate) fn confirm_delete(&mut self, cx: &mut Context<Self>) {
        let Some(confirm) = self.state.galleries.confirm.take() else {
            return;
        };
        let client = self.state.cloned_api_client();
        cx.notify();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn({
                    let confirm = confirm.clone();
                    async move {
                        let mut client = client?;
                        login_with_env(&mut client)?;
                        match &confirm {
                            ConfirmDelete::Gallery { id, .. } => client.delete_gallery(id)?,
                            ConfirmDelete::Photo { id, .. } => client.delete_photo(id)?,
                            ConfirmDelete::Photos { ids } => client.delete_photos(ids)?,
                        }
                        Ok::<_, api::ApiError>((client.token().map(str::to_string), confirm))
                    }
                })
                .await;
            let _ = this.update(cx, |this, cx| match result {
                Ok((token, confirm)) => {
                    this.state.remember_api_token(token);
                    match confirm {
                        ConfirmDelete::Gallery { id, .. } => {
                            this.state
                                .galleries
                                .mutate_galleries(|list| list.retain(|gallery| gallery.id != id));
                            this.invalidate_gallery_image_queue();
                            if this
                                .state
                                .galleries
                                .open
                                .as_ref()
                                .is_some_and(|open| open.id == id)
                            {
                                this.state.galleries.open = None;
                            }
                            let gallery_id = id.clone();
                            Self::spawn_disk_io(cx, move || {
                                gallery_data_cache::invalidate_list();
                                gallery_data_cache::invalidate_gallery_photos(&gallery_id);
                                gallery_data_cache::invalidate_gallery_thumbs(&gallery_id);
                            });
                            this.load_galleries(cx, true);
                        }
                        ConfirmDelete::Photo { id, .. } => {
                            this.remove_open_gallery_photos(&[id]);
                        }
                        ConfirmDelete::Photos { ids } => {
                            this.remove_open_gallery_photos(&ids);
                        }
                    }
                    cx.notify();
                }
                Err(err) => {
                    this.show_toast(ToastRequest::error(err.message), cx);
                    cx.notify();
                }
            });
        })
        .detach();
    }

    pub(crate) fn handle_gallery_field_key(
        &mut self,
        event: &KeyDownEvent,
        window: &mut Window,
        cx: &mut Context<Self>,
        field: GalleryField,
    ) {
        if event.keystroke.modifiers.control
            || event.keystroke.modifiers.platform
            || event.keystroke.modifiers.alt
        {
            return;
        }
        let action = match field {
            GalleryField::Rename => apply_field_key(
                &mut self.state.galleries.rename,
                &event.keystroke.key,
                event.keystroke.key_char.as_deref(),
            ),
            GalleryField::Create => apply_field_key(
                &mut self.state.galleries.create,
                &event.keystroke.key,
                event.keystroke.key_char.as_deref(),
            ),
            GalleryField::Search => apply_field_key(
                &mut self.state.galleries.search,
                &event.keystroke.key,
                event.keystroke.key_char.as_deref(),
            ),
        };
        cx.stop_propagation();
        match action {
            FieldKeyAction::Submit => match field {
                GalleryField::Rename => self.save_gallery_rename(cx),
                GalleryField::Create => self.save_new_gallery(cx),
                GalleryField::Search => self.apply_gallery_search(cx),
            },
            FieldKeyAction::Blur => {
                if field == GalleryField::Create {
                    self.cancel_new_gallery(window, cx);
                    return;
                }
                window.focus(&self.focus_handle);
            }
            FieldKeyAction::Consumed => {
                if field == GalleryField::Search {
                    self.apply_gallery_search(cx);
                }
            }
        }
        cx.notify();
    }
}
