use std::fs::{self, File, OpenOptions};
use std::io::{self, BufReader, Read, Seek, SeekFrom, Write};
use std::path::Path;

use little_exif::exif_tag::ExifTag;
use little_exif::filetype::FileExtension;
use little_exif::ifd::ExifTagGroup;
use little_exif::metadata::Metadata;

use super::{
    MAX_JPEG_HEADER_BYTES, RATING_TAG, load_metadata, replace_path, temp_path,
    write_container_rating,
};

struct JpegHeaderLayout {
    header: Vec<u8>,
    sos_offset: u64,
    exif_start: Option<usize>,
    exif_segment: Option<Vec<u8>>,
}

pub(super) fn write_jpeg_rating(path: &Path, rating: Option<u8>) -> io::Result<()> {
    let Some(layout) = parse_jpeg_header_layout(path)? else {
        return write_container_rating(path, FileExtension::JPEG, rating);
    };

    let mut metadata = match layout.exif_segment.as_ref() {
        Some(segment) => {
            let mut container = vec![0xff, 0xd8];
            container.extend_from_slice(segment);
            container.extend_from_slice(&[0xff, 0xd9]);
            match load_metadata(&container, FileExtension::JPEG)? {
                Some(metadata) => metadata,
                None => Metadata::new(),
            }
        }
        None => Metadata::new(),
    };

    let removed = metadata.remove_tag_by_hex_group(RATING_TAG, ExifTagGroup::GENERIC);
    match rating {
        Some(stars) => {
            let stars = stars.clamp(1, 5);
            metadata.set_tag(ExifTag::UnknownINT16U(
                vec![u16::from(stars)],
                RATING_TAG,
                ExifTagGroup::GENERIC,
            ));
        }
        None if removed == 0 => return Ok(()),
        None => {}
    }

    let new_app1 = match metadata.as_u8_vec(FileExtension::JPEG) {
        Ok(bytes) if bytes.len() >= 4 && bytes[0] == 0xff && bytes[1] == 0xe1 => bytes,
        _ => return write_container_rating(path, FileExtension::JPEG, rating),
    };
    if new_app1.len() > u16::MAX as usize + 2 {
        return write_container_rating(path, FileExtension::JPEG, rating);
    }

    if let (Some(start), Some(segment)) = (layout.exif_start, layout.exif_segment.as_ref()) {
        if segment.len() == new_app1.len() {
            if patch_jpeg_app1_in_place(path, start as u64, &new_app1).is_ok() {
                return Ok(());
            }
        }
    }

    splice_jpeg_app1(path, &layout, &new_app1)
}

fn read_marker_byte<R: Read>(reader: &mut R, header: &mut Vec<u8>) -> Option<u8> {
    let mut byte = [0u8; 1];
    reader.read_exact(&mut byte).ok()?;
    if byte[0] != 0xff {
        return None;
    }
    header.push(0xff);
    let mut marker = [0u8; 1];
    loop {
        reader.read_exact(&mut marker).ok()?;
        header.push(marker[0]);
        if marker[0] != 0xff {
            return Some(marker[0]);
        }
    }
}

fn read_segment_payload<R: Read>(reader: &mut R, header: &mut Vec<u8>) -> Option<([u8; 2], Vec<u8>)> {
    let mut len_bytes = [0u8; 2];
    reader.read_exact(&mut len_bytes).ok()?;
    let seg_len = u16::from_be_bytes(len_bytes) as usize;
    if seg_len < 2 {
        return None;
    }
    let mut payload = vec![0u8; seg_len - 2];
    reader.read_exact(&mut payload).ok()?;
    header.extend_from_slice(&len_bytes);
    header.extend_from_slice(&payload);
    Some((len_bytes, payload))
}

fn parse_jpeg_header_layout(path: &Path) -> io::Result<Option<JpegHeaderLayout>> {
    let file = File::open(path)?;
    let mut reader = BufReader::with_capacity(16 * 1024, file);
    let mut header = Vec::new();
    let mut soi = [0u8; 2];
    if reader.read_exact(&mut soi).is_err() || soi != [0xff, 0xd8] {
        return Ok(None);
    }
    header.extend_from_slice(&soi);

    let mut exif_start = None;
    let mut exif_segment = None;

    while header.len() <= MAX_JPEG_HEADER_BYTES {
        let Some(m) = read_marker_byte(&mut reader, &mut header) else {
            return Ok(None);
        };
        if m == 0xda || m == 0xd9 {
            let sos_offset = header.len() as u64 - 2;
            header.truncate(header.len() - 2);
            return Ok(Some(JpegHeaderLayout {
                header,
                sos_offset,
                exif_start,
                exif_segment,
            }));
        }
        if m == 0x00 || m == 0x01 || (0xd0..=0xd8).contains(&m) {
            continue;
        }
        let segment_start = header.len() - 2;
        let Some((len_bytes, payload)) = read_segment_payload(&mut reader, &mut header) else {
            return Ok(None);
        };
        if m == 0xe1 && payload.starts_with(b"Exif\0\0") && exif_segment.is_none() {
            exif_start = Some(segment_start);
            let mut segment = Vec::with_capacity(4 + payload.len());
            segment.extend_from_slice(&[0xff, 0xe1]);
            segment.extend_from_slice(&len_bytes);
            segment.extend_from_slice(&payload);
            exif_segment = Some(segment);
        }
    }
    Ok(None)
}

fn patch_jpeg_app1_in_place(path: &Path, offset: u64, app1: &[u8]) -> io::Result<()> {
    let mut file = OpenOptions::new().write(true).open(path)?;
    file.seek(SeekFrom::Start(offset))?;
    file.write_all(app1)?;
    file.flush()?;
    Ok(())
}

fn splice_jpeg_app1(path: &Path, layout: &JpegHeaderLayout, new_app1: &[u8]) -> io::Result<()> {
    let mut header = Vec::with_capacity(layout.header.len() + new_app1.len());
    if let (Some(start), Some(segment)) = (layout.exif_start, layout.exif_segment.as_ref()) {
        let end = start + segment.len();
        if end > layout.header.len() {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                "jpeg exif segment range",
            ));
        }
        header.extend_from_slice(&layout.header[..start]);
        header.extend_from_slice(new_app1);
        header.extend_from_slice(&layout.header[end..]);
    } else {
        header.extend_from_slice(&layout.header[..2.min(layout.header.len())]);
        header.extend_from_slice(new_app1);
        if layout.header.len() > 2 {
            header.extend_from_slice(&layout.header[2..]);
        }
    }

    let tmp = temp_path(path);
    {
        let mut out = File::create(&tmp)?;
        out.write_all(&header)?;
        let mut src = File::open(path)?;
        src.seek(SeekFrom::Start(layout.sos_offset))?;
        io::copy(&mut src, &mut out)?;
        out.flush()?;
    }
    match replace_path(&tmp, path) {
        Ok(()) => Ok(()),
        Err(err) => {
            let _ = fs::remove_file(&tmp);
            Err(err)
        }
    }
}
