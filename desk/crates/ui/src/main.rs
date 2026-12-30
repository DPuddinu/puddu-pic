#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use gpui::{
    App, Application, Bounds, Context, FocusHandle, Focusable, KeyBinding, PathPromptOptions,
    TitlebarOptions, WindowBounds, WindowOptions, actions, prelude::*, px, size,
};

mod api;
mod crash_log;
mod desk_compress;
mod desk_cull;
mod desk_galleries;
mod desk_gallery_crud;
mod desk_gallery_images;
mod desk_gallery_ops;
mod desk_media;
mod desk_navigation;
mod desk_render;
mod desk_upload;
mod galleries;
mod gallery_data_cache;
mod gallery_name;
mod prefs;
mod selection_store;
mod state;
mod text_field;
mod toast;
mod ui_galleries;
mod ui_gallery_sidebar;
mod ui_inspector;
mod ui_stage;
mod upload;

use crash_log::{install_panic_hook, write_crash_log};
#[cfg(test)]
use crash_log::{format_panic_report, write_crash_log_to};
#[cfg(test)]
use desk_media::raster_to_render_image;
use state::{AppState, HeaderFilter, Mode, PickerOutcome};
#[cfg(test)]
use state::{CompareSession, CullSession};
use toast::{TOAST_ENTER_MS, TOAST_EXIT_MS, ToastRequest};

actions!(
    desk,
    [
        Quit,
        OpenFolder,
        NextPhoto,
        PrevPhoto,
        FirstPhoto,
        LastPhoto,
        Rate1,
        Rate2,
        Rate3,
        Rate4,
        Rate5,
        ToggleKeep,
        SelectAll,
        DeselectAll,
        ToggleCompare,
        ExitCompare,
        CopyGalleryPhotos,
        CutGalleryPhotos,
        PasteGalleryPhotos,
        DeleteGalleryPhotos,
        ClearGallerySelection
    ]
);

pub(crate) struct DeskRoot {
    pub(crate) state: AppState,
    pub(crate) prefs_path: Option<PathBuf>,
    pub(crate) prefs_save_gen: Arc<AtomicU64>,
    pub(crate) prefs_write_lock: Arc<Mutex<()>>,
    pub(crate) focus_handle: FocusHandle,
    pub(crate) gallery_name_focus: FocusHandle,
    pub(crate) gallery_search_focus: FocusHandle,
    pub(crate) gallery_rename_focus: FocusHandle,
    pub(crate) gallery_create_focus: FocusHandle,
}

impl DeskRoot {
    #[cfg(test)]
    pub(crate) fn new(cx: &mut Context<Self>) -> Self {
        Self::with_prefs(None, HeaderFilter::All, cx)
    }

    pub(crate) fn with_prefs(
        prefs_path: Option<PathBuf>,
        initial_filter: HeaderFilter,
        cx: &mut Context<Self>,
    ) -> Self {
        let mut state = AppState::new();
        state.header_filter = initial_filter;
        Self {
            state,
            prefs_path,
            prefs_save_gen: Arc::new(AtomicU64::new(0)),
            prefs_write_lock: Arc::new(Mutex::new(())),
            focus_handle: cx.focus_handle(),
            gallery_name_focus: cx.focus_handle(),
            gallery_search_focus: cx.focus_handle(),
            gallery_rename_focus: cx.focus_handle(),
            gallery_create_focus: cx.focus_handle(),
        }
    }

    #[cfg(test)]
    pub(crate) fn from_prefs_path(prefs_path: Option<PathBuf>, cx: &mut Context<Self>) -> Self {
        let initial_filter = prefs_path
            .as_deref()
            .and_then(prefs::load_filter_key)
            .and_then(|key| HeaderFilter::from_key(&key))
            .unwrap_or(HeaderFilter::All);
        Self::with_prefs(prefs_path, initial_filter, cx)
    }

