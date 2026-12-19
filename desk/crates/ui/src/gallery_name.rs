pub const GALLERY_NAME_MAX: usize = 120;
pub const DUPLICATE_GALLERY_NAME_ERROR: &str = "A gallery with this name already exists";
pub const EMPTY_GALLERY_NAME_ERROR: &str = "Gallery name is required";
pub const LONG_GALLERY_NAME_ERROR: &str = "Gallery name must be 120 characters or fewer";
pub const NOTHING_TO_UPLOAD_ERROR: &str = "No kept photos to upload";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GalleryNameError {
    Empty,
    TooLong,
}

impl GalleryNameError {
    pub fn message(&self) -> &'static str {
        match self {
            Self::Empty => EMPTY_GALLERY_NAME_ERROR,
            Self::TooLong => LONG_GALLERY_NAME_ERROR,
        }
    }
}

pub fn validate_gallery_name(name: &str) -> Result<String, GalleryNameError> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return Err(GalleryNameError::Empty);
    }
    if trimmed.chars().count() > GALLERY_NAME_MAX {
        return Err(GalleryNameError::TooLong);
    }
    Ok(trimmed.to_string())
}

pub fn gallery_name_key(name: &str) -> String {
    name.trim().to_lowercase()
}

pub fn is_duplicate_gallery_name<'a, I>(name: &str, existing: I) -> bool
where
    I: IntoIterator<Item = &'a str>,
{
    let key = gallery_name_key(name);
    if key.is_empty() {
        return false;
    }
    existing
        .into_iter()
        .any(|candidate| gallery_name_key(candidate) == key)
}

pub fn content_type_for_filename(filename: &str) -> Option<&'static str> {
    let ext = filename
        .rsplit_once('.')
        .map(|(_, ext)| ext)
        .filter(|ext| !ext.is_empty())?
        .to_ascii_lowercase();
    Some(match ext.as_str() {
        "jpg" | "jpeg" => "image/jpeg",
        "png" => "image/png",
        "cr2" => "image/x-canon-cr2",
        "cr3" => "image/x-canon-cr3",
        "nef" => "image/x-nikon-nef",
        "arw" => "image/x-sony-arw",
        "dng" => "image/x-adobe-dng",
        "raf" => "image/x-fuji-raf",
        "orf" => "image/x-olympus-orf",
        "rw2" => "image/x-panasonic-rw2",
        "raw" => "application/octet-stream",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_gallery_names() {
        assert_eq!(validate_gallery_name(""), Err(GalleryNameError::Empty));
        assert_eq!(validate_gallery_name("   "), Err(GalleryNameError::Empty));
        assert_eq!(
            validate_gallery_name(&"a".repeat(121)),
            Err(GalleryNameError::TooLong)
        );
        assert_eq!(
            validate_gallery_name("  Wedding Day  ").unwrap(),
            "Wedding Day"
        );
        assert_eq!(validate_gallery_name(&"a".repeat(120)).unwrap().len(), 120);
    }

    #[test]
    fn detects_duplicate_names_case_insensitively() {
        let existing = ["Wedding", "Ceremony"];
        assert!(is_duplicate_gallery_name(
            "  wedding ",
            existing.iter().copied()
        ));
        assert!(is_duplicate_gallery_name(
            "CEREMONY",
            existing.iter().copied()
        ));
        assert!(!is_duplicate_gallery_name(
            "Reception",
            existing.iter().copied()
        ));
    }

    #[test]
    fn maps_content_types_for_desk_extensions() {
        assert_eq!(content_type_for_filename("shot.JPG"), Some("image/jpeg"));
        assert_eq!(content_type_for_filename("shot.jpeg"), Some("image/jpeg"));
        assert_eq!(content_type_for_filename("shot.png"), Some("image/png"));
        assert_eq!(
            content_type_for_filename("shot.CR2"),
            Some("image/x-canon-cr2")
        );
        assert_eq!(
            content_type_for_filename("shot.cr3"),
            Some("image/x-canon-cr3")
        );
        assert_eq!(
            content_type_for_filename("shot.nef"),
            Some("image/x-nikon-nef")
        );
        assert_eq!(
            content_type_for_filename("shot.arw"),
            Some("image/x-sony-arw")
        );
        assert_eq!(
            content_type_for_filename("shot.dng"),
            Some("image/x-adobe-dng")
        );
        assert_eq!(
            content_type_for_filename("shot.raf"),
            Some("image/x-fuji-raf")
        );
        assert_eq!(
            content_type_for_filename("shot.orf"),
            Some("image/x-olympus-orf")
        );
        assert_eq!(
            content_type_for_filename("shot.rw2"),
            Some("image/x-panasonic-rw2")
        );
        assert_eq!(
            content_type_for_filename("shot.raw"),
            Some("application/octet-stream")
        );
        assert_eq!(content_type_for_filename("shot.txt"), None);
    }
}
