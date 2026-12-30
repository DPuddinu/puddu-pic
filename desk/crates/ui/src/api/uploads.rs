use std::fs;
use std::io::Read;
use std::path::Path;
use std::time::Duration;

use serde_json::json;

use super::types::RegisterResponse;
use super::{ApiClient, ApiError, PresignResponse, RegisteredPhoto, map_ureq};

impl ApiClient {
    pub fn fetch_bytes(&self, url: &str) -> Result<Vec<u8>, ApiError> {
        let resolved = self.resolve_url(url);
        let mut request = self.agent.get(&resolved).timeout(Duration::from_secs(30));
        if self.is_same_origin(&resolved) {
            let token = self
                .token
                .as_deref()
                .ok_or_else(|| ApiError::new("Not signed in"))?;
            request = request.set("Authorization", &format!("Bearer {token}"));
        }
        let response = map_ureq(request.call())?;
        let mut bytes = Vec::new();
        response
            .into_reader()
            .read_to_end(&mut bytes)
            .map_err(|err| ApiError::new(format!("Could not read image: {err}")))?;
        Ok(bytes)
    }

    pub fn presign(
        &self,
        filename: &str,
        content_type: &str,
        content_length: u64,
    ) -> Result<PresignResponse, ApiError> {
        let url = format!("{}/api/v1/uploads", self.base_url);
        let request =
            self.authorized_json(self.agent.post(&url).timeout(Duration::from_secs(30)))?;
        let response = map_ureq(request.send_json(json!({
            "filename": filename,
            "contentType": content_type,
            "contentLength": content_length,
        })))?;
        response
            .into_json()
            .map_err(|err| ApiError::new(format!("Presign response was invalid: {err}")))
    }

    pub fn put_bytes(
        &self,
        upload_url: &str,
        content_type: &str,
        bytes: &[u8],
    ) -> Result<(), ApiError> {
        self.put_reader(upload_url, content_type, bytes.len() as u64, bytes)
    }

    pub fn put_reader(
        &self,
        upload_url: &str,
        content_type: &str,
        content_length: u64,
        reader: impl Read,
    ) -> Result<(), ApiError> {
        let response = self
            .agent
            .put(upload_url)
            .timeout(Duration::from_secs(120))
            .set("Content-Type", content_type)
            .set("Content-Length", &content_length.to_string())
            .send(reader);
        map_ureq(response)?;
        Ok(())
    }

    pub fn put_file(
        &self,
        upload_url: &str,
        content_type: &str,
        path: &Path,
        content_length: u64,
    ) -> Result<(), ApiError> {
        let file = fs::File::open(path)
            .map_err(|err| ApiError::new(format!("Could not read {}: {err}", path.display())))?;
        self.put_reader(upload_url, content_type, content_length, file)
    }

    pub fn register_photo(
        &self,
        gallery_id: &str,
        r2_key: &str,
        filename: &str,
        source_kind: &str,
        preview_r2_key: Option<&str>,
        rating: Option<u8>,
    ) -> Result<RegisteredPhoto, ApiError> {
        let url = format!("{}/api/v1/galleries/{gallery_id}/photos", self.base_url);
        let request =
            self.authorized_json(self.agent.post(&url).timeout(Duration::from_secs(30)))?;
        let mut body = json!({
            "r2Key": r2_key,
            "filename": filename,
            "sourceKind": source_kind,
        });
        if let Some(preview) = preview_r2_key {
            body["previewR2Key"] = json!(preview);
        }
        if let Some(rating) = rating {
            body["rating"] = json!(rating);
        }
        let response = map_ureq(request.send_json(body))?;
        let parsed: RegisterResponse = response
            .into_json()
            .map_err(|err| ApiError::new(format!("Register response was invalid: {err}")))?;
        Ok(parsed.photo)
    }
}
