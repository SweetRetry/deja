// Local HTTP endpoints for the companion Chrome extension. Lives on the same
// loopback server as MCP so it shares the open vault's engine, caches and undo
// registry without a second process racing on disk.
use crate::{color, http, import, mcp};
use serde::Deserialize;
use serde_json::{json, Value};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

static CONNECTED_AT: AtomicU64 = AtomicU64::new(0);
static RESOURCE_DIR: Mutex<Option<PathBuf>> = Mutex::new(None);

pub fn set_resource_dir(dir: PathBuf) {
  *RESOURCE_DIR.lock().expect("resource dir lock") = Some(dir);
}

fn now_secs() -> u64 {
  SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs())
}

pub fn last_seen() -> u64 {
  CONNECTED_AT.load(Ordering::SeqCst)
}

pub fn install_dir() -> PathBuf {
  crate::data_dir().join("chrome-extension")
}

pub fn source_dir() -> Option<PathBuf> {
  let bundled = RESOURCE_DIR.lock().expect("resource dir lock").as_ref().map(|dir| dir.join("extension"));
  let manifest_parent = Path::new(env!("CARGO_MANIFEST_DIR")).parent().map(|dir| dir.join("extension"));
  let cwd = std::env::current_dir().ok().map(|dir| dir.join("extension"));
  [bundled, manifest_parent, cwd]
    .into_iter()
    .flatten()
    .find(|dir| dir.join("manifest.json").is_file())
}

fn copy_tree(src: &Path, dst: &Path) -> Result<(), String> {
  std::fs::create_dir_all(dst).map_err(|e| format!("cannot create extension folder: {e}"))?;
  let entries = std::fs::read_dir(src).map_err(|e| format!("cannot read extension source: {e}"))?;
  for entry in entries.flatten() {
    let name = entry.file_name();
    let name_str = name.to_string_lossy();
    if name_str.starts_with('.') || name_str.ends_with(".test.mjs") {
      continue;
    }
    let from = entry.path();
    let to = dst.join(&name);
    if from.is_dir() {
      copy_tree(&from, &to)?;
    } else if from.is_file() {
      std::fs::copy(&from, &to).map_err(|e| format!("cannot copy {}: {e}", name_str))?;
    }
  }
  Ok(())
}

/// Writes the bundled Chrome extension into a Finder-accessible folder under
/// Application Support so users never have to open an `.app` bundle.
pub fn sync_extension() -> Result<PathBuf, String> {
  let src = source_dir().ok_or("bundled Chrome extension files were not found")?;
  let dst = install_dir();
  copy_tree(&src, &dst)?;
  Ok(dst)
}

/// Refreshes an already-extracted extension folder when the app updates.
pub fn sync_if_installed() {
  if install_dir().join("manifest.json").is_file() {
    let _ = sync_extension();
  }
}

pub fn status() -> Value {
  let seen = last_seen();
  json!({
    "running": mcp::running(),
    "available": source_dir().is_some(),
    "connected": seen > 0,
    "lastSeen": seen,
    "installDir": install_dir().to_string_lossy(),
  })
}

pub fn reveal_extension(open_in_finder: bool) -> Result<Value, String> {
  let dir = sync_extension()?;
  if open_in_finder {
    std::process::Command::new("open")
      .arg("-R")
      .arg(&dir)
      .status()
      .map_err(|e| format!("cannot open Finder: {e}"))?;
  }
  Ok(json!({
    "installDir": dir.to_string_lossy(),
    "revealed": open_in_finder,
  }))
}

#[derive(Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
struct SaveRequest {
  #[serde(default)]
  folder: String,
  #[serde(default)]
  urls: Vec<String>,
  #[serde(default)]
  data_url: Option<String>,
  #[serde(default)]
  name: Option<String>,
  #[serde(default)]
  source: Option<String>,
  #[serde(default)]
  referer: Option<String>,
  #[serde(default)]
  tags: Vec<String>,
  #[serde(default)]
  note: String,
  #[serde(default)]
  force: bool,
}

#[derive(Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct EntryRequest {
  rel_path: String,
}

