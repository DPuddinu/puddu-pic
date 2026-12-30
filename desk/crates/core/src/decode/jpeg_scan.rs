pub(super) fn find_jpeg_soi(buf: &[u8], from: usize) -> Option<usize> {
    let mut i = from;
    while i + 1 < buf.len() {
        let rel = find_byte(&buf[i..], 0xff)?;
        let pos = i + rel;
        if pos + 1 < buf.len() && buf[pos + 1] == 0xd8 {
            return Some(pos);
        }
        i = pos + 1;
    }
    None
}

fn find_byte(haystack: &[u8], needle: u8) -> Option<usize> {
    const CHUNK: usize = 64;
    let mut i = 0usize;
    while i < haystack.len() {
        let end = (i + CHUNK).min(haystack.len());
        if let Some(off) = haystack[i..end].iter().position(|&b| b == needle) {
            return Some(i + off);
        }
        i = end;
    }
    None
}

fn next_jpeg_marker(data: &[u8], pos: &mut usize, limit: usize) -> Option<u8> {
    if *pos >= limit || data[*pos] != 0xff {
        return None;
    }
    while *pos < limit && data[*pos] == 0xff {
        *pos += 1;
    }
    if *pos >= limit {
        return None;
    }
    let marker = data[*pos];
    *pos += 1;
    Some(marker)
}

fn is_standalone_marker(marker: u8) -> bool {
    marker == 0x00 || marker == 0x01 || (0xd0..=0xd8).contains(&marker)
}

fn skip_jpeg_segment(data: &[u8], pos: &mut usize) -> bool {
    if *pos + 2 > data.len() {
        return false;
    }
    let seg_len = u16::from_be_bytes([data[*pos], data[*pos + 1]]) as usize;
    if seg_len < 2 || *pos + seg_len > data.len() {
        return false;
    }
    *pos += seg_len;
    true
}

pub(super) fn jpeg_preview_headers_ok(data: &[u8]) -> bool {
    if data.len() < 4 || data[0] != 0xff || data[1] != 0xd8 {
        return false;
    }
    let mut pos = 2usize;
    let mut saw_sof = false;
    let limit = data.len().min(256 * 1024);
    while pos + 1 < limit {
        let Some(marker) = next_jpeg_marker(data, &mut pos, limit) else {
            return false;
        };
        if marker == 0xda {
            return saw_sof;
        }
        if marker == 0xd9 {
            return false;
        }
        if is_standalone_marker(marker) {
            continue;
        }
        if matches!(marker, 0xc0..=0xc3 | 0xc5..=0xc7 | 0xc9..=0xcb | 0xcd..=0xcf) {
            if marker == 0xc3 {
                return false;
            }
            saw_sof = true;
        }
        if !skip_jpeg_segment(data, &mut pos) {
            return false;
        }
    }
    false
}

enum ScanStep {
    Continue,
    EnterScan,
    Done(usize),
    Invalid,
}

fn step_marker_segment(data: &[u8], pos: &mut usize) -> ScanStep {
    let Some(marker) = next_jpeg_marker(data, pos, data.len()) else {
        return ScanStep::Invalid;
    };
    if marker == 0xd9 {
        return ScanStep::Done(*pos);
    }
    if is_standalone_marker(marker) {
        return ScanStep::Continue;
    }
    if !skip_jpeg_segment(data, pos) {
        return ScanStep::Invalid;
    }
    if marker == 0xda {
        ScanStep::EnterScan
    } else {
        ScanStep::Continue
    }
}

fn step_entropy_scan(data: &[u8], pos: &mut usize) -> ScanStep {
    let Some(rel) = find_byte(&data[*pos..], 0xff) else {
        return ScanStep::Invalid;
    };
    *pos += rel;
    if *pos + 1 >= data.len() {
        return ScanStep::Invalid;
    }
    let next = data[*pos + 1];
    if next == 0xd9 {
        return ScanStep::Done(*pos + 2);
    }
    if next == 0x00 || (0xd0..=0xd7).contains(&next) || next == 0xff {
        *pos += if next == 0xff { 1 } else { 2 };
        return ScanStep::EnterScan;
    }
    // Another marker (e.g. progressive SOS or DNL)
    ScanStep::Continue
}

pub(super) fn scan_jpeg_end(data: &[u8]) -> Option<usize> {
    if data.len() < 4 || data[0] != 0xff || data[1] != 0xd8 {
        return None;
    }
    let mut pos = 2usize;
    let mut in_scan = false;
    while pos + 1 < data.len() {
        let step = if in_scan {
            step_entropy_scan(data, &mut pos)
        } else {
            step_marker_segment(data, &mut pos)
        };
        match step {
            ScanStep::Continue => in_scan = false,
            ScanStep::EnterScan => in_scan = true,
            ScanStep::Done(end) => return Some(end),
            ScanStep::Invalid => return None,
        }
    }
    None
}