    pub(crate) fn persist_header_filter(&self, filter: HeaderFilter, cx: &mut Context<Self>) {
        let Some(path) = self.prefs_path.clone() else {
            return;
        };
        let save_gen = self.prefs_save_gen.fetch_add(1, Ordering::AcqRel) + 1;
        let latest = Arc::clone(&self.prefs_save_gen);
        let lock = Arc::clone(&self.prefs_write_lock);
        let key = filter.key();
        Self::spawn_disk_io(cx, move || {
            let _guard = lock.lock().unwrap_or_else(|err| err.into_inner());
            if latest.load(Ordering::Acquire) != save_gen {
                return;
            }
            let _ = prefs::save_filter_key(&path, key);
        });
    }

    pub(crate) fn spawn_disk_io(cx: &mut Context<Self>, work: impl FnOnce() + Send + 'static) {
        cx.spawn(async move |_, cx| {
            cx.background_spawn(async move {
                work();
            })
            .await;
        })
        .detach();
    }

    pub(crate) fn set_mode(&mut self, mode: Mode, cx: &mut Context<Self>) {
        self.state.mode = mode;
        if mode == Mode::Review {
            self.ensure_cull_session(cx);
        } else if mode == Mode::Compress {
            self.ensure_compress_session();
        } else if mode == Mode::Galleries {
            self.load_galleries(cx, false);
        }
        cx.notify();
    }

    pub(crate) fn show_toast(&mut self, request: ToastRequest, cx: &mut Context<Self>) {
        let generation = self.state.toast.show(request);
        let duration = self.state.toast.style.duration;
        cx.notify();
        cx.spawn(async move |this, cx| {
            cx.background_executor()
                .timer(Duration::from_millis(TOAST_ENTER_MS))
                .await;
            let still = this
                .update(cx, |this, cx| {
                    this.state.toast.finish_enter(generation);
                    cx.notify();
                    this.state.toast.generation == generation
                })
                .unwrap_or(false);
            if !still {
                return;
            }
            cx.background_executor().timer(duration).await;
            let still = this
                .update(cx, |this, cx| {
                    this.state.toast.begin_exit(generation);
                    cx.notify();
                    this.state.toast.generation == generation
                        && this.state.toast.phase == toast::ToastPhase::Exiting
                })
                .unwrap_or(false);
            if !still {
                return;
            }
            cx.background_executor()
                .timer(Duration::from_millis(TOAST_EXIT_MS))
                .await;
            let _ = this.update(cx, |this, cx| {
                this.state.toast.finish_exit(generation);
                cx.notify();
            });
        })
        .detach();
    }

    pub(crate) fn prompt_paths(
        &mut self,
        options: PathPromptOptions,
        cx: &mut Context<Self>,
        on_pick: impl FnOnce(&mut Self, Vec<PathBuf>, &mut Context<Self>) + 'static,
    ) {
        if !self.state.begin_picker() {
            return;
        }
        let receiver = cx.prompt_for_paths(options);
        cx.spawn(async move |this, cx| {
            let result = receiver.await;
            let _ = this.update(cx, |this, cx| match this.state.finish_picker(result) {
                PickerOutcome::Picked(paths) => on_pick(this, paths, cx),
                PickerOutcome::Error(message) => {
                    this.state.status = message.clone().into();
                    this.show_toast(ToastRequest::error(message), cx);
                    cx.notify();
                }
                PickerOutcome::Cancelled => {}
            });
        })
        .detach();
    }
}

impl Focusable for DeskRoot {
    fn focus_handle(&self, _: &App) -> FocusHandle {
        self.focus_handle.clone()
    }
}

