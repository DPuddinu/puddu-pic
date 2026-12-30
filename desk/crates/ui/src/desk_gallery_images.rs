use std::collections::HashSet;

use gpui::{Context, ScrollStrategy, prelude::*};

use crate::DeskRoot;
use crate::desk_media::{decode_remote_thumb, raster_to_render_image};
use crate::galleries::{
    GALLERY_GRID_MARGIN_ROWS, GALLERY_IMAGE_MEM_CAP, MAX_GALLERY_IMAGE_FETCHES,
    evict_gallery_image_map, gallery_grid_columns, gallery_list_image_keep_ids,
    gallery_open_image_keep_ids, gallery_preview_image_key, gallery_row_count,
    gallery_visible_photo_range,
};
use crate::gallery_data_cache;
use crate::state::{GALLERY_THUMB_MAX_EDGE, GalleryImageWindow};

impl DeskRoot {
    pub(crate) fn gallery_grid_width(&self) -> f32 {
        if self.state.galleries.grid_width > 1.0 {
            return self.state.galleries.grid_width;
        }
        self.state
            .galleries
            .photo_scroll
            .0
            .borrow()
            .last_item_size
            .map(|size| f32::from(size.item.width))
            .unwrap_or(0.0)
    }

    pub(crate) fn gallery_prefetch_photo_range(&self) -> std::ops::Range<usize> {
        let Some(open) = self.state.galleries.open.as_ref() else {
            return 0..0;
        };
        let columns = gallery_grid_columns(self.gallery_grid_width());
        let handle = self.state.galleries.photo_scroll.0.borrow();
        let scroll_y = -f32::from(handle.base_handle.offset().y);
        let rows = gallery_row_count(open.photos.len(), columns).max(1);
        let (viewport_h, row_h) = handle
            .last_item_size
            .map(|size| {
                (
                    f32::from(size.item.height),
                    f32::from(size.contents.height) / rows as f32,
                )
            })
            .unwrap_or((0.0, 0.0));
        gallery_visible_photo_range(
            open.photos.len(),
            columns,
            scroll_y,
            viewport_h,
            row_h,
            GALLERY_GRID_MARGIN_ROWS,
        )
    }

    pub(crate) fn reset_gallery_photo_scroll(&self) {
        self.state
            .galleries
            .photo_scroll
            .scroll_to_item(0, ScrollStrategy::Top);
    }

    pub(crate) fn gallery_image_window_stale(&self) -> bool {
        match (
            self.state.galleries.open.as_ref(),
            self.state.gallery_image_window.as_ref(),
        ) {
            (
                Some(open),
                Some(GalleryImageWindow::Open {
                    gallery_id,
                    start,
                    end,
                    photos_len,
                }),
            ) => {
                let range = self.gallery_prefetch_photo_range();
                open.id != *gallery_id
                    || range.start != *start
                    || range.end != *end
                    || open.photos.len() != *photos_len
            }
            (
                None,
                Some(GalleryImageWindow::List {
                    gallery_ids,
                    preview_urls,
                }),
            ) => {
                let galleries = self.state.galleries.galleries.as_ref();
                galleries.len() != gallery_ids.len()
                    || galleries
                        .iter()
                        .zip(gallery_ids.iter())
                        .any(|(gallery, id)| gallery.id != *id)
                    || galleries
                        .iter()
                        .zip(preview_urls.iter())
                        .any(|(gallery, url)| gallery.preview_url != *url)
            }
            _ => true,
        }
    }

    pub(crate) fn invalidate_gallery_image_queue(&mut self) {
        self.state.gallery_image_queue.clear();
        self.state.gallery_image_window = None;
    }

    pub(crate) fn rebuild_gallery_image_queue(&mut self) {
        self.state.gallery_image_queue.clear();
        let mut queued = Vec::new();
        if self.state.galleries.open.is_some() {
            let range = self.gallery_prefetch_photo_range();
            if let Some(open) = self.state.galleries.open.clone() {
                let gallery_id = open.id.clone();
                for photo in open.photos.get(range.clone()).unwrap_or(&[]) {
                    if let Some(url) = photo.thumb_url.clone().or_else(|| photo.url.clone()) {
                        if self.state.galleries.images.contains_key(&photo.id)
                            || self.state.galleries.images_in_flight.contains(&photo.id)
                        {
                            continue;
                        }
                        queued.push((photo.id.clone(), url, Some(gallery_id.clone())));
                    }
                }
                self.state.gallery_image_window = Some(GalleryImageWindow::Open {
                    gallery_id,
                    start: range.start,
                    end: range.end,
                    photos_len: open.photos.len(),
                });
            }
        } else {
            let gallery_ids = self
                .state
                .galleries
                .galleries
                .iter()
                .map(|gallery| gallery.id.clone())
                .collect();
            let preview_urls = self
                .state
                .galleries
                .galleries
                .iter()
                .map(|gallery| gallery.preview_url.clone())
                .collect();
            for gallery in self.state.galleries.galleries.iter() {
                let key = gallery_preview_image_key(&gallery.id);
                if self.state.galleries.images.contains_key(&key)
                    || self.state.galleries.images_in_flight.contains(&key)
                {
                    continue;
                }
                queued.push((
                    key,
                    gallery.preview_url.clone().unwrap_or_default(),
                    Some(gallery.id.clone()),
                ));
            }
            self.state.gallery_image_window = Some(GalleryImageWindow::List {
                gallery_ids,
                preview_urls,
            });
        }
        self.state.gallery_image_queue.extend(queued);
    }

