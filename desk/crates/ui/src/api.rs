mod env;
#[cfg(test)]
mod test_server;
#[cfg(test)]
mod tests;
mod types;
mod uploads;

use std::time::Duration;

use serde_json::json;

pub use env::{api_base_url, encode_query, login_with_env};
pub use types::{
    ApiError, GalleryMode, GalleryPhoto, GallerySummary, PhotoListQuery, PhotoPage,
    PresignResponse, RegisteredPhoto,
};

use types::{ErrorBody, GalleryCreateResponse, GalleryListResponse, LoginResponse};

#[derive(Clone)]
pub struct ApiClient {
    pub(super) base_url: String,
    pub(super) token: Option<String>,
    pub(super) agent: ureq::Agent,
}

impl ApiClient {
    pub fn new(base_url: impl Into<String>) -> Self {
        Self {
            base_url: env::trim_slash(base_url.into()),
            token: None,
            agent: ureq::agent(),
        }
    }

    pub fn from_env() -> Result<Self, ApiError> {
        Ok(Self::new(api_base_url()?))
    }

    pub fn token(&self) -> Option<&str> {
        self.token.as_deref()
    }

    pub fn set_token(&mut self, token: Option<String>) {
        self.token = token;
    }

    pub fn login(&mut self, username: &str, password: &str) -> Result<(), ApiError> {
        let url = format!("{}/api/v1/auth/login", self.base_url);
        let response = self
            .agent
            .post(&url)
            .timeout(Duration::from_secs(20))
            .set("Content-Type", "application/json")
            .send_json(json!({ "username": username, "password": password }));
        let response = map_ureq(response)?;
        let body: LoginResponse = response
            .into_json()
            .map_err(|err| ApiError::new(format!("Login response was invalid: {err}")))?;
        if !body.success {
            return Err(ApiError::with_status(
                401,
                body.error.unwrap_or_else(|| "Login failed".to_string()),
            ));
        }
        let token = body
            .token
            .filter(|value| !value.is_empty())
            .ok_or_else(|| ApiError::new("Login did not return a token"))?;
        self.token = Some(token);
        Ok(())
    }

    pub fn list_galleries(&self) -> Result<Vec<GallerySummary>, ApiError> {
        let url = format!("{}/api/v1/galleries", self.base_url);
        let response = self.authorized(self.agent.get(&url).timeout(Duration::from_secs(20)))?;
        let body: GalleryListResponse = response
            .into_json()
            .map_err(|err| ApiError::new(format!("Gallery list was invalid: {err}")))?;
        Ok(body.galleries)
    }

    pub fn create_gallery(
        &self,
        name: &str,
        mode: GalleryMode,
    ) -> Result<GallerySummary, ApiError> {
        let url = format!("{}/api/v1/galleries", self.base_url);
        let request =
            self.authorized_json(self.agent.post(&url).timeout(Duration::from_secs(20)))?;
        let response = map_ureq(request.send_json(json!({ "name": name, "mode": mode.as_str() })))?;
        let body: GalleryCreateResponse = response
            .into_json()
            .map_err(|err| ApiError::new(format!("Create gallery response was invalid: {err}")))?;
        Ok(body.gallery)
    }

    pub fn rename_gallery(&self, id: &str, name: &str) -> Result<GallerySummary, ApiError> {
        let url = format!("{}/api/v1/galleries/{id}", self.base_url);
        let request = self.authorized_json(
            self.agent
                .request("PATCH", &url)
                .timeout(Duration::from_secs(20)),
        )?;
        let response = map_ureq(request.send_json(json!({ "name": name })))?;
        let body: GalleryCreateResponse = response
            .into_json()
            .map_err(|err| ApiError::new(format!("Rename gallery response was invalid: {err}")))?;
        Ok(body.gallery)
    }

    pub fn delete_gallery(&self, id: &str) -> Result<(), ApiError> {
        let url = format!("{}/api/v1/galleries/{id}", self.base_url);
        let request = self.authorized(self.agent.delete(&url).timeout(Duration::from_secs(30)))?;
        let _ = request;
        Ok(())
    }

