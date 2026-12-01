const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const connectedView = document.getElementById("connected-view");
const offlineView = document.getElementById("offline-view");
const offlineTitle = document.getElementById("offline-title");
const offlineHint = document.getElementById("offline-hint");
const vaultName = document.getElementById("vault-name");
const vaultCount = document.getElementById("vault-count");
const folderSelect = document.getElementById("folder-select");
const recentList = document.getElementById("recent-list");
const recentEmpty = document.getElementById("recent-empty");
const retryBtn = document.getElementById("retry-btn");
const refreshBtn = document.getElementById("refresh-btn");

function folderLabel(folder) {
  return folder || "根目录";
}

function setStatus(tone, text) {
  statusDot.className = `dot${tone ? ` ${tone}` : ""}`;
  statusText.textContent = text;
}

function renderRecent(items) {
  recentList.textContent = "";
  const list = Array.isArray(items) ? items.slice(0, 4) : [];
  recentEmpty.hidden = list.length > 0;
  for (const item of list) {
    const li = document.createElement("li");
    li.className = "recent-item";

    const name = document.createElement("span");
    name.className = "recent-name";
    name.textContent = item.name || item.relPath;
    name.title = item.relPath || item.name || "";

    const folder = document.createElement("span");
    folder.className = "recent-folder";
    folder.textContent = folderLabel(item.folder);

    li.appendChild(name);
    li.appendChild(folder);
    recentList.appendChild(li);
  }
}

function renderFolders(folders, selected) {
  folderSelect.textContent = "";
  const list = Array.isArray(folders) && folders.length > 0 ? folders : [""];
  for (const folder of list) {
    const option = document.createElement("option");
    option.value = folder;
    option.textContent = folderLabel(folder);
    if (folder === selected) option.selected = true;
    folderSelect.appendChild(option);
  }
}

async function loadState() {
  setStatus("", "检查连接");
  const state = await chrome.runtime.sendMessage({ type: "GET_STATE" });
  if (!state?.ok || !state.connected) {
    setStatus("", "未连接");
    connectedView.hidden = true;
    offlineView.hidden = false;
    offlineTitle.textContent = "未连接到 Déjà";
    offlineHint.textContent = "先启动 Déjà 桌面应用并打开一个素材库。";
    return;
  }

  if (!state.info?.vaultOpen) {
    setStatus("warning", "未打开素材库");
    connectedView.hidden = true;
    offlineView.hidden = false;
    offlineTitle.textContent = "还没有打开素材库";
    offlineHint.textContent = "在 Déjà 里打开一个文件夹后，点下方重试。";
    return;
  }

  setStatus("success", "已连接");
  offlineView.hidden = true;
  connectedView.hidden = false;
  vaultName.textContent = state.info.vaultName || "素材库";
  vaultCount.textContent = `${state.info.files} 项`;
  renderFolders(state.info.folders, state.targetFolder || "");
  renderRecent(state.recentClips);
}

folderSelect.addEventListener("change", async () => {
  await chrome.runtime.sendMessage({
    type: "SET_FOLDER",
    folder: folderSelect.value,
  });
});

retryBtn.addEventListener("click", () => {
  void loadState();
});

refreshBtn.addEventListener("click", () => {
  void loadState();
});

void loadState();
