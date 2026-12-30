use std::backtrace::Backtrace;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

fn crash_log_path() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA")
        .or_else(|| std::env::var_os("XDG_STATE_HOME"))
        .map(PathBuf::from)
        .or_else(|| {
            std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local").join("state"))
        })
        .unwrap_or_else(std::env::temp_dir);
    base.join("puddupic-desk").join("crash.log")
}

pub(crate) fn format_panic_report(
    timestamp_secs: u64,
    message: &str,
    location: Option<(&str, u32, u32)>,
    backtrace: &str,
) -> String {
    let loc = match location {
        Some((file, line, col)) => format!("{file}:{line}:{col}"),
        None => "unknown".to_string(),
    };
    format!(
        "=== crash ts={timestamp_secs} ===\nlocation: {loc}\nmessage: {message}\nbacktrace:\n{backtrace}\n"
    )
}

pub(crate) fn write_crash_log_to(path: &Path, report: &str) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(mut file) = OpenOptions::new().create(true).append(true).open(path) {
        let _ = file.write_all(report.as_bytes());
    }
}

pub(crate) fn write_crash_log(message: &str) {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let bt = Backtrace::force_capture().to_string();
    let report = format_panic_report(ts, message, None, &bt);
    write_crash_log_to(&crash_log_path(), &report);
}

pub(crate) fn install_panic_hook() {
    let prev = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let message = info
            .payload()
            .downcast_ref::<&str>()
            .copied()
            .or_else(|| info.payload().downcast_ref::<String>().map(String::as_str))
            .unwrap_or("panic");
        let location = info
            .location()
            .map(|loc| (loc.file(), loc.line(), loc.column()));
        let ts = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let bt = Backtrace::force_capture().to_string();
        let report = format_panic_report(ts, message, location, &bt);
        write_crash_log_to(&crash_log_path(), &report);
        prev(info);
    }));
}
