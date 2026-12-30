use super::raw_embed::{jpeg_slice_at, push_unique_jpeg};

pub(super) fn collect_tiff_jpegs<'a>(buf: &'a [u8], found: &mut Vec<&'a [u8]>) {
    let Some((le, mut ifd_offset)) = tiff_layout(buf) else {
        return;
    };
    let mut visited = Vec::new();
    let mut ifd_guard = 0usize;
    while ifd_offset != 0 && ifd_guard < 8 {
        ifd_guard += 1;
        let Some(next) = walk_tiff_ifd(buf, le, ifd_offset, found, &mut visited, 0) else {
            break;
        };
        ifd_offset = next;
    }
}

pub(super) fn tiff_layout(buf: &[u8]) -> Option<(bool, usize)> {
    if buf.len() < 8 {
        return None;
    }
    let le = match &buf[0..2] {
        b"II" => true,
        b"MM" => false,
        _ => return None,
    };
    let magic = read_tiff_u16(buf, 2, le)?;
    if !matches!(magic, 0x002a | 0x4f52 | 0x5352 | 0x0055) {
        return None;
    }
    let ifd_offset = read_tiff_u32(buf, 4, le)? as usize;
    Some((le, ifd_offset))
}

pub(super) fn tiff_orientation(buf: &[u8]) -> Option<u16> {
    let (le, ifd_offset) = tiff_layout(buf)?;
    let count = read_tiff_u16(buf, ifd_offset, le)? as usize;
    let mut entry = ifd_offset.checked_add(2)?;
    for _ in 0..count {
        let tag = read_tiff_u16(buf, entry, le)?;
        if tag == 0x0112 {
            let value = tiff_entry_u32(buf, le, entry)?;
            let orientation = value as u16;
            if (1..=8).contains(&orientation) {
                return Some(orientation);
            }
            return None;
        }
        entry = entry.checked_add(12)?;
    }
    None
}

#[derive(Default)]
struct TiffIfdFields<'a> {
    compression: u32,
    strip_offset: Option<usize>,
    strip_count: Option<usize>,
    jpeg_offset: Option<usize>,
    jpeg_len: Option<usize>,
    sub_ifds: Vec<u32>,
    jpg_from_raw: Option<&'a [u8]>,
}

fn parse_tiff_ifd_fields<'a>(
    buf: &'a [u8],
    le: bool,
    ifd_offset: usize,
    count: usize,
) -> Option<TiffIfdFields<'a>> {
    let mut entry = ifd_offset.checked_add(2)?;
    let mut fields = TiffIfdFields::default();
    for _ in 0..count {
        let tag = read_tiff_u16(buf, entry, le)?;
        match tag {
            0x0103 => fields.compression = tiff_entry_u32(buf, le, entry).unwrap_or(0),
            0x0111 => fields.strip_offset = tiff_entry_u32(buf, le, entry).map(|v| v as usize),
            0x0117 => fields.strip_count = tiff_entry_u32(buf, le, entry).map(|v| v as usize),
            0x0201 => fields.jpeg_offset = tiff_entry_u32(buf, le, entry).map(|v| v as usize),
            0x0202 => fields.jpeg_len = tiff_entry_u32(buf, le, entry).map(|v| v as usize),
            0x002e => fields.jpg_from_raw = tiff_entry_blob(buf, le, entry),
            0x014a => fields.sub_ifds = tiff_entry_u32s(buf, le, entry),
            _ => {}
        }
        entry = entry.checked_add(12)?;
    }
    Some(fields)
}

fn collect_ifd_jpegs<'a>(buf: &'a [u8], fields: &TiffIfdFields<'a>, found: &mut Vec<&'a [u8]>) {
    if let (Some(offset), Some(len)) = (fields.jpeg_offset, fields.jpeg_len)
        && let Some(jpeg) = jpeg_slice_at(buf, offset, len)
    {
        push_unique_jpeg(found, jpeg);
    }
    if matches!(fields.compression, 6 | 7 | 34892)
        && let (Some(offset), Some(len)) = (fields.strip_offset, fields.strip_count)
        && let Some(jpeg) = jpeg_slice_at(buf, offset, len)
    {
        push_unique_jpeg(found, jpeg);
    }
    if let Some(blob) = fields.jpg_from_raw
        && blob.len() >= 32
        && blob[0] == 0xff
        && blob[1] == 0xd8
    {
        push_unique_jpeg(found, blob);
    }
}

