// An undo that fails part way, through `dispatch` the way the frontend calls it.
// Its own test binary, so it owns the global engine.
use base64::Engine as _;
use deja_lib::dispatch;
use serde_json::{json, Value};
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

fn copy_tree(from: &Path, to: &Path) {
  std::fs::create_dir_all(to).expect("create dir");
  for entry in std::fs::read_dir(from).expect("read fixture dir").flatten() {
    let target = to.join(entry.file_name());
    if entry.file_type().expect("file type").is_dir() {
      copy_tree(&entry.path(), &target);
    } else {
      std::fs::copy(entry.path(), &target).expect("copy fixture");
    }
  }
}

fn rels(view: &Value) -> Vec<String> {
  view["entries"].as_array().expect("entries").iter().map(|e| e["relPath"].as_str().unwrap().to_string()).collect()
}

fn import(folder: &str, name: &str) -> String {
  let png = base64::engine::general_purpose::STANDARD.encode(b"\x89PNG\r\n\x1a\nrest");
  let reply = dispatch(
    "import",
    &json!({ "folder": folder, "items": [{ "url": format!("data:image/png;base64,{png}"), "name": name, "source": "https://example.com/a" }] }),
  )
  .expect("import");
  reply["imported"][0].as_str().expect("one path").to_string()
}

fn set_writable(dir: &Path, writable: bool) {
  std::fs::set_permissions(dir, std::fs::Permissions::from_mode(if writable { 0o755 } else { 0o555 })).unwrap();
}

#[test]
fn an_undo_that_fails_part_way_keeps_what_it_removed() {
  let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
  let vault: PathBuf = std::env::temp_dir().join(format!("deja-undo-partial-{}-{stamp}", std::process::id()));
  copy_tree(&Path::new(env!("CARGO_MANIFEST_DIR")).join("../public/vault"), &vault);
  let vault = std::fs::canonicalize(&vault).unwrap();
  let data = vault.with_extension("data");
  std::fs::create_dir_all(&data).unwrap();
  std::fs::write(data.join("settings.json"), r#"{"semantic":false}"#).unwrap();
  std::env::set_var("DEJA_DATA_DIR", &data);
  dispatch("open_vault", &json!({ "path": vault })).expect("open");

  let free = import("海报", "可撤回.png");
  let locked = import("UI参考", "锁住.png");
  // A folder the user locked after the import: its file cannot be removed.
  set_writable(&vault.join("UI参考"), false);

  let reply = dispatch("undo_import", &json!({ "relPaths": [free, locked] })).expect("a partial undo still answers");
  set_writable(&vault.join("UI参考"), true);
  assert_eq!(reply["removed"], json!([free]), "the file around the failure is still removed");
  assert!(reply["error"].as_str().unwrap_or("").starts_with("undo failed"), "{}", reply["error"]);
  let listed = rels(&reply["view"]);
  assert!(!listed.contains(&free), "the view is rescanned");
  assert!(listed.contains(&locked), "and still lists the file that stayed");
  assert!(!vault.join(".deja/meta").join(format!("{free}.md")).exists(), "the removed file's sidecar went with it");

  let again = dispatch("undo_import", &json!({ "relPaths": [free] }));
  assert!(again.unwrap_err().ends_with("was not imported here"), "a removed file cannot be undone twice");
  let retried = dispatch("undo_import", &json!({ "relPaths": [locked] })).expect("retry once unlocked");
  assert_eq!((retried["removed"].clone(), retried["error"].clone()), (json!([locked]), Value::Null));

  // Gone from disk already, as when Finder deleted it: the undo still converges.
  let vanished = import("海报", "已删除.png");
  std::fs::remove_file(vault.join(&vanished)).unwrap();
  let converged = dispatch("undo_import", &json!({ "relPaths": [vanished] })).expect("undo of a vanished file");
  assert_eq!(converged["removed"], json!([vanished]));
  assert!(!vault.join(".deja/meta").join(format!("{vanished}.md")).exists(), "its sidecar is cleared too");

  let _ = std::fs::remove_dir_all(&vault);
  let _ = std::fs::remove_dir_all(&data);
}
