use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::selection_store::desk_data_dir;

#[derive(Debug, Default, Serialize, Deserialize)]
struct PrefsFile {
    #[serde(default)]
    header_filter: Option<String>,
}

pub fn default_path() -> Option<PathBuf> {
    Some(desk_data_dir()?.join("prefs.json"))
}

pub fn load_filter_key(path: &Path) -> Option<String> {
    let bytes = fs::read(path).ok()?;
    let prefs: PrefsFile = serde_json::from_slice(&bytes).ok()?;
    prefs.header_filter
}

pub fn save_filter_key(path: &Path, filter_key: &str) -> io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let prefs = PrefsFile {
        header_filter: Some(filter_key.to_string()),
    };
    let bytes = serde_json::to_vec(&prefs).map_err(io::Error::other)?;
    let tmp = temp_path(path);
    {
        let mut file = File::create(&tmp)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
    }
    let _ = fs::remove_file(path);
    fs::rename(&tmp, path)?;
    Ok(())
}

fn temp_path(path: &Path) -> PathBuf {
    let mut tmp = path.as_os_str().to_os_string();
    tmp.push(".tmp");
    PathBuf::from(tmp)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_prefs_path(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("puddupic-prefs-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir.join("prefs.json")
    }

    #[test]
    fn missing_file_returns_none() {
        let path = temp_prefs_path("missing");
        assert_eq!(load_filter_key(&path), None);
    }

    #[test]
    fn saves_and_reloads_filter_key() {
        let path = temp_prefs_path("roundtrip");
        for key in ["all", "jpeg", "raw", "kept", "unrated"] {
            save_filter_key(&path, key).unwrap();
            assert_eq!(load_filter_key(&path).as_deref(), Some(key));
        }
        if let Some(parent) = path.parent() {
            let _ = fs::remove_dir_all(parent);
        }
    }

    #[test]
    fn corrupt_file_returns_none() {
        let path = temp_prefs_path("corrupt");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, b"{not valid json").unwrap();
        assert_eq!(load_filter_key(&path), None);
        if let Some(parent) = path.parent() {
            let _ = fs::remove_dir_all(parent);
        }
    }
}
