use std::sync::Arc;

use gpui::{Context, prelude::*};

use crate::DeskRoot;
use crate::api::{self, login_with_env};
use crate::galleries::{
    self, GalleryColor, GallerySort, append_unique_photos, prune_selection, should_load_more,
};
use crate::gallery_data_cache;
use crate::toast::ToastRequest;

impl DeskRoot {
    pub(crate) fn load_galleries(&mut self, cx: &mut Context<Self>, force: bool) {
        if self.state.galleries.galleries.is_empty() {
            self.state.galleries.loading = true;
            self.state.galleries.error = None;
        }
        self.state.galleries.request_gen = self.state.galleries.request_gen.wrapping_add(1);
        let request_gen = self.state.galleries.request_gen;
        let client = self.state.cloned_api_client();
        cx.notify();
        cx.spawn(async move |this, cx| {
            if !force {
                let cached = cx
                    .background_spawn(async { gallery_data_cache::read_list() })
                    .await;
                if let Some(galleries) = cached {
                    let _ = this.update(cx, |this, cx| {
                        if this.state.galleries.request_gen != request_gen {
                            return;
                        }
                        this.state.galleries.loading = false;
                        this.state.galleries.error = None;
                        this.state.galleries.galleries = Arc::from(galleries);
                        this.prefetch_gallery_images(cx);
                        this.evict_gallery_images();
                        cx.notify();
                    });
                }
            }
            let result = cx
                .background_spawn(async move {
                    let mut client = client?;
                    login_with_env(&mut client)?;
                    let galleries = client.list_galleries()?;
                    Ok::<_, api::ApiError>((client.token().map(str::to_string), galleries))
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                if this.state.galleries.request_gen != request_gen {
                    return;
                }
                this.state.galleries.loading = false;
                match result {
                    Ok((token, galleries)) => {
                        this.state.remember_api_token(token);
                        let galleries_for_cache = galleries.clone();
                        this.state.galleries.galleries = Arc::from(galleries);
                        this.prefetch_gallery_images(cx);
                        this.evict_gallery_images();
                        cx.spawn(async move |_, cx| {
                            cx.background_spawn(async move {
                                gallery_data_cache::prune_missing_galleries(&galleries_for_cache);
                                gallery_data_cache::write_list(&galleries_for_cache);
                            })
                            .await;
                        })
                        .detach();
                    }
                    Err(err) => {
                        if this.state.galleries.galleries.is_empty() {
                            this.state.galleries.error = Some(err.message.clone());
                        }
                        this.show_toast(ToastRequest::error(err.message), cx);
                    }
                }
                cx.notify();
            });
        })
        .detach();
    }


    pub(crate) fn open_gallery(&mut self, id: String, name: String, cx: &mut Context<Self>) {
        self.state.galleries.reset_filters();
        self.state.galleries.open = Some(Arc::new(galleries::OpenGallery {
            id,
            name: name.clone(),
            photos: Vec::new(),
            has_more: true,
            total_count: 0,
            loading: false,
        }));
        self.state.galleries.rename.value = name;
        self.state.galleries.rename.clear_error();
        self.state.galleries.renaming = false;
        self.state.galleries.creating = false;
        self.state.galleries.create.value.clear();
        self.state.galleries.create.clear_error();
        self.state.galleries.selected_mut().clear();
        self.state.galleries.marquee = None;
        self.reset_gallery_photo_scroll();
        self.invalidate_gallery_image_queue();
        self.evict_gallery_images();
        self.reload_open_gallery(cx, false);
    }

    pub(crate) fn close_gallery(&mut self, cx: &mut Context<Self>) {
        self.state.galleries.open = None;
        self.invalidate_gallery_image_queue();
        self.state.galleries.renaming = false;
        self.state.galleries.creating = false;
        self.state.galleries.create.value.clear();
        self.state.galleries.create.clear_error();
        self.state.galleries.selected_mut().clear();
        self.state.galleries.marquee = None;
        self.reset_gallery_photo_scroll();
        self.evict_gallery_images();
        self.load_galleries(cx, false);
    }

