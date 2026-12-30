use serde::Deserialize;

use crate::gallery_name::DUPLICATE_GALLERY_NAME_ERROR;

#[derive(Debug, Clone)]
pub struct ApiError {
    pub status: Option<u16>,
    pub message: String,
}

impl ApiError {
    pub fn new(message: impl Into<String>) -> Self {
        Self {
            status: None,
            message: message.into(),
        }
    }

    pub fn with_status(status: u16, message: impl Into<String>) -> Self {
        Self {
            status: Some(status),
            message: message.into(),
        }
    }

    pub fn is_conflict(&self) -> bool {
        self.status == Some(409)
            || self
                .message
                .eq_ignore_ascii_case(DUPLICATE_GALLERY_NAME_ERROR)
    }
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum GalleryMode {
    Easy,
    Pro,
}

impl GalleryMode {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Easy => "easy",
            Self::Pro => "pro",
        }
    }
}

#[derive(Debug, Clone, Deserialize, serde::Serialize)]
pub struct GallerySummary {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub slug: String,
    #[serde(default, rename = "photoCount")]
    pub photo_count: u32,
    #[serde(default, rename = "previewUrl")]
    pub preview_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize, serde::Serialize)]
pub struct GalleryPhoto {
    pub id: String,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default, rename = "thumbUrl")]
    pub thumb_url: Option<String>,
    #[serde(default, rename = "avgRating")]
    pub avg_rating: f32,
    #[serde(default, rename = "totalRatings")]
    pub total_ratings: u32,
    #[serde(default)]
    pub color: Option<String>,
    #[serde(default)]
    pub filename: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PhotoPage {
    pub page: Vec<GalleryPhoto>,
    #[serde(rename = "hasMore")]
    pub has_more: bool,
    #[serde(rename = "totalCount")]
    pub total_count: u32,
}

#[derive(Debug, Clone)]
pub struct PhotoListQuery {
    pub offset: u32,
    pub limit: u32,
    pub sort: String,
    pub rating: Option<u8>,
    pub color: Option<String>,
    pub file_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(super) struct GalleryListResponse {
    pub(super) galleries: Vec<GallerySummary>,
}

#[derive(Debug, Deserialize)]
pub(super) struct GalleryCreateResponse {
    pub(super) gallery: GallerySummary,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PresignResponse {
    #[serde(rename = "uploadUrl")]
    pub upload_url: String,
    pub key: String,
    #[serde(rename = "contentType")]
    pub content_type: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RegisteredPhoto {
    pub id: String,
    #[serde(rename = "galleryId")]
    pub gallery_id: String,
    #[serde(rename = "gallerySlug")]
    pub gallery_slug: String,
}

#[derive(Debug, Deserialize)]
pub(super) struct RegisterResponse {
    pub(super) photo: RegisteredPhoto,
}

#[derive(Debug, Deserialize)]
pub(super) struct LoginResponse {
    pub(super) success: bool,
    pub(super) token: Option<String>,
    pub(super) error: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(super) struct ErrorBody {
    pub(super) error: Option<String>,
}
