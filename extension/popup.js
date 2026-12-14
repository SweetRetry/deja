const statusDot = document.getElementById("status-dot");
const statusText = document.getElementById("status-text");
const connectedView = document.getElementById("connected-view");
const offlineView = document.getElementById("offline-view");
const offlineTitle = document.getElementById("offline-title");
const offlineHint = document.getElementById("offline-hint");
const vaultName = document.getElementById("vault-name");
const vaultCount = document.getElementById("vault-count");
const folderSelect = document.getElementById("folder-select");
const videoBlock = document.getElementById("video-block");
const videoList = document.getElementById("video-list");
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

/** Executed in the page. Videos on screen come first. */
function listPageVideos() {
  const videos = new Map();
  for (const el of document.querySelectorAll("video")) {
    const srcUrl = el.currentSrc || el.src;
    const box = el.getBoundingClientRect();
    if (!srcUrl || box.width < 120 || videos.has(srcUrl)) continue;
    const onScreen = box.bottom > 0 && box.top < window.innerHeight;
    videos.set(srcUrl, { srcUrl, poster: el.poster, seconds: Number.isFinite(el.duration) ? el.duration : 0, onScreen });
  }
  return [...videos.values()].sort((a, b) => b.onScreen - a.onScreen).slice(0, 5);
}

function formatLength(seconds) {
  if (!seconds) return "视频";
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

async function loadVideos() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  let videos = [];
  try {
    const [injection] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: listPageVideos });
    videos = injection?.result ?? [];
  } catch {
    // Chrome's own pages cannot be read.
  }

  videoList.textContent = "";
  videoBlock.hidden = videos.length === 0;
  for (const video of videos) {
    const li = document.createElement("li");
    li.className = "video-item";

    const thumb = document.createElement(video.poster ? "img" : "span");
    thumb.className = "video-thumb";
    if (video.poster) {
      thumb.src = video.poster;
      thumb.alt = "";
    }

    const length = document.createElement("span");
    length.className = "video-length";
    length.textContent = formatLength(video.seconds);

    const save = document.createElement("button");
    save.type = "button";
    save.className = "btn-secondary";
    save.textContent = "保存";
    save.addEventListener("click", async () => {
      save.disabled = true;
      await chrome.runtime.sendMessage({ type: "SAVE_VIDEO", tabId: tab.id, srcUrl: video.srcUrl });
      // The page's own toast reports the result.
      window.close();
    });

    li.append(thumb, length, save);
    videoList.appendChild(li);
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
  await loadVideos();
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
