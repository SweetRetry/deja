// Embeddings from Gemini's gemini-embedding-2. Pictures and text queries land
// in one space, so a sentence ranks pictures directly.
use base64::Engine as _;
use serde::Serialize;
use serde_json::{json, Value};
use std::collections::VecDeque;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

pub const MODEL: &str = "gemini-embedding-2";
/// Measured on a 52-picture vault: 768 keeps 97% of the 3072-wide top 5 at a
/// quarter of the storage; 512 drops to 90%.
pub const DIM: usize = 768;
pub const KEY_PAGE: &str = "https://aistudio.google.com/apikey";
const ENDPOINT: &str = "https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-2:batchEmbedContents";
/// Google's retrieval prefix for this model. On the 52-picture set it was the
/// only wording whose matches all scored above the 99th percentile of non-matches.
const QUERY_PREFIX: &str = "task: search result | query: ";
const QUERY_CACHE: usize = 64;

pub enum Item {
  Text { id: String, text: String },
  /// A thumbnail PNG in the cache.
  Image { id: String, image: PathBuf },
}

/// Why Gemini gave no vectors. Each one holds further calls for a while, so a
/// bad key or a spent quota is not hit again by every index slice.
#[derive(Serialize, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Failure {
  BadKey,
  Region,
  Quota,
  Unreachable,
  Rejected,
}

impl Failure {
  /// None holds until the key changes.
  fn hold_for(self, retry_after: Option<Duration>) -> Option<Duration> {
    match self {
      Failure::BadKey => None,
      Failure::Quota => Some(retry_after.unwrap_or(Duration::from_secs(60))),
      Failure::Region | Failure::Rejected => Some(Duration::from_secs(60)),
      Failure::Unreachable => Some(Duration::from_secs(15)),
    }
  }
}

struct Hold {
  failure: Failure,
  until: Option<Instant>,
}

static HOLD: Mutex<Option<Hold>> = Mutex::new(None);
/// The keychain is asked once; set_key keeps this copy current.
static KEY: Mutex<Option<Option<String>>> = Mutex::new(None);
static QUERIES: Mutex<VecDeque<(String, Vec<f32>)>> = Mutex::new(VecDeque::new());

/// The failure still holding calls back, if any.
pub fn failure() -> Option<Failure> {
  let mut hold = HOLD.lock().unwrap_or_else(|p| p.into_inner());
  match &*hold {
    Some(Hold { failure, until }) if until.map_or(true, |at| Instant::now() < at) => Some(*failure),
    _ => {
      *hold = None;
      None
    }
  }
}

fn hold(failure: Failure, retry_after: Option<Duration>) {
  let until = failure.hold_for(retry_after).map(|wait| Instant::now() + wait);
  *HOLD.lock().unwrap_or_else(|p| p.into_inner()) = Some(Hold { failure, until });
}

fn release() {
  *HOLD.lock().unwrap_or_else(|p| p.into_inner()) = None;
}

fn key() -> Option<String> {
  KEY.lock().unwrap_or_else(|p| p.into_inner()).get_or_insert_with(crate::keychain::read).clone()
}

/// The last four characters, enough to tell keys apart; the key itself never leaves Rust.
pub fn key_hint() -> Option<String> {
  key().map(|key| key.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect())
}

/// Stores the key, or forgets it when empty, and lifts any hold the old key earned.
pub fn set_key(raw: &str) -> Result<(), String> {
  let key = raw.trim();
  if key.is_empty() {
    crate::keychain::delete();
  } else if !key.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c)) || key.len() > 256 {
    return Err("api key is malformed".into());
  } else {
    crate::keychain::write(key)?;
  }
  *KEY.lock().unwrap_or_else(|p| p.into_inner()) = Some((!key.is_empty()).then(|| key.to_string()));
  release();
  Ok(())
}

/// The client, when semantic search is on and a key is stored.
pub struct Gemini {
  key: String,
}

pub fn gemini() -> Option<Gemini> {
  if !crate::settings::get().semantic {
    return None;
  }
  key().map(|key| Gemini { key })
}

impl Gemini {
  /// Vectors for the items that could be read, in their order.
  pub fn embed(&self, items: &[Item]) -> Result<Vec<(String, Vec<f32>)>, Failure> {
    if let Some(failure) = failure() {
      return Err(failure);
    }
    let (ids, body) = request_body(items);
    if ids.is_empty() {
      return Ok(Vec::new());
    }
    match post(&self.key, &body) {
      Ok(vectors) if vectors.len() == ids.len() => Ok(ids.into_iter().zip(vectors).collect()),
      Ok(_) => Err(Failure::Rejected),
      Err((failure, retry_after)) => {
        hold(failure, retry_after);
        Err(failure)
      }
    }
  }

