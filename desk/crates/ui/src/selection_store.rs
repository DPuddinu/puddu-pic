use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use puddupic_core::{CullMark, PhotoIndex};

pub fn apply(index: &mut PhotoIndex) {
    let Some(root) = index.root().map(|path| path.to_path_buf()) else {
        return;
    };
    let saved = load(&root);
    if saved.is_empty() {
        return;
    }
    let updates: Vec<_> = index
        .iter()
        .filter_map(|meta| {
            let name = meta.path.file_name()?.to_string_lossy();
            saved
                .get(name.as_ref())
                .copied()
                .map(|mark| (meta.id, mark))
        })
        .collect();
    for (id, mark) in updates {
        index.set_cull(id, Some(mark));
    }
}

pub fn save_index(index: &PhotoIndex) -> io::Result<()> {
    let Some(root) = index.root() else {
        return Ok(());
    };
    let mut marks = HashMap::new();
    for meta in index.iter() {
        let Some(mark) = meta.cull else {
            continue;
        };
        let Some(name) = meta.path.file_name() else {
            continue;
        };
        let name = name.to_string_lossy();
        if name.contains('\t') || name.contains('\n') || name.contains('\r') {
            continue;
        }
        marks.insert(name.into_owned(), mark);
    }
    save(root, &marks)
}

fn load(folder: &Path) -> HashMap<String, CullMark> {
    let Ok(dir) = store_dir() else {
        return HashMap::new();
    };
    load_in(&dir, folder).unwrap_or_default()
}

fn save(folder: &Path, marks: &HashMap<String, CullMark>) -> io::Result<()> {
    save_in(&store_dir()?, folder, marks)
}

fn load_in(dir: &Path, folder: &Path) -> io::Result<HashMap<String, CullMark>> {
    let path = file_path(dir, folder);
    let text = match fs::read_to_string(&path) {
        Ok(text) => text,
        Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(HashMap::new()),
        Err(err) => return Err(err),
    };
    let expected = folder_key(folder);
    let mut marks = HashMap::new();
    let mut matched = false;
    for line in text.lines() {
        let Some((kind, value)) = line.split_once('\t') else {
            continue;
        };
        match kind {
            "folder" => matched = value == expected,
            "kept" if matched => {
                marks.insert(value.to_string(), CullMark::Kept);
            }
            "rejected" if matched => {
                marks.insert(value.to_string(), CullMark::Rejected);
            }
            _ => {}
        }
    }
    if !matched {
        return Ok(HashMap::new());
    }
    Ok(marks)
}

fn save_in(dir: &Path, folder: &Path, marks: &HashMap<String, CullMark>) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    let path = file_path(dir, folder);
    if marks.is_empty() {
        match fs::remove_file(&path) {
            Ok(()) => return Ok(()),
            Err(err) if err.kind() == io::ErrorKind::NotFound => return Ok(()),
            Err(err) => return Err(err),
        }
    }
    let tmp = path.with_extension("tmp");
    {
        let mut file = File::create(&tmp)?;
        writeln!(file, "folder\t{}", folder_key(folder))?;
        let mut names: Vec<_> = marks.keys().collect();
        names.sort();
        for name in names {
            let kind = match marks[name] {
                CullMark::Kept => "kept",
                CullMark::Rejected => "rejected",
            };
            writeln!(file, "{kind}\t{name}")?;
        }
        file.sync_all()?;
    }
    let _ = fs::remove_file(&path);
    fs::rename(&tmp, &path)?;
    Ok(())
}

fn file_path(dir: &Path, folder: &Path) -> PathBuf {
    let hash = fnv1a64(folder_key(folder).as_bytes());
    dir.join(format!("{hash:016x}.txt"))
}

fn folder_key(path: &Path) -> String {
    let canon = fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf());
    let text = canon.to_string_lossy();
    if let Some(rest) = text.strip_prefix(r"\\?\UNC\") {
        return format!(r"\\{rest}");
    }
    text.strip_prefix(r"\\?\").unwrap_or(&text).to_string()
}

pub(crate) fn desk_data_dir() -> Option<PathBuf> {
    Some(data_dir()?.join("PudduPic").join("desk"))
}

fn store_dir() -> io::Result<PathBuf> {
    let Some(base) = desk_data_dir() else {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            "no application data directory",
        ));
    };
    Ok(base.join("selections"))
}

fn data_dir() -> Option<PathBuf> {
    if let Some(appdata) = std::env::var_os("APPDATA") {
        return Some(PathBuf::from(appdata));
    }
    let home = PathBuf::from(std::env::var_os("HOME")?);
    if cfg!(target_os = "macos") {
        Some(home.join("Library").join("Application Support"))
    } else if let Some(xdg) = std::env::var_os("XDG_DATA_HOME") {
        Some(PathBuf::from(xdg))
    } else {
        Some(home.join(".local").join("share"))
    }
}

fn fnv1a64(bytes: &[u8]) -> u64 {
    let mut hash = 0xcbf29ce484222325u64;
    for byte in bytes {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_marks_per_folder() {
        let dir = std::env::temp_dir().join(format!(
            "puddupic-sel-{}-{}",
            std::process::id(),
            fnv1a64(b"keeps_marks_per_folder")
        ));
        let _ = fs::remove_dir_all(&dir);
        let roma = Path::new(r"D:\Shoots\Roma");
        let milano = Path::new(r"D:\Shoots\Milano");
        let mut roma_marks = HashMap::new();
        roma_marks.insert("DSC_0001.JPG".to_string(), CullMark::Kept);
        roma_marks.insert("DSC_0002.CR3".to_string(), CullMark::Rejected);
        save_in(&dir, roma, &roma_marks).unwrap();
        let mut milano_marks = HashMap::new();
        milano_marks.insert("DSC_0009.JPG".to_string(), CullMark::Kept);
        save_in(&dir, milano, &milano_marks).unwrap();

        let loaded = load_in(&dir, roma).unwrap();
        assert_eq!(loaded.get("DSC_0001.JPG"), Some(&CullMark::Kept));
        assert_eq!(loaded.get("DSC_0002.CR3"), Some(&CullMark::Rejected));
        assert_eq!(loaded.len(), 2);
        assert_eq!(
            load_in(&dir, milano).unwrap().get("DSC_0009.JPG"),
            Some(&CullMark::Kept)
        );

        save_in(&dir, roma, &HashMap::new()).unwrap();
        assert!(load_in(&dir, roma).unwrap().is_empty());
        assert_eq!(load_in(&dir, milano).unwrap().len(), 1);
        let _ = fs::remove_dir_all(&dir);
    }
}