fn main() {
    install_panic_hook();
    let prefs_path = prefs::default_path();
    let initial_filter = prefs_path
        .as_deref()
        .and_then(prefs::load_filter_key)
        .and_then(|key| HeaderFilter::from_key(&key))
        .unwrap_or(HeaderFilter::All);
    Application::new().run(move |cx: &mut App| {
        cx.on_action(|_: &Quit, cx| cx.quit());
        cx.bind_keys([
            KeyBinding::new("ctrl-q", Quit, None),
            KeyBinding::new("cmd-q", Quit, None),
            KeyBinding::new("ctrl-o", OpenFolder, Some("Desk")),
            KeyBinding::new("cmd-o", OpenFolder, Some("Desk")),
            KeyBinding::new("right", NextPhoto, Some("Desk")),
            KeyBinding::new("left", PrevPhoto, Some("Desk")),
            KeyBinding::new("e", NextPhoto, Some("Desk")),
            KeyBinding::new("q", PrevPhoto, Some("Desk")),
            KeyBinding::new("home", FirstPhoto, Some("Desk")),
            KeyBinding::new("end", LastPhoto, Some("Desk")),
            KeyBinding::new("1", Rate1, Some("Desk")),
            KeyBinding::new("2", Rate2, Some("Desk")),
            KeyBinding::new("3", Rate3, Some("Desk")),
            KeyBinding::new("4", Rate4, Some("Desk")),
            KeyBinding::new("5", Rate5, Some("Desk")),
            KeyBinding::new("space", ToggleKeep, Some("Desk")),
            KeyBinding::new("ctrl-a", SelectAll, Some("Desk")),
            KeyBinding::new("cmd-a", SelectAll, Some("Desk")),
            KeyBinding::new("ctrl-d", DeselectAll, Some("Desk")),
            KeyBinding::new("cmd-d", DeselectAll, Some("Desk")),
            KeyBinding::new("ctrl-c", CopyGalleryPhotos, Some("Desk")),
            KeyBinding::new("cmd-c", CopyGalleryPhotos, Some("Desk")),
            KeyBinding::new("ctrl-x", CutGalleryPhotos, Some("Desk")),
            KeyBinding::new("cmd-x", CutGalleryPhotos, Some("Desk")),
            KeyBinding::new("ctrl-v", PasteGalleryPhotos, Some("Desk")),
            KeyBinding::new("cmd-v", PasteGalleryPhotos, Some("Desk")),
            KeyBinding::new("delete", DeleteGalleryPhotos, Some("Desk")),
            KeyBinding::new("backspace", DeleteGalleryPhotos, Some("Desk")),
            KeyBinding::new("cmd-backspace", DeleteGalleryPhotos, Some("Desk")),
            KeyBinding::new("escape", ClearGallerySelection, Some("Desk")),
            KeyBinding::new("c", ToggleCompare, Some("Desk")),
            KeyBinding::new("c", ToggleCompare, Some("Compare")),
            KeyBinding::new("escape", ExitCompare, Some("Compare")),
            KeyBinding::new("right", NextPhoto, Some("Compare")),
            KeyBinding::new("left", PrevPhoto, Some("Compare")),
            KeyBinding::new("e", NextPhoto, Some("Compare")),
            KeyBinding::new("q", PrevPhoto, Some("Compare")),
        ]);

        let bounds = Bounds::centered(None, size(px(1440.), px(900.)), cx);
        if let Err(err) = cx.open_window(
            WindowOptions {
                window_bounds: Some(WindowBounds::Windowed(bounds)),
                titlebar: Some(TitlebarOptions {
                    title: Some("PudduPics Desk".into()),
                    ..Default::default()
                }),
                window_min_size: Some(size(px(960.), px(640.))),
                focus: true,
                ..Default::default()
            },
            move |window, cx| {
                let root = cx.new(|cx| DeskRoot::with_prefs(prefs_path, initial_filter, cx));
                window.focus(&root.focus_handle(cx));
                root
            },
        ) {
            write_crash_log(&format!("open main window failed: {err}"));
            cx.quit();
            return;
        }

        cx.activate(true);
    });
}

#[cfg(test)]
mod ui_harness;

#[cfg(test)]
#[path = "main_tests.rs"]
mod tests;
