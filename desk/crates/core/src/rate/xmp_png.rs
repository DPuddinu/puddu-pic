use std::fs::{self, File};
use std::io::{self, BufReader, Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};

use super::atomic_replace;

const PNG_IEND_CRC: [u8; 4] = [0xae, 0x42, 0x60, 0x82];

pub(super) fn read_png_metadata_prefix(path: &Path) -> io::Result<(Vec<u8>, bool)> {
    let file = File::open(path)?;
    let mut reader = BufReader::new(file);
    let mut signature = [0u8; 8];
    reader.read_exact(&mut signature)?;
    if signature != [137, 80, 78, 71, 13, 10, 26, 10] {
        return Ok((fs::read(path)?, true));
    }
    let mut out = signature.to_vec();
    let mut saw_iend = false;
    loop {
        let mut len_buf = [0u8; 4];
        if reader.read_exact(&mut len_buf).is_err() {
            break;
        }
        let len = u32::from_be_bytes(len_buf) as usize;
        let mut chunk_type = [0u8; 4];
        if reader.read_exact(&mut chunk_type).is_err() {
            break;
        }
        if &chunk_type == b"IDAT" {
            if reader.seek(SeekFrom::Current(len as i64 + 4)).is_err() {
                break;
            }
            continue;
        }
        if len > 2 * 1024 * 1024 || out.len() > 2 * 1024 * 1024 {
            return Ok((fs::read(path)?, true));
        }
        let mut payload = vec![0u8; len + 4];
        if reader.read_exact(&mut payload).is_err() {
            break;
        }
        out.extend_from_slice(&len_buf);
        out.extend_from_slice(&chunk_type);
        out.extend_from_slice(&payload);
        if &chunk_type == b"IEND" {
            saw_iend = true;
            break;
        }
    }
    if !saw_iend {
        out.extend_from_slice(&0u32.to_be_bytes());
        out.extend_from_slice(b"IEND");
        out.extend_from_slice(&PNG_IEND_CRC);
    }
    Ok((out, saw_iend))
}

fn sidecar_xmp_path(path: &Path) -> PathBuf {
    path.with_extension("xmp")
}

pub(super) fn read_sidecar_xmp_rating(path: &Path) -> io::Result<Option<u8>> {
    let xmp_path = sidecar_xmp_path(path);
    if !xmp_path.exists() {
        return Ok(None);
    }
    let data = fs::read(xmp_path)?;
    Ok(read_xmp_rating_from_bytes(&data))
}

pub(super) fn write_sidecar_xmp_rating(path: &Path, rating: Option<u8>) -> io::Result<()> {
    let xmp_path = sidecar_xmp_path(path);
    match rating {
        Some(stars) => {
            let stars = stars.clamp(1, 5);
            let xml = format!(
                "<x:xmpmeta xmlns:x=\"adobe:ns:meta/\">\n <rdf:RDF xmlns:rdf=\"http://www.w3.org/1999/02/22-rdf-syntax-ns#\">\n  <rdf:Description rdf:about=\"\" xmlns:xmp=\"http://ns.adobe.com/xap/1.0/\" xmp:Rating=\"{stars}\"/>\n </rdf:RDF>\n</x:xmpmeta>\n"
            );
            atomic_replace(&xmp_path, xml.as_bytes())
        }
        None => {
            if xmp_path.exists() {
                fs::remove_file(xmp_path)?;
            }
            Ok(())
        }
    }
}

pub(super) fn read_xmp_rating_from_bytes(data: &[u8]) -> Option<u8> {
    let text = String::from_utf8_lossy(data);
    for key in [
        "xmp:Rating=\"",
        "xmp:Rating='",
        ">xmp:Rating<",
        "xmp:Rating>",
    ] {
        if let Some(rating) = extract_xmp_rating(&text, key) {
            return Some(rating);
        }
    }
    None
}

fn extract_xmp_rating(text: &str, marker: &str) -> Option<u8> {
    let start = text.find(marker)? + marker.len();
    let slice = text.get(start..start.saturating_add(8))?;
    let digits: String = slice
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '-')
        .collect();
    let value: i32 = digits.parse().ok()?;
    if (1..=5).contains(&value) {
        Some(value as u8)
    } else {
        None
    }
}
