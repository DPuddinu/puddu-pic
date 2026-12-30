use std::collections::HashMap;
use std::env;
use std::fs;
use std::path::PathBuf;
use std::sync::OnceLock;

use super::{ApiClient, ApiError};

const DEFAULT_API_URL: &str = "http://localhost:3000";
const REPO_ENV_PATH: &str = r"c:\Users\dario\Documents\Workspace\puddu-pic\.env.local";

static PARSED_ENV_VALUES: OnceLock<HashMap<String, String>> = OnceLock::new();
static CACHED_API_BASE_URL: OnceLock<String> = OnceLock::new();
static CACHED_ADMIN_CREDENTIALS: OnceLock<(String, String)> = OnceLock::new();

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

pub(super) fn trim_slash(url: String) -> String {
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

pub fn login_with_env(client: &mut ApiClient) -> Result<(), ApiError> {
    if client.token().is_some() {
        return Ok(());
    }
    let (username, password) = admin_credentials()?;
    client.login(&username, &password)
}
