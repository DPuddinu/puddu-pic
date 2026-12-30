use std::fs;

use super::transfer::original_size;
use super::*;

#[test]
fn progress_accounting() {
    let start = UploadProgress::new(4, "Wedding".into());
    assert_eq!(start.done, 0);
    assert_eq!(start.total, 4);
    assert_eq!(start.fraction(), 0.0);
    assert_eq!(start.label(), "0/4");

    let mut mid = start.clone();
    mid.done = 2;
    mid.current_filename = "b.jpg".into();
    assert_eq!(mid.fraction(), 0.5);
    assert_eq!(mid.label(), "2/4 · b.jpg");

    let mut end = mid.clone();
    end.done = 4;
    end.finished = true;
    end.current_filename.clear();
    assert_eq!(end.fraction(), 1.0);
    assert_eq!(end.label(), "Uploaded 4/4 to Wedding");
}

#[test]
fn original_size_reads_metadata() {
    let path = std::env::temp_dir().join(format!(
        "puddupic-upload-size-{}-{}.jpg",
        std::process::id(),
        "meta"
    ));
    fs::write(&path, b"jpeg").unwrap();
    assert_eq!(original_size(&path, "meta.jpg").unwrap(), 4);
    let _ = fs::remove_file(&path);
}