fn walk_tiff_ifd<'a>(
    buf: &'a [u8],
    le: bool,
    ifd_offset: usize,
    found: &mut Vec<&'a [u8]>,
    visited: &mut Vec<usize>,
    depth: usize,
) -> Option<usize> {
    if depth > 4 || visited.contains(&ifd_offset) {
        return Some(0);
    }
    visited.push(ifd_offset);
    let count = read_tiff_u16(buf, ifd_offset, le)? as usize;
    if count > 512 {
        return None;
    }
    let fields = parse_tiff_ifd_fields(buf, le, ifd_offset, count)?;
    collect_ifd_jpegs(buf, &fields, found);
    for sub in fields.sub_ifds {
        let _ = walk_tiff_ifd(buf, le, sub as usize, found, visited, depth + 1);
    }
    let next_at = ifd_offset.checked_add(2)?.checked_add(count.checked_mul(12)?)?;
    Some(read_tiff_u32(buf, next_at, le)? as usize)
}

fn tiff_entry_blob<'a>(buf: &'a [u8], le: bool, entry: usize) -> Option<&'a [u8]> {
    let typ = read_tiff_u16(buf, entry.checked_add(2)?, le)?;
    let count = read_tiff_u32(buf, entry.checked_add(4)?, le)? as usize;
    let unit = tiff_type_size(typ)?;
    let nbytes = unit.checked_mul(count)?;
    let data_off = if nbytes <= 4 {
        entry.checked_add(8)?
    } else {
        read_tiff_u32(buf, entry.checked_add(8)?, le)? as usize
    };
    buf.get(data_off..data_off.checked_add(nbytes)?)
}

fn tiff_entry_u32(buf: &[u8], le: bool, entry: usize) -> Option<u32> {
    tiff_entry_u32s(buf, le, entry).into_iter().next()
}

fn tiff_entry_u32s(buf: &[u8], le: bool, entry: usize) -> Vec<u32> {
    let Some(typ) = read_tiff_u16(buf, entry.saturating_add(2), le) else {
        return Vec::new();
    };
    let Some(count) = read_tiff_u32(buf, entry.saturating_add(4), le) else {
        return Vec::new();
    };
    let count = count as usize;
    if count == 0 || count > 64 {
        return Vec::new();
    }
    let Some(unit) = tiff_type_size(typ) else {
        return Vec::new();
    };
    let Some(nbytes) = unit.checked_mul(count) else {
        return Vec::new();
    };
    let data_off = if nbytes <= 4 {
        entry + 8
    } else {
        match read_tiff_u32(buf, entry + 8, le) {
            Some(off) => off as usize,
            None => return Vec::new(),
        }
    };
    let mut values = Vec::with_capacity(count);
    for i in 0..count {
        let off = data_off + i * unit;
        let value = match typ {
            1 | 7 => buf.get(off).copied().map(u32::from),
            3 => read_tiff_u16(buf, off, le).map(u32::from),
            4 | 13 => read_tiff_u32(buf, off, le),
            _ => None,
        };
        let Some(value) = value else {
            break;
        };
        values.push(value);
    }
    values
}

fn tiff_type_size(typ: u16) -> Option<usize> {
    Some(match typ {
        1 | 2 | 6 | 7 => 1,
        3 | 8 => 2,
        4 | 9 | 11 | 13 => 4,
        5 | 10 | 12 => 8,
        _ => return None,
    })
}

fn read_tiff_u16(buf: &[u8], off: usize, le: bool) -> Option<u16> {
    let bytes = buf.get(off..off.checked_add(2)?)?;
    Some(if le {
        u16::from_le_bytes([bytes[0], bytes[1]])
    } else {
        u16::from_be_bytes([bytes[0], bytes[1]])
    })
}

fn read_tiff_u32(buf: &[u8], off: usize, le: bool) -> Option<u32> {
    let bytes = buf.get(off..off.checked_add(4)?)?;
    Some(if le {
        u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])
    } else {
        u32::from_be_bytes([bytes[0], bytes[1], bytes[2], bytes[3]])
    })
}