  /// A search query's vector. Every index slice replays the search, so the
  /// same query is asked of Gemini once.
  pub fn query(&self, query: &str) -> Result<Vec<f32>, Failure> {
    if let Some((_, vector)) = QUERIES.lock().unwrap_or_else(|p| p.into_inner()).iter().find(|(text, _)| text == query) {
      return Ok(vector.clone());
    }
    let item = Item::Text { id: String::new(), text: format!("{QUERY_PREFIX}{query}") };
    let vector = self.embed(&[item])?.pop().map(|(_, vector)| vector).ok_or(Failure::Rejected)?;
    let mut cache = QUERIES.lock().unwrap_or_else(|p| p.into_inner());
    if cache.len() == QUERY_CACHE {
      cache.pop_front();
    }
    cache.push_back((query.to_string(), vector.clone()));
    Ok(vector)
  }

  /// One real call, past any hold, so the settings pane can say whether the key works.
  pub fn verify(&self) -> Result<(), Failure> {
    release();
    self.embed(&[Item::Text { id: String::new(), text: "ping".into() }]).map(|_| ())
  }
}

/// The batchEmbedContents body, and the ids of the items it carries. A
/// thumbnail that cannot be read is left out rather than failing the batch.
fn request_body(items: &[Item]) -> (Vec<String>, Value) {
  let mut ids = Vec::new();
  let mut requests = Vec::new();
  for item in items {
    let (id, part) = match item {
      Item::Text { id, text } => (id, json!({ "text": text })),
      Item::Image { id, image } => match std::fs::read(image) {
        Ok(bytes) => (
          id,
          json!({ "inlineData": { "mimeType": "image/png", "data": base64::engine::general_purpose::STANDARD.encode(bytes) } }),
        ),
        Err(_) => continue,
      },
    };
    ids.push(id.clone());
    requests.push(json!({
      "model": format!("models/{MODEL}"),
      "content": { "parts": [part] },
      "outputDimensionality": DIM,
    }));
  }
  (ids, json!({ "requests": requests }))
}

fn client() -> &'static reqwest::blocking::Client {
  static CLIENT: OnceLock<reqwest::blocking::Client> = OnceLock::new();
  CLIENT.get_or_init(|| {
    reqwest::blocking::Client::builder()
      .timeout(Duration::from_secs(60))
      .build()
      .expect("an http client with default settings builds")
  })
}

fn post(key: &str, body: &Value) -> Result<Vec<Vec<f32>>, (Failure, Option<Duration>)> {
  let response = client()
    .post(ENDPOINT)
    .header("x-goog-api-key", key)
    .header("content-type", "application/json")
    .body(body.to_string())
    .send()
    .map_err(|_| (Failure::Unreachable, None))?;
  let status = response.status().as_u16();
  let text = response.text().map_err(|_| (Failure::Unreachable, None))?;
  if status == 200 {
    parse_vectors(&text).ok_or((Failure::Rejected, None))
  } else {
    Err(classify(status, &text))
  }
}

fn parse_vectors(body: &str) -> Option<Vec<Vec<f32>>> {
  let value: Value = serde_json::from_str(body).ok()?;
  value["embeddings"]
    .as_array()?
    .iter()
    .map(|row| row["values"].as_array()?.iter().map(|x| x.as_f64().map(|x| x as f32)).collect())
    .collect()
}

/// Reads Google's error body (google.rpc.Status) into what the app can act on.
fn classify(status: u16, body: &str) -> (Failure, Option<Duration>) {
  let value: Value = serde_json::from_str(body).unwrap_or_default();
  let error = &value["error"];
  let message = error["message"].as_str().unwrap_or_default();
  let details = error["details"].as_array().cloned().unwrap_or_default();
  let reason = details.iter().find_map(|d| d["reason"].as_str()).unwrap_or_default();
  let retry_after = details
    .iter()
    .find_map(|d| d["retryDelay"].as_str())
    .and_then(|delay| delay.trim_end_matches('s').parse::<f64>().ok())
    .map(Duration::from_secs_f64);
  let failure = match status {
    429 => Failure::Quota,
    _ if message.contains("location is not supported") => Failure::Region,
    _ if reason == "API_KEY_INVALID" || message.contains("API key not valid") => Failure::BadKey,
    401 | 403 => Failure::BadKey,
    500..=599 => Failure::Unreachable,
    _ => Failure::Rejected,
  };
  (failure, retry_after)
}