fn extension_origin(origin: &str) -> bool {
  let Some(id) = origin.strip_prefix("chrome-extension://") else {
    return false;
  };
  !id.is_empty() && !id.contains('/') && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

pub fn allowed_origin(origin: &str) -> bool {
  extension_origin(origin)
    || origin
      .strip_prefix("http://")
      .or_else(|| origin.strip_prefix("https://"))
      .is_some_and(mcp::loopback)
}

fn send_json(stream: &TcpStream, status: &str, origin: Option<&str>, body: &Value) {
  let mut headers = vec![("Content-Type", "application/json; charset=utf-8")];
  if let Some(origin) = origin {
    headers.push(("Access-Control-Allow-Origin", origin));
    headers.push(("Vary", "Origin"));
  }
  http::respond(stream, status, &headers, body.to_string().as_bytes());
}

pub fn serve_request(stream: &TcpStream, request: &http::Request) {
  let path = request.path.split('?').next().unwrap_or("");
  let origin = request.header("origin");
  let host_ok = request.header("host").is_some_and(mcp::loopback);
  let origin_ok = origin.map_or(true, allowed_origin);
  if !host_ok || !origin_ok {
    return send_json(
      stream,
      "403 Forbidden",
      None,
      &json!({ "ok": false, "error": "only the local Déjà extension may connect" }),
    );
  }
  if origin.is_some_and(extension_origin) {
    CONNECTED_AT.store(now_secs(), Ordering::SeqCst);
  }
  if request.method == "OPTIONS" {
    let mut headers = vec![
      ("Access-Control-Allow-Methods", "GET, POST, OPTIONS"),
      ("Access-Control-Allow-Headers", "Content-Type"),
      ("Access-Control-Max-Age", "600"),
    ];
    if let Some(origin) = origin {
      headers.push(("Access-Control-Allow-Origin", origin));
      headers.push(("Vary", "Origin"));
    }
    return http::respond(stream, "204 No Content", &headers, b"");
  }

  let post_json = || {
    request
      .header("content-type")
      .is_some_and(|ct| ct.to_ascii_lowercase().starts_with("application/json"))
  };

  match (request.method.as_str(), path) {
    ("GET", "/clip/info") => send_json(stream, "200 OK", origin, &info()),
    ("POST", "/clip/save" | "/clip/undo" | "/clip/locate") if !post_json() => {
      send_json(stream, "415 Unsupported Media Type", origin, &json!({ "ok": false, "error": "Content-Type must be application/json" }));
    }
    ("POST", "/clip/save") => match serde_json::from_slice::<SaveRequest>(&request.body) {
      Ok(payload) => match save(payload) {
        Ok(data) => send_json(stream, "200 OK", origin, &data),
        Err(error) => send_json(stream, "400 Bad Request", origin, &json!({ "ok": false, "error": error })),
      },
      Err(error) => send_json(stream, "400 Bad Request", origin, &json!({ "ok": false, "error": format!("invalid request: {error}") })),
    },
    ("POST", "/clip/undo") => match serde_json::from_slice::<EntryRequest>(&request.body) {
      Ok(payload) => match undo(payload) {
        Ok(data) => send_json(stream, "200 OK", origin, &data),
        Err(error) => send_json(stream, "400 Bad Request", origin, &json!({ "ok": false, "error": error })),
      },
      Err(error) => send_json(stream, "400 Bad Request", origin, &json!({ "ok": false, "error": format!("invalid request: {error}") })),
    },
    ("POST", "/clip/locate") => match serde_json::from_slice::<EntryRequest>(&request.body) {
      Ok(payload) => match locate(payload) {
        Ok(data) => send_json(stream, "200 OK", origin, &data),
        Err(error) => send_json(stream, "400 Bad Request", origin, &json!({ "ok": false, "error": error })),
      },
      Err(error) => send_json(stream, "400 Bad Request", origin, &json!({ "ok": false, "error": format!("invalid request: {error}") })),
    },
    ("GET" | "POST", _) => send_json(stream, "404 Not Found", origin, &json!({ "ok": false, "error": format!("unknown clip endpoint: {path}") })),
    _ => http::respond(stream, "405 Method Not Allowed", &[("Allow", "GET, POST, OPTIONS")], b""),
  }
}

fn info() -> Value {
  match crate::with_engine(|engine| {
    let vault_name = engine
      .root
      .file_name()
      .map(|name| name.to_string_lossy().into_owned())
      .unwrap_or_else(|| engine.root.to_string_lossy().into_owned());
    Ok(json!({
      "ok": true,
      "vaultOpen": true,
      "vaultName": vault_name,
      "root": engine.root.to_string_lossy(),
      "files": engine.files.len(),
      "folders": crate::folders_of(&engine.files, &engine.dirs),
    }))
  }) {
    Ok(value) => value,
    Err(_) => json!({
      "ok": true,
      "vaultOpen": false,
      "vaultName": Value::Null,
      "root": Value::Null,
      "files": 0,
      "folders": [],
    }),
  }
}

fn fetch_first_valid(req: &SaveRequest) -> Result<(Vec<u8>, String), String> {
  if let Some(data_url) = req.data_url.as_deref().filter(|s| !s.is_empty()) {
    let bytes = import::decode_data_url_pub(data_url)?;
    if import::sniff(&bytes).is_some() {
      return Ok((bytes, data_url.to_string()));
    }
    return Err("not an image or video".into());
  }
  let mut last_error = String::from("no image url provided");
  for url in &req.urls {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
      last_error = format!("unsupported url: {url}");
      continue;
    }
    match import::download(url, req.referer.as_deref()) {
      Ok(bytes) if import::sniff(&bytes).is_some() => return Ok((bytes, url.clone())),
      Ok(_) => last_error = "not an image or video".into(),
      Err(err) => last_error = err,
    }
  }
  Err(last_error)
}

