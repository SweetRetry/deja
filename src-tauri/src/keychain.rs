// The Gemini API key lives in the login keychain, not in a settings file. The
// account is the data dir, so a test backend with its own DEJA_DATA_DIR never
// reads or replaces the app's key.
use std::process::Command;

const SERVICE: &str = "com.retry.deja.gemini";
const SECURITY: &str = "/usr/bin/security";

fn account() -> String {
  crate::data_dir().to_string_lossy().into_owned()
}

pub fn read() -> Option<String> {
  let out = Command::new(SECURITY).args(["find-generic-password", "-s", SERVICE, "-a", &account(), "-w"]).output().ok()?;
  let key = String::from_utf8(out.stdout).ok()?.trim().to_string();
  (out.status.success() && !key.is_empty()).then_some(key)
}

pub fn write(key: &str) -> Result<(), String> {
  let status = Command::new(SECURITY)
    .args(["add-generic-password", "-U", "-s", SERVICE, "-a", &account(), "-w", key])
    .status()
    .map_err(|e| format!("keychain: {e}"))?;
  status.success().then_some(()).ok_or_else(|| "keychain refused the api key".to_string())
}

pub fn delete() {
  let _ = Command::new(SECURITY).args(["delete-generic-password", "-s", SERVICE, "-a", &account()]).output();
}