pub fn cosine(a: &[f32], b: &[f32]) -> f32 {
  if a.len() != b.len() || a.is_empty() {
    return 0.0;
  }
  let (mut dot, mut na, mut nb) = (0.0, 0.0, 0.0);
  for i in 0..a.len() {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if na == 0.0 || nb == 0.0 {
    return 0.0;
  }
  dot / (na.sqrt() * nb.sqrt())
}

#[cfg(test)]
mod tests {
  use super::*;

  #[test]
  fn the_body_asks_for_768_dims_per_item_and_skips_unreadable_thumbnails() {
    let thumb = std::env::temp_dir().join(format!("deja-model-{}.png", std::process::id()));
    std::fs::write(&thumb, b"png").expect("thumb");
    let items = [
      Item::Text { id: "q".into(), text: "海边".into() },
      Item::Image { id: "a.png".into(), image: thumb.clone() },
      Item::Image { id: "gone.png".into(), image: "/no/such/thumb.png".into() },
    ];
    let (ids, body) = request_body(&items);
    assert_eq!(ids, vec!["q".to_string(), "a.png".to_string()]);
    assert_eq!(
      body,
      json!({ "requests": [
        { "model": "models/gemini-embedding-2", "content": { "parts": [{ "text": "海边" }] }, "outputDimensionality": 768 },
        { "model": "models/gemini-embedding-2", "content": { "parts": [{ "inlineData": { "mimeType": "image/png", "data": "cG5n" } }] }, "outputDimensionality": 768 },
      ]})
    );
    let _ = std::fs::remove_file(thumb);
  }

  #[test]
  fn vectors_come_back_in_request_order() {
    let body = r#"{"embeddings":[{"values":[0.5,-0.25]},{"values":[1.0,0.0]}]}"#;
    assert_eq!(parse_vectors(body), Some(vec![vec![0.5, -0.25], vec![1.0, 0.0]]));
    assert_eq!(parse_vectors(r#"{"embeddings":[{"nope":1}]}"#), None);
  }

  #[test]
  fn google_errors_become_what_the_app_can_act_on() {
    let bad_key = r#"{"error":{"code":400,"message":"API key not valid. Please pass a valid API key.","status":"INVALID_ARGUMENT","details":[{"@type":"type.googleapis.com/google.rpc.ErrorInfo","reason":"API_KEY_INVALID"}]}}"#;
    assert_eq!(classify(400, bad_key), (Failure::BadKey, None));
    let quota = r#"{"error":{"code":429,"status":"RESOURCE_EXHAUSTED","details":[{"@type":"type.googleapis.com/google.rpc.RetryInfo","retryDelay":"37s"}]}}"#;
    assert_eq!(classify(429, quota), (Failure::Quota, Some(Duration::from_secs(37))));
    let region = r#"{"error":{"code":400,"message":"User location is not supported for the API use.","status":"FAILED_PRECONDITION"}}"#;
    assert_eq!(classify(400, region), (Failure::Region, None));
    assert_eq!(classify(403, r#"{"error":{"status":"PERMISSION_DENIED"}}"#), (Failure::BadKey, None));
    assert_eq!(classify(503, "upstream reset"), (Failure::Unreachable, None));
    assert_eq!(classify(400, r#"{"error":{"message":"Invalid image"}}"#), (Failure::Rejected, None));
  }

  #[test]
  fn a_bad_key_holds_until_replaced_and_a_quota_for_its_retry_delay() {
    assert_eq!(Failure::BadKey.hold_for(Some(Duration::from_secs(5))), None);
    assert_eq!(Failure::Quota.hold_for(Some(Duration::from_secs(37))), Some(Duration::from_secs(37)));
    assert_eq!(Failure::Quota.hold_for(None), Some(Duration::from_secs(60)));
  }

  #[test]
  fn cosine_is_one_for_same_direction() {
    assert!((cosine(&[1.0, 0.0], &[0.5, 0.0]) - 1.0).abs() < 1e-6);
    assert!(cosine(&[1.0, 0.0], &[0.0, 1.0]).abs() < 1e-6);
    assert_eq!(cosine(&[], &[]), 0.0);
  }
}
