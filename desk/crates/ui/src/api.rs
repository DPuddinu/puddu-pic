use std::collections::HashMap;
use std::env;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Duration;

use serde::Deserialize;
use serde_json::json;

use crate::gallery_name::DUPLICATE_GALLERY_NAME_ERROR;

const DEFAULT_API_URL: &str = "http://localhost:3000";
const REPO_ENV_PATH: &str = r"c:\Users\dario\Documents\Workspace\puddu-pic\.env.local";

static PARSED_ENV_VALUES: OnceLock<HashMap<String, String>> = OnceLock::new();
static CACHED_API_BASE_URL: OnceLock<String> = OnceLock::new();
static CACHED_ADMIN_CREDENTIALS: OnceLock<(String, String)> = OnceLock::new();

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
struct GalleryListResponse {
    galleries: Vec<GallerySummary>,
}

#[derive(Debug, Deserialize)]
struct GalleryCreateResponse {
    gallery: GallerySummary,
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
struct RegisterResponse {
    photo: RegisteredPhoto,
}

#[derive(Debug, Deserialize)]
struct LoginResponse {
    success: bool,
    token: Option<String>,
    error: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ErrorBody {
    error: Option<String>,
}

#[derive(Clone)]
pub struct ApiClient {
    base_url: String,
    token: Option<String>,
    agent: ureq::Agent,
}

impl ApiClient {
    pub fn new(base_url: impl Into<String>) -> Self {
        Self {
            base_url: trim_slash(base_url.into()),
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

    fn resolve_url(&self, url: &str) -> String {
        if url.starts_with('/') {
            format!("{}{url}", self.base_url)
        } else {
            url.to_string()
        }
    }

    fn is_same_origin(&self, url: &str) -> bool {
        url == self.base_url || url.starts_with(&format!("{}/", self.base_url))
    }

    fn authorized(&self, request: ureq::Request) -> Result<ureq::Response, ApiError> {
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

    fn authorized_json(&self, request: ureq::Request) -> Result<ureq::Request, ApiError> {
        let token = self
            .token
            .as_deref()
            .ok_or_else(|| ApiError::new("Not signed in"))?;
        Ok(request
            .set("Authorization", &format!("Bearer {token}"))
            .set("Content-Type", "application/json"))
    }
}

pub fn api_base_url() -> Result<String, ApiError> {
    if let Some(url) = CACHED_API_BASE_URL.get() {
        return Ok(url.clone());
    }
    let url = if let Ok(value) = env::var("PUDDUPIC_API_URL") {
        let trimmed = value.trim();
        if !trimmed.is_empty() {
            trim_slash(trimmed.to_string())
        } else if let Some(value) = env_from_files("PUDDUPIC_API_URL") {
            trim_slash(value)
        } else {
            DEFAULT_API_URL.to_string()
        }
    } else if let Some(value) = env_from_files("PUDDUPIC_API_URL") {
        trim_slash(value)
    } else {
        DEFAULT_API_URL.to_string()
    };
    let _ = CACHED_API_BASE_URL.set(url.clone());
    Ok(CACHED_API_BASE_URL.get().cloned().unwrap_or(url))
}

pub fn admin_credentials() -> Result<(String, String), ApiError> {
    if let Some(cached) = CACHED_ADMIN_CREDENTIALS.get() {
        return Ok(cached.clone());
    }
    let username = credential("ADMIN_USERNAME")?;
    let password = credential("ADMIN_PASSWORD")?;
    let credentials = (username, password);
    let _ = CACHED_ADMIN_CREDENTIALS.set(credentials.clone());
    Ok(CACHED_ADMIN_CREDENTIALS
        .get()
        .cloned()
        .unwrap_or(credentials))
}

fn credential(key: &str) -> Result<String, ApiError> {
    if let Ok(value) = env::var(key) {
        let trimmed = value.trim().to_string();
        if !trimmed.is_empty() {
            return Ok(trimmed);
        }
    }
    env_from_files(key).ok_or_else(|| {
        ApiError::new(format!(
            "{key} is not set. Add it to the environment or the repo .env.local file."
        ))
    })
}

fn env_from_files(key: &str) -> Option<String> {
    parsed_env_values().get(key).cloned()
}

fn parsed_env_values() -> &'static HashMap<String, String> {
    PARSED_ENV_VALUES.get_or_init(load_env_file_values)
}

fn load_env_file_values() -> HashMap<String, String> {
    let mut values = HashMap::new();
    for path in env_file_candidates() {
        let Ok(text) = fs::read_to_string(&path) else {
            continue;
        };
        for raw in text.lines() {
            let Some((key, value)) = parse_env_assignment(raw) else {
                continue;
            };
            values.entry(key).or_insert(value);
        }
    }
    values
}

fn env_file_candidates() -> Vec<PathBuf> {
    let mut paths = Vec::new();
    paths.push(PathBuf::from(REPO_ENV_PATH));
    if let Ok(cwd) = env::current_dir() {
        let mut dir = cwd;
        for _ in 0..6 {
            paths.push(dir.join(".env.local"));
            if !dir.pop() {
                break;
            }
        }
    }
    paths
}

fn parse_env_assignment(raw: &str) -> Option<(String, String)> {
    let line = raw.trim();
    if line.is_empty() || line.starts_with('#') {
        return None;
    }
    let (found, value) = line.split_once('=')?;
    let mut value = value.trim().to_string();
    if (value.starts_with('"') && value.ends_with('"'))
        || (value.starts_with('\'') && value.ends_with('\''))
    {
        value = value[1..value.len() - 1].to_string();
    }
    if value.is_empty() {
        None
    } else {
        Some((found.trim().to_string(), value))
    }
}

fn trim_slash(url: String) -> String {
    url.trim_end_matches('/').to_string()
}

pub fn encode_query(value: &str) -> String {
    let mut out = String::new();
    for byte in value.as_bytes() {
        match byte {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*byte as char);
            }
            _ => out.push_str(&format!("%{byte:02X}")),
        }
    }
    out
}

fn map_ureq(result: Result<ureq::Response, ureq::Error>) -> Result<ureq::Response, ApiError> {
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

pub fn login_with_env(client: &mut ApiClient) -> Result<(), ApiError> {
    if client.token().is_some() {
        return Ok(());
    }
    let (username, password) = admin_credentials()?;
    client.login(&username, &password)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::{TcpListener, TcpStream};
    use std::sync::{Arc, Mutex};
    use std::thread;
    use std::time::Duration as StdDuration;

    #[derive(Clone)]
    struct Captured {
        method: String,
        path: String,
        body: Vec<u8>,
        authorization: Option<String>,
        content_type: Option<String>,
    }

    struct MockServer {
        url: String,
        captured: Arc<Mutex<Vec<Captured>>>,
    }

    impl MockServer {
        fn start(
            handler: impl Fn(&Captured) -> (u16, String, &'static str) + Send + 'static,
        ) -> Self {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let addr = listener.local_addr().unwrap();
            let captured = Arc::new(Mutex::new(Vec::new()));
            let captured_thread = Arc::clone(&captured);
            thread::spawn(move || {
                listener.set_nonblocking(false).ok();
                for stream in listener.incoming() {
                    let Ok(mut stream) = stream else { continue };
                    stream
                        .set_read_timeout(Some(StdDuration::from_secs(2)))
                        .ok();
                    let Some(request) = read_request(&mut stream) else {
                        continue;
                    };
                    captured_thread.lock().unwrap().push(request.clone());
                    let (status, body, content_type) = handler(&request);
                    let reason = if status == 201 {
                        "Created"
                    } else if status == 409 {
                        "Conflict"
                    } else if status == 401 {
                        "Unauthorized"
                    } else if (200..300).contains(&status) {
                        "OK"
                    } else {
                        "Error"
                    };
                    let response = format!(
                        "HTTP/1.1 {status} {reason}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                        body.len()
                    );
                    let _ = stream.write_all(response.as_bytes());
                }
            });
            thread::sleep(StdDuration::from_millis(20));
            Self {
                url: format!("http://{addr}"),
                captured,
            }
        }
    }

    fn read_request(stream: &mut TcpStream) -> Option<Captured> {
        let mut buf = Vec::new();
        let mut tmp = [0u8; 1024];
        loop {
            let n = stream.read(&mut tmp).ok()?;
            if n == 0 {
                break;
            }
            buf.extend_from_slice(&tmp[..n]);
            if let Some(header_end) = find_header_end(&buf) {
                let headers = String::from_utf8_lossy(&buf[..header_end]).into_owned();
                let content_length = headers
                    .lines()
                    .find_map(|line| {
                        let (name, value) = line.split_once(':')?;
                        if name.eq_ignore_ascii_case("content-length") {
                            value.trim().parse::<usize>().ok()
                        } else {
                            None
                        }
                    })
                    .unwrap_or(0);
                let total = header_end + 4 + content_length;
                while buf.len() < total {
                    let n = stream.read(&mut tmp).ok()?;
                    if n == 0 {
                        break;
                    }
                    buf.extend_from_slice(&tmp[..n]);
                }
                let mut lines = headers.lines();
                let request_line = lines.next()?;
                let mut parts = request_line.split_whitespace();
                let method = parts.next()?.to_string();
                let path = parts.next()?.to_string();
                let mut authorization = None;
                let mut content_type = None;
                for line in headers.lines().skip(1) {
                    if let Some((name, value)) = line.split_once(':') {
                        if name.eq_ignore_ascii_case("authorization") {
                            authorization = Some(value.trim().to_string());
                        }
                        if name.eq_ignore_ascii_case("content-type") {
                            content_type = Some(value.trim().to_string());
                        }
                    }
                }
                let body = buf[header_end + 4..buf.len().min(total)].to_vec();
                return Some(Captured {
                    method,
                    path,
                    body,
                    authorization,
                    content_type,
                });
            }
            if buf.len() > 1024 * 1024 {
                return None;
            }
        }
        None
    }

    fn find_header_end(buf: &[u8]) -> Option<usize> {
        buf.windows(4).position(|window| window == b"\r\n\r\n")
    }

    #[test]
    fn login_success_and_failure() {
        let server = MockServer::start(|req| {
            assert_eq!(req.method, "POST");
            assert_eq!(req.path, "/api/v1/auth/login");
            let body = String::from_utf8_lossy(&req.body);
            if body.contains("\"password\":\"ok\"") {
                (
                    200,
                    r#"{"success":true,"token":"tok-1","expiresAt":"soon"}"#.into(),
                    "application/json",
                )
            } else {
                (
                    401,
                    r#"{"success":false,"error":"Invalid credentials"}"#.into(),
                    "application/json",
                )
            }
        });
        let mut client = ApiClient::new(&server.url);
        client.login("admin", "ok").unwrap();
        assert_eq!(client.token(), Some("tok-1"));
        let err = client.login("admin", "bad").unwrap_err();
        assert_eq!(err.status, Some(401));
    }

    #[test]
    fn lists_creates_presigns_puts_and_registers() {
        let server = MockServer::start(|req| match (req.method.as_str(), req.path.as_str()) {
            ("GET", "/api/v1/galleries") => {
                assert_eq!(req.authorization.as_deref(), Some("Bearer tok-1"));
                (
                    200,
                    r#"{"galleries":[{"id":"g1","name":"Wedding","slug":"wedding"}]}"#.into(),
                    "application/json",
                )
            }
            ("POST", "/api/v1/galleries") => {
                let body = String::from_utf8_lossy(&req.body);
                if !body.contains("\"mode\":\"easy\"") && !body.contains("\"mode\":\"pro\"") {
                    (
                        400,
                        r#"{"error":"Invalid gallery mode"}"#.into(),
                        "application/json",
                    )
                } else if body.contains("Taken") {
                    (
                        409,
                        r#"{"error":"A gallery with this name already exists"}"#.into(),
                        "application/json",
                    )
                } else if body.contains("\"mode\":\"pro\"") {
                    (
                        201,
                        r#"{"gallery":{"id":"g3","name":"Studio","slug":"studio"}}"#.into(),
                        "application/json",
                    )
                } else {
                    (
                        201,
                        r#"{"gallery":{"id":"g2","name":"Fresh","slug":"fresh"}}"#.into(),
                        "application/json",
                    )
                }
            }
            ("POST", "/api/v1/uploads") => (
                200,
                r#"{"uploadUrl":"PLACEHOLDER","key":"1-shot.jpg","contentType":"image/jpeg"}"#
                    .into(),
                "application/json",
            ),
            ("PUT", path) if path.starts_with("/put/") => {
                assert_eq!(req.content_type.as_deref(), Some("image/jpeg"));
                assert_eq!(req.body, b"jpeg-bytes");
                (200, String::new(), "text/plain")
            }
            ("POST", "/api/v1/galleries/g2/photos") => (
                201,
                r#"{"photo":{"id":"p1","galleryId":"g2","gallerySlug":"fresh"}}"#.into(),
                "application/json",
            ),
            _ => (404, r#"{"error":"missing"}"#.into(), "application/json"),
        });

        let put_url = format!("{}/put/object", server.url);
        let server_for_presign = MockServer::start({
            let put_url = put_url.clone();
            move |req| match (req.method.as_str(), req.path.as_str()) {
                ("POST", "/api/v1/uploads") => (
                    200,
                    format!(
                        r#"{{"uploadUrl":"{put_url}","key":"1-shot.jpg","contentType":"image/jpeg"}}"#
                    ),
                    "application/json",
                ),
                _ => (404, r#"{"error":"missing"}"#.into(), "application/json"),
            }
        });

        let mut client = ApiClient::new(&server.url);
        client.set_token(Some("tok-1".into()));
        let galleries = client.list_galleries().unwrap();
        assert_eq!(galleries[0].name, "Wedding");
        let created = client.create_gallery("Fresh", GalleryMode::Easy).unwrap();
        assert_eq!(created.id, "g2");
        let created_pro = client.create_gallery("Studio", GalleryMode::Pro).unwrap();
        assert_eq!(created_pro.id, "g3");
        let conflict = client
            .create_gallery("Taken", GalleryMode::Easy)
            .unwrap_err();
        assert!(conflict.is_conflict());
        let captured = server.captured.lock().unwrap();
        let create_bodies: Vec<String> = captured
            .iter()
            .filter(|req| req.method == "POST" && req.path == "/api/v1/galleries")
            .map(|req| String::from_utf8_lossy(&req.body).into_owned())
            .collect();
        assert!(create_bodies.iter().any(|body| {
            body.contains("\"name\":\"Fresh\"") && body.contains("\"mode\":\"easy\"")
        }));
        assert!(create_bodies.iter().any(|body| {
            body.contains("\"name\":\"Studio\"") && body.contains("\"mode\":\"pro\"")
        }));
        drop(captured);

        let mut upload_client = ApiClient::new(&server_for_presign.url);
        upload_client.set_token(Some("tok-1".into()));
        let presign = upload_client.presign("shot.jpg", "image/jpeg", 10).unwrap();
        assert_eq!(presign.key, "1-shot.jpg");
        client
            .put_bytes(&presign.upload_url, &presign.content_type, b"jpeg-bytes")
            .unwrap();
        client
            .put_reader(
                &presign.upload_url,
                &presign.content_type,
                10,
                &b"jpeg-bytes"[..],
            )
            .unwrap();
        let streamed = std::env::temp_dir().join(format!(
            "puddupic-put-file-{}-{}.jpg",
            std::process::id(),
            server.url.replace([':', '/', '.'], "-")
        ));
        fs::write(&streamed, b"jpeg-bytes").unwrap();
        client
            .put_file(&presign.upload_url, &presign.content_type, &streamed, 10)
            .unwrap();
        let _ = fs::remove_file(&streamed);
        let photo = client
            .register_photo("g2", "1-shot.jpg", "shot.jpg", "raster", None, Some(5))
            .unwrap();
        assert_eq!(photo.id, "p1");
        assert!(!server.captured.lock().unwrap().is_empty());
    }

    #[test]
    fn lists_photos_renames_and_deletes() {
        let server = MockServer::start(|req| match (req.method.as_str(), req.path.as_str()) {
            ("GET", path) if path.starts_with("/api/v1/galleries/g1/photos") => {
                assert_eq!(req.authorization.as_deref(), Some("Bearer tok-1"));
                assert!(path.contains("sort=rating-high"));
                assert!(path.contains("rating=4"));
                assert!(path.contains("color=green"));
                assert!(path.contains("fileName=keep"));
                (
                    200,
                    r#"{"page":[{"id":"p1","url":"/api/gallery/image/p1?size=display","thumbUrl":"/api/gallery/image/p1?size=thumb","avgRating":4.0,"totalRatings":1,"filename":"keep.jpg"}],"hasMore":true,"totalCount":13}"#
                        .into(),
                    "application/json",
                )
            }
            ("PATCH", "/api/v1/galleries/g1") => (
                200,
                r#"{"gallery":{"id":"g1","name":"Renamed","slug":"wedding"}}"#.into(),
                "application/json",
            ),
            ("DELETE", "/api/v1/galleries/g1") => {
                (200, r#"{"success":true}"#.into(), "application/json")
            }
            ("DELETE", "/api/v1/photos/p1") => {
                (200, r#"{"success":true}"#.into(), "application/json")
            }
            _ => (404, r#"{"error":"missing"}"#.into(), "application/json"),
        });
        let mut client = ApiClient::new(&server.url);
        client.set_token(Some("tok-1".into()));
        let page = client
            .list_photos(
                "g1",
                &PhotoListQuery {
                    offset: 0,
                    limit: 12,
                    sort: "rating-high".into(),
                    rating: Some(4),
                    color: Some("green".into()),
                    file_name: Some("keep".into()),
                },
            )
            .unwrap();
        assert_eq!(page.page[0].id, "p1");
        assert_eq!(
            page.page[0].url.as_deref(),
            Some("/api/gallery/image/p1?size=display")
        );
        assert_eq!(
            page.page[0].thumb_url.as_deref(),
            Some("/api/gallery/image/p1?size=thumb")
        );
        assert!(page.has_more);
        assert_eq!(page.total_count, 13);
        let renamed = client.rename_gallery("g1", "Renamed").unwrap();
        assert_eq!(renamed.name, "Renamed");
        client.delete_photo("p1").unwrap();
        client.delete_gallery("g1").unwrap();
    }

    #[test]
    fn authorized_list_and_image_headers() {
        let server = MockServer::start(|req| match (req.method.as_str(), req.path.as_str()) {
            ("GET", path) if path.starts_with("/api/v1/galleries/g1/photos") => {
                if req.authorization.as_deref() != Some("Bearer tok-1") {
                    return (
                        401,
                        r#"{"error":"Unauthorized"}"#.into(),
                        "application/json",
                    );
                }
                (
                    200,
                    r#"{"page":[{"id":"p1","url":"/api/gallery/image/p1?size=display","thumbUrl":"/api/gallery/image/p1?size=thumb","avgRating":0.0,"totalRatings":0,"filename":"keep.jpg"}],"hasMore":false,"totalCount":1}"#
                        .into(),
                    "application/json",
                )
            }
            ("GET", path) if path.starts_with("/api/gallery/image/p1") => {
                if req.authorization.as_deref() != Some("Bearer tok-1") {
                    return (
                        401,
                        r#"{"error":"Unauthorized"}"#.into(),
                        "application/json",
                    );
                }
                (200, "jpeg-bytes".into(), "image/jpeg")
            }
            _ => (404, r#"{"error":"missing"}"#.into(), "application/json"),
        });

        let unsigned = ApiClient::new(&server.url);
        let unsigned_err = unsigned
            .list_photos(
                "g1",
                &PhotoListQuery {
                    offset: 0,
                    limit: 12,
                    sort: "newest".into(),
                    rating: None,
                    color: None,
                    file_name: None,
                },
            )
            .unwrap_err();
        assert_eq!(unsigned_err.message, "Not signed in");

        let mut client = ApiClient::new(&server.url);
        client.set_token(Some("tok-1".into()));
        let page = client
            .list_photos(
                "g1",
                &PhotoListQuery {
                    offset: 0,
                    limit: 12,
                    sort: "newest".into(),
                    rating: None,
                    color: None,
                    file_name: None,
                },
            )
            .unwrap();
        let thumb = page.page[0].thumb_url.as_deref().unwrap();
        assert_eq!(thumb, "/api/gallery/image/p1?size=thumb");
        let bytes = client.fetch_bytes(thumb).unwrap();
        assert_eq!(bytes, b"jpeg-bytes");
        let display = format!("{}/api/gallery/image/p1?size=display", server.url);
        let display_bytes = client.fetch_bytes(&display).unwrap();
        assert_eq!(display_bytes, b"jpeg-bytes");

        let captured = server.captured.lock().unwrap();
        let list_req = captured
            .iter()
            .find(|req| req.path.starts_with("/api/v1/galleries/g1/photos"))
            .unwrap();
        assert_eq!(list_req.authorization.as_deref(), Some("Bearer tok-1"));
        let image_reqs: Vec<_> = captured
            .iter()
            .filter(|req| req.path.starts_with("/api/gallery/image/p1"))
            .collect();
        assert_eq!(image_reqs.len(), 2);
        for req in image_reqs {
            assert_eq!(req.authorization.as_deref(), Some("Bearer tok-1"));
        }
    }
}