fn find_exact_duplicate(bytes: &[u8]) -> Result<Option<String>, String> {
  let target_size = bytes.len() as u64;
  let candidates: Vec<(String, std::path::PathBuf)> = crate::with_engine(|engine| {
    Ok(
      engine
        .files
        .iter()
        .filter(|file| file.size_bytes == target_size)
        .map(|file| (file.rel_path.clone(), file.abs.clone()))
        .collect(),
    )
  })?;
  if candidates.is_empty() {
    return Ok(None);
  }
  let target_digest = color::fnv64(bytes);
  for (rel, abs) in candidates {
    if let Ok(existing) = std::fs::read(&abs) {
      if color::fnv64(&existing) == target_digest && existing == bytes {
        return Ok(Some(rel));
      }
    }
  }
  Ok(None)
}

fn split_parent(rel: &str) -> (String, String) {
  match rel.rsplit_once('/') {
    Some((parent, name)) => (parent.to_string(), name.to_string()),
    None => (String::new(), rel.to_string()),
  }
}

fn save(req: SaveRequest) -> Result<Value, String> {
  let root = crate::vault_root()?;
  let _ = import::vault_dir(&root, &req.folder)?;
  let (bytes, resolved_url) = fetch_first_valid(&req)?;
  let ext = import::sniff(&bytes).ok_or("not an image or video")?;

  if !req.force {
    if let Some(existing_rel) = find_exact_duplicate(&bytes)? {
      let (folder, name) = split_parent(&existing_rel);
      return Ok(json!({
        "ok": true,
        "status": "duplicate",
        "existingPath": existing_rel,
        "folder": folder,
        "name": name,
      }));
    }
  }

  let byte_len = bytes.len();
  let item = import::Item {
    url: resolved_url,
    name: req.name,
    source: req.source,
    tags: req.tags,
    note: req.note,
  };
  let landed = import::write_into(&root, &req.folder, [Ok((&item, bytes))])?;
  let rel = landed.paths.first().cloned().ok_or("import wrote no file")?;
  record_imported(&root, &rel);
  let _ = crate::refresh();
  crate::DIRTY.store(true, Ordering::SeqCst);

  let (folder, name) = split_parent(&rel);
  Ok(json!({
    "ok": true,
    "status": "saved",
    "relPath": rel,
    "folder": folder,
    "name": name,
    "bytes": byte_len,
    "ext": ext,
    "warning": landed.warning,
  }))
}

fn record_imported(root: &Path, rel: &str) {
  crate::IMPORTED.lock().expect("imported lock").insert(root.join(rel));
}

fn undo(req: EntryRequest) -> Result<Value, String> {
  crate::dispatch("undo_import", &json!({ "relPaths": [req.rel_path] }))?;
  crate::DIRTY.store(true, Ordering::SeqCst);
  Ok(json!({ "ok": true }))
}

fn locate(req: EntryRequest) -> Result<Value, String> {
  crate::with_engine(|engine| {
    crate::entry_view(engine, &req.rel_path).map(|_| ()).ok_or_else(|| format!("{} is not in the vault", req.rel_path))
  })?;
  Ok(json!({ "ok": true, "shown": crate::tray::locate(&req.rel_path) }))
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn origin_policy_allows_only_chrome_extensions_and_loopback() {
    assert!(allowed_origin("chrome-extension://abcdefghijklmnopabcdefghijklmnop"));
    assert!(allowed_origin("http://127.0.0.1:5178"));
    assert!(allowed_origin("http://localhost:5173"));
    assert!(!allowed_origin("https://evil.example"));
    assert!(!allowed_origin("https://www.pinterest.com"));
    assert!(!allowed_origin("null"));
    assert!(!allowed_origin("chrome-extension://"));
    assert!(!allowed_origin("chrome-extension://abc/def"));
  }

  #[test]
  fn split_parent_handles_root_and_nested_paths() {
    assert_eq!(split_parent("pic.jpg"), ("".into(), "pic.jpg".into()));
    assert_eq!(split_parent("参考/插画/pic.jpg"), ("参考/插画".into(), "pic.jpg".into()));
  }
}