    pub(crate) fn reload_open_gallery(&mut self, cx: &mut Context<Self>, force: bool) {
        if let Some(open) = self.state.galleries.open_mut() {
            open.photos.clear();
            open.has_more = true;
            open.loading = false;
        }
        self.invalidate_gallery_image_queue();
        self.reset_gallery_photo_scroll();
        if force {
            self.load_more_photos(cx);
            return;
        }
        let Some(open) = self.state.galleries.open.as_ref() else {
            self.load_more_photos(cx);
            return;
        };
        let gallery_id = open.id.clone();
        let query = self.state.galleries.photo_query(0);
        let request_gen = self.state.galleries.request_gen.wrapping_add(1);
        self.state.galleries.request_gen = request_gen;
        cx.spawn(async move |this, cx| {
            let cached = cx
                .background_spawn(async move { gallery_data_cache::read_photos(&gallery_id, &query) })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.finish_reload_from_cache(request_gen, cached, cx);
            });
        })
        .detach();
    }

    fn finish_reload_from_cache(
        &mut self,
        request_gen: u64,
        cached: Option<gallery_data_cache::CachedPhotos>,
        cx: &mut Context<Self>,
    ) {
        if self.state.galleries.request_gen != request_gen {
            return;
        }
        let Some(cached) = cached else {
            self.load_more_photos(cx);
            return;
        };
        if let Some(open) = self.state.galleries.open_mut() {
            open.photos = cached.photos;
            open.total_count = cached.total_count;
            open.has_more = false;
            open.loading = false;
        }
        if let Some(open) = self.state.galleries.open.clone() {
            prune_selection(self.state.galleries.selected_mut(), &open.photos);
        }
        self.prefetch_gallery_images(cx);
        self.evict_gallery_images();
        cx.notify();
    }

    pub(crate) fn load_more_photos(&mut self, cx: &mut Context<Self>) {
        let Some(open) = self.state.galleries.open.as_ref() else {
            return;
        };
        if open.loading || !open.has_more || (!open.photos.is_empty() && !should_load_more(open)) {
            return;
        }
        let gallery_id = open.id.clone();
        let offset = open.photos.len() as u32;
        let query = self.state.galleries.photo_query(offset);
        if let Some(open) = self.state.galleries.open_mut() {
            open.loading = true;
        }
        self.state.galleries.request_gen = self.state.galleries.request_gen.wrapping_add(1);
        let request_gen = self.state.galleries.request_gen;
        let client = self.state.cloned_api_client();
        cx.notify();
        cx.spawn(async move |this, cx| {
            let result = cx
                .background_spawn(async move {
                    let client = client?;
                    client.list_photos(&gallery_id, &query)
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.finish_load_more_photos(request_gen, result, cx);
            });
        })
        .detach();
    }

    fn finish_load_more_photos(
        &mut self,
        request_gen: u64,
        result: Result<api::PhotoPage, api::ApiError>,
        cx: &mut Context<Self>,
    ) {
        if self.state.galleries.request_gen != request_gen {
            return;
        }
        if let Some(open) = self.state.galleries.open_mut() {
            open.loading = false;
            match result {
                Ok(page) => {
                    open.has_more = page.has_more && !page.page.is_empty();
                    open.total_count = page.total_count;
                    append_unique_photos(&mut open.photos, page.page);
                }
                Err(err) => {
                    self.show_toast(ToastRequest::error(err.message), cx);
                }
            }
        }
        self.cache_open_gallery_photos(cx);
        self.prefetch_gallery_images(cx);
        self.evict_gallery_images();
        if let Some(open) = self.state.galleries.open.clone() {
            prune_selection(self.state.galleries.selected_mut(), &open.photos);
        }
        cx.notify();
    }

    fn cache_open_gallery_photos(&self, cx: &mut Context<Self>) {
        let Some(open) = self.state.galleries.open.as_ref() else {
            return;
        };
        if open.loading || open.has_more {
            return;
        }
        let query = self.state.galleries.photo_query(0);
        let gallery_id = open.id.clone();
        let photos = open.photos.clone();
        let total_count = open.total_count;
        cx.spawn(async move |_, cx| {
            cx.background_spawn(async move {
                gallery_data_cache::write_photos(&gallery_id, &query, &photos, total_count);
            })
            .await;
        })
        .detach();
    }

    pub(crate) fn set_gallery_sort(&mut self, sort: GallerySort, cx: &mut Context<Self>) {
        if self.state.galleries.sort == sort {
            return;
        }
        self.state.galleries.sort = sort;
        self.reload_open_gallery(cx, false);
    }

    pub(crate) fn set_gallery_rating_filter(&mut self, rating: u8, cx: &mut Context<Self>) {
        self.state.galleries.min_rating = if self.state.galleries.min_rating == Some(rating) {
            None
        } else {
            Some(rating)
        };
        self.reload_open_gallery(cx, false);
    }

    pub(crate) fn set_gallery_color_filter(&mut self, color: GalleryColor, cx: &mut Context<Self>) {
        self.state.galleries.color = if self.state.galleries.color == Some(color) {
            None
        } else {
            Some(color)
        };
        self.reload_open_gallery(cx, false);
    }

    pub(crate) fn apply_gallery_search(&mut self, cx: &mut Context<Self>) {
        self.reload_open_gallery(cx, false);
    }
}