    pub fn list_photos(
        &self,
        gallery_id: &str,
        query: &PhotoListQuery,
    ) -> Result<PhotoPage, ApiError> {
        let mut url = format!(
            "{}/api/v1/galleries/{gallery_id}/photos?limit={}&offset={}&sort={}",
            self.base_url,
            query.limit,
            query.offset,
            encode_query(&query.sort)
        );
        if let Some(rating) = query.rating {
            url.push_str(&format!("&rating={rating}"));
        }
        if let Some(color) = query.color.as_deref() {
            url.push_str("&color=");
            url.push_str(&encode_query(color));
        }
        if let Some(file_name) = query.file_name.as_deref() {
            url.push_str("&fileName=");
            url.push_str(&encode_query(file_name));
        }
        let response = self.authorized(self.agent.get(&url).timeout(Duration::from_secs(20)))?;
        response
            .into_json()
            .map_err(|err| ApiError::new(format!("Photo list was invalid: {err}")))
    }

    pub fn delete_photo(&self, photo_id: &str) -> Result<(), ApiError> {
        let url = format!("{}/api/v1/photos/{photo_id}", self.base_url);
        let _ = self.authorized(self.agent.delete(&url).timeout(Duration::from_secs(30)))?;
        Ok(())
    }

    pub fn delete_photos(&self, photo_ids: &[String]) -> Result<(), ApiError> {
        for chunk in photo_ids.chunks(100) {
            let url = format!("{}/api/v1/photos/delete", self.base_url);
            let request =
                self.authorized_json(self.agent.post(&url).timeout(Duration::from_secs(60)))?;
            let _ = map_ureq(request.send_json(json!({ "photoIds": chunk })))?;
        }
        Ok(())
    }

    pub fn copy_photos(&self, photo_ids: &[String], gallery_id: &str) -> Result<u32, ApiError> {
        self.transfer_photos("/api/v1/photos/copy", photo_ids, gallery_id, "copied")
    }

    pub fn move_photos(&self, photo_ids: &[String], gallery_id: &str) -> Result<u32, ApiError> {
        self.transfer_photos("/api/v1/photos/move", photo_ids, gallery_id, "moved")
    }

    fn transfer_photos(
        &self,
        path: &str,
        photo_ids: &[String],
        gallery_id: &str,
        field: &str,
    ) -> Result<u32, ApiError> {
        let mut count = 0;
        for chunk in photo_ids.chunks(100) {
            let url = format!("{}{path}", self.base_url);
            let request =
                self.authorized_json(self.agent.post(&url).timeout(Duration::from_secs(120)))?;
            let response = map_ureq(request.send_json(json!({
                "photoIds": chunk,
                "galleryId": gallery_id,
            })))?;
            let body: serde_json::Value = response.into_json().map_err(|err| {
                ApiError::new(format!("Photo transfer response was invalid: {err}"))
            })?;
            count += body
                .get(field)
                .and_then(|value| value.as_array())
                .map(|items| items.len() as u32)
                .unwrap_or(0);
        }
        Ok(count)
    }

    pub(super) fn resolve_url(&self, url: &str) -> String {
        if url.starts_with('/') {
            format!("{}{url}", self.base_url)
        } else {
            url.to_string()
        }
    }

    pub(super) fn is_same_origin(&self, url: &str) -> bool {
        url == self.base_url || url.starts_with(&format!("{}/", self.base_url))
    }

    pub(super) fn authorized(&self, request: ureq::Request) -> Result<ureq::Response, ApiError> {
        let token = self
            .token
            .as_deref()
            .ok_or_else(|| ApiError::new("Not signed in"))?;
        map_ureq(
            request
                .set("Authorization", &format!("Bearer {token}"))
                .set("Content-Type", "application/json")
                .call(),
        )
    }

    pub(super) fn authorized_json(
        &self,
        request: ureq::Request,
    ) -> Result<ureq::Request, ApiError> {
        let token = self
            .token
            .as_deref()
            .ok_or_else(|| ApiError::new("Not signed in"))?;
        Ok(request
            .set("Authorization", &format!("Bearer {token}"))
            .set("Content-Type", "application/json"))
    }
}

pub(super) fn map_ureq(
    result: Result<ureq::Response, ureq::Error>,
) -> Result<ureq::Response, ApiError> {
    match result {
        Ok(response) => Ok(response),
        Err(ureq::Error::Status(status, response)) => {
            let message = response
                .into_json::<ErrorBody>()
                .ok()
                .and_then(|body| body.error)
                .filter(|text| !text.is_empty())
                .unwrap_or_else(|| format!("Request failed ({status})"));
            Err(ApiError::with_status(status, message))
        }
        Err(ureq::Error::Transport(err)) => Err(ApiError::new(format!(
            "Could not reach the PudduPic API: {err}"
        ))),
    }
}