    pub(crate) fn drain_gallery_image_queue(&mut self, cx: &mut Context<Self>) {
        while self.state.galleries.images_in_flight.len() < MAX_GALLERY_IMAGE_FETCHES {
            let Some((key, url, gallery_id)) = self.state.gallery_image_queue.pop_front() else {
                break;
            };
            self.request_remote_image(key, url, gallery_id, cx);
        }
    }

    pub(crate) fn prefetch_gallery_images(&mut self, cx: &mut Context<Self>) {
        if self.gallery_image_window_stale() {
            self.rebuild_gallery_image_queue();
        }
        self.drain_gallery_image_queue(cx);
    }

    pub(crate) fn request_remote_image(
        &mut self,
        key: String,
        url: String,
        gallery_id: Option<String>,
        cx: &mut Context<Self>,
    ) {
        if self.state.galleries.images.contains_key(&key)
            || self.state.galleries.images_in_flight.contains(&key)
            || self.state.galleries.images_in_flight.len() >= MAX_GALLERY_IMAGE_FETCHES
            || !self.state.galleries.images_in_flight.insert(key.clone())
        {
            return;
        }
        let client = self.state.cloned_api_client().ok();
        cx.spawn(async move |this, cx| {
            let decoded = cx
                .background_spawn({
                    let key = key.clone();
                    async move { load_or_fetch_gallery_thumb(&key, &url, gallery_id.as_deref(), client.as_ref()) }
                })
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.galleries.images_in_flight.remove(&key);
                if let Some(image) = decoded.and_then(raster_to_render_image) {
                    this.state.galleries.images_mut().insert(key, image);
                    this.evict_gallery_images();
                    cx.notify();
                }
                this.drain_gallery_image_queue(cx);
            });
        })
        .detach();
    }



    pub(crate) fn gallery_visible_image_ids(&self) -> HashSet<String> {
        if let Some(open) = self.state.galleries.open.as_ref() {
            let photo_ids: HashSet<&str> =
                open.photos.iter().map(|photo| photo.id.as_str()).collect();
            self.gallery_card_bounds()
                .into_iter()
                .map(|(id, _)| id)
                .filter(|id| photo_ids.contains(id.as_str()))
                .collect()
        } else {
            gallery_list_image_keep_ids(&self.state.galleries.galleries)
        }
    }

    pub(crate) fn gallery_image_keep_ids(&self) -> HashSet<String> {
        let visible = self.gallery_visible_image_ids();
        if let Some(open) = self.state.galleries.open.as_ref() {
            gallery_open_image_keep_ids(
                &open.photos,
                self.gallery_prefetch_photo_range(),
                visible.iter().map(String::as_str),
            )
        } else {
            gallery_list_image_keep_ids(&self.state.galleries.galleries)
        }
    }

    pub(crate) fn evict_gallery_images(&mut self) {
        let keep = self.gallery_image_keep_ids();
        let pinned = self.gallery_visible_image_ids();
        evict_gallery_image_map(
            self.state.galleries.images_mut(),
            &keep,
            &pinned,
            GALLERY_IMAGE_MEM_CAP,
        );
    }
}

fn read_cached_gallery_thumb(
    key: &str,
    gallery_id: Option<&str>,
) -> Option<puddupic_core::Raster> {
    let Some(gallery_id) = gallery_id else {
        return gallery_data_cache::read_thumb(key);
    };
    if key.starts_with("gallery-") {
        gallery_data_cache::read_gallery_thumb(gallery_id)
    } else {
        gallery_data_cache::read_photo_thumb(gallery_id, key)
    }
}

fn write_cached_gallery_thumb(
    key: &str,
    gallery_id: Option<&str>,
    raster: &puddupic_core::Raster,
) {
    let Some(gallery_id) = gallery_id else {
        gallery_data_cache::write_thumb(key, raster);
        return;
    };
    if key.starts_with("gallery-") {
        gallery_data_cache::write_gallery_thumb(gallery_id, raster);
    } else {
        gallery_data_cache::write_photo_thumb(gallery_id, key, raster);
    }
}

fn load_or_fetch_gallery_thumb(
    key: &str,
    url: &str,
    gallery_id: Option<&str>,
    client: Option<&crate::api::ApiClient>,
) -> Option<puddupic_core::Raster> {
    if let Some(raster) = read_cached_gallery_thumb(key, gallery_id) {
        return Some(raster);
    }
    let bytes = if let Some(bytes) = gallery_data_cache::read_image(key) {
        bytes
    } else if url.is_empty() {
        return None;
    } else {
        client?.fetch_bytes(url).ok()?
    };
    let raster = decode_remote_thumb(&bytes, GALLERY_THUMB_MAX_EDGE).ok()?;
    write_cached_gallery_thumb(key, gallery_id, &raster);
    Some(raster)
}
