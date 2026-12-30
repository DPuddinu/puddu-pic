use super::*;
use image::codecs::jpeg::JpegEncoder;
use image::{ColorType, ImageEncoder};

#[test]
fn jpeg_rating_round_trip() {
    let dir = std::env::temp_dir().join("puddupic-rate-test");
    let _ = fs::create_dir_all(&dir);
    let path = dir.join("sample.jpg");
    let mut jpeg = Vec::new();
    JpegEncoder::new_with_quality(&mut jpeg, 80)
        .write_image(&[0u8; 8 * 8 * 3], 8, 8, ColorType::Rgb8.into())
        .unwrap();
    fs::write(&path, &jpeg).unwrap();

    write_rating(&path, PhotoKind::Jpeg, Some(4)).unwrap();
    assert_eq!(read_rating(&path).unwrap(), Some(4));

    write_rating(&path, PhotoKind::Jpeg, None).unwrap();
    assert_eq!(read_rating(&path).unwrap(), None);
}

#[test]
fn jpeg_xmp_rating_in_app1_header() {
    let dir = std::env::temp_dir().join("puddupic-rate-xmp-test");
    let _ = fs::create_dir_all(&dir);
    let path = dir.join("xmp.jpg");
    let xmp = b"http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:RDF><rdf:Description xmp:Rating=\"5\"/></rdf:RDF></x:xmpmeta>";
    let seg_len = (xmp.len() + 2) as u16;
    let mut bytes = vec![0xff, 0xd8, 0xff, 0xe1];
    bytes.extend_from_slice(&seg_len.to_be_bytes());
    bytes.extend_from_slice(xmp);
    bytes.extend_from_slice(&[0xff, 0xda, 0x00, 0x08, 0x00, 0xff, 0xd9]);
    fs::write(&path, &bytes).unwrap();

    assert_eq!(read_rating(&path).unwrap(), Some(5));
}

#[test]
fn raw_xmp_sidecar_rating_round_trip() {
    let dir = std::env::temp_dir().join("puddupic-rate-raw-test");
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    let raw_path = dir.join("DSC0001.CR3");
    fs::write(&raw_path, b"raw").unwrap();

    write_rating(&raw_path, PhotoKind::Raw, Some(3)).unwrap();
    assert_eq!(read_rating(&raw_path).unwrap(), Some(3));
    assert!(dir.join("DSC0001.xmp").exists());

    write_rating(&raw_path, PhotoKind::Raw, None).unwrap();
    assert_eq!(read_rating(&raw_path).unwrap(), None);
    let _ = fs::remove_dir_all(&dir);
}

fn jpeg_sos_offset(bytes: &[u8]) -> usize {
    let mut i = 2usize;
    while i + 1 < bytes.len() {
        if bytes[i] != 0xff {
            break;
        }
        while i < bytes.len() && bytes[i] == 0xff {
            i += 1;
        }
        if i >= bytes.len() {
            break;
        }
        let marker = bytes[i];
        i += 1;
        if marker == 0xda {
            return i - 2;
        }
        if marker == 0xd9 || marker == 0x00 || marker == 0x01 || (0xd0..=0xd8).contains(&marker) {
            continue;
        }
        if i + 1 >= bytes.len() {
            break;
        }
        let seg_len = u16::from_be_bytes([bytes[i], bytes[i + 1]]) as usize;
        i += seg_len;
    }
    panic!("jpeg sos");
}

#[test]
fn jpeg_rating_write_preserves_entropy() {
    let dir = std::env::temp_dir().join("puddupic-rate-entropy-test");
    let _ = fs::create_dir_all(&dir);
    let path = dir.join("entropy.jpg");
    let mut jpeg = Vec::new();
    JpegEncoder::new_with_quality(&mut jpeg, 80)
        .write_image(&[0u8; 8 * 8 * 3], 8, 8, ColorType::Rgb8.into())
        .unwrap();
    fs::write(&path, &jpeg).unwrap();
    let original_sos = jpeg_sos_offset(&jpeg);

    write_rating(&path, PhotoKind::Jpeg, Some(4)).unwrap();
    let rated = fs::read(&path).unwrap();
    let rated_sos = jpeg_sos_offset(&rated);
    assert_eq!(&jpeg[original_sos..], &rated[rated_sos..]);
    assert_eq!(read_rating(&path).unwrap(), Some(4));

    write_rating(&path, PhotoKind::Jpeg, Some(5)).unwrap();
    let rerated = fs::read(&path).unwrap();
    assert_eq!(rated.len(), rerated.len());
    let rerated_sos = jpeg_sos_offset(&rerated);
    assert_eq!(&rated[rated_sos..], &rerated[rerated_sos..]);
    assert_eq!(read_rating(&path).unwrap(), Some(5));
}

#[test]
fn png_rating_round_trip() {
    use image::codecs::png::PngEncoder;

    let dir = std::env::temp_dir().join("puddupic-rate-png-test");
    let _ = fs::create_dir_all(&dir);
    let path = dir.join("sample.png");
    let mut png = Vec::new();
    PngEncoder::new(&mut png)
        .write_image(&[0u8; 8 * 8 * 3], 8, 8, ColorType::Rgb8.into())
        .unwrap();
    fs::write(&path, &png).unwrap();

    write_rating(&path, PhotoKind::Png, Some(2)).unwrap();
    assert_eq!(read_rating(&path).unwrap(), Some(2));

    write_rating(&path, PhotoKind::Png, None).unwrap();
    assert_eq!(read_rating(&path).unwrap(), None);
}
