import { getClipInfo, locateClip, saveClip, undoClip } from "./lib/api.js";
import { buildCandidateUrls, deriveFilename, parseSrcset, resolveSourceUrl } from "./lib/extract.js";
import { findTweetVideo } from "./lib/x.js";

const MENU_ID = "deja-save-media";
const BADGE_ALARM = "deja-clear-badge";
const MAX_RECENT = 6;

function folderLabel(folder) {
  return folder ? folder.split("/").pop() : "根目录";
}

async function getStoredFolder() {
  const { targetFolder = "" } = await chrome.storage.local.get("targetFolder");
  return typeof targetFolder === "string" ? targetFolder : "";
}

async function setStoredFolder(folder) {
  await chrome.storage.local.set({ targetFolder: folder });
  await syncContextMenuTitle(folder);
}

async function recordRecent(entry) {
  const { recentClips = [] } = await chrome.storage.local.get("recentClips");
  const next = [entry, ...recentClips.filter((item) => item.relPath !== entry.relPath)].slice(0, MAX_RECENT);
  await chrome.storage.local.set({ recentClips: next });
}

async function removeRecent(relPath) {
  const { recentClips = [] } = await chrome.storage.local.get("recentClips");
  await chrome.storage.local.set({
    recentClips: recentClips.filter((item) => item.relPath !== relPath),
  });
}

async function ensureContextMenu() {
  const folder = await getStoredFolder();
  const title = folder ? `保存到 Déjà · ${folderLabel(folder)}` : "保存到 Déjà";
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: MENU_ID,
    title,
    contexts: ["image", "video"],
  });
}

async function syncContextMenuTitle(folder) {
  const title = folder ? `保存到 Déjà · ${folderLabel(folder)}` : "保存到 Déjà";
  try {
    await chrome.contextMenus.update(MENU_ID, { title });
  } catch {
    await ensureContextMenu();
  }
}

async function flashBadge(text, color) {
  await chrome.action.setBadgeText({ text });
  await chrome.action.setBadgeBackgroundColor({ color });
  chrome.alarms.create(BADGE_ALARM, { delayInMinutes: 0.05 });
}

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === BADGE_ALARM) {
    await chrome.action.setBadgeText({ text: "" });
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  await ensureContextMenu();
  try {
    await getClipInfo();
  } catch {
    // Desktop app may not be running yet; connection is checked again on use.
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureContextMenu();
  try {
    await getClipInfo();
  } catch {
    // Desktop app may not be running yet.
  }
});

/**
 * Executed on-demand inside the clicked tab/frame only after the user picks
 * "保存到 Déjà". Zero persistent content scripts run while browsing.
 */
async function inspectClickedMediaInPage(srcUrl) {
  const result = {
    currentSrc: srcUrl || "",
    srcsets: [],
    pinUrl: null,
    alt: "",
    pageTitle: document.title || "",
    pageUrl: window.location.href,
    dataUrl: null,
    poster: "",
    tweetIds: [],
  };

  // Closest first: the post around the video, then its neighbours, then the page.
  function findTweetIds(el) {
    if (!/(^|\.)(x|twitter)\.com$/.test(window.location.hostname)) return [];
    const ids = new Set();
    for (let node = el.parentElement; node && ids.size < 5; node = node.parentElement) {
      for (const link of node.querySelectorAll('a[href*="/status/"]')) {
        const id = link.href.match(/\/status\/(\d+)/)?.[1];
        if (id) ids.add(id);
      }
    }
    const pageId = window.location.pathname.match(/\/status\/(\d+)/)?.[1];
    return [...new Set([...[...ids].slice(0, 5), ...(pageId ? [pageId] : [])])];
  }

  function matchMediaElement(targetUrl) {
    const media = [...document.querySelectorAll("img, video")];
    const exact = media.find(
      (el) => el.currentSrc === targetUrl || el.src === targetUrl || el.getAttribute("src") === targetUrl,
    );
    if (exact) return exact;
    try {
      const targetPath = new URL(targetUrl, window.location.href).pathname;
      return media.find((el) => {
        const candidate = el.currentSrc || el.src;
        if (!candidate) return false;
        try {
          return new URL(candidate, window.location.href).pathname === targetPath;
        } catch {
          return false;
        }
      });
    } catch {
      return null;
    }
  }

  function findPinUrl(el) {
    if (!el) return null;
    const directLink = el.closest?.('a[href*="/pin/"]');
    if (directLink?.href) return directLink.href;
    const card = el.closest?.('[data-test-id="pin"], [data-test-id="pinWrapper"], [data-grid-item="true"], article, figure');
    const nested = card?.querySelector?.('a[href*="/pin/"]');
    return nested?.href || null;
  }

  // Larger files are left to the app, which downloads them by URL.
  async function readInline(url, init) {
    const limit = 32 * 1024 * 1024;
    const res = await fetch(url, init);
    if (!res.ok || Number(res.headers.get("content-length")) > limit) {
      await res.body?.cancel();
      return null;
    }
    const blob = await res.blob();
    if (blob.size === 0 || blob.size > limit) return null;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  const el = matchMediaElement(srcUrl);
  if (el) {
    if (el.currentSrc) result.currentSrc = el.currentSrc;
    if (el.tagName === "IMG") {
      if (el.srcset) result.srcsets.push(el.srcset);
      const picture = el.closest("picture");
      if (picture) {
        for (const source of picture.querySelectorAll("source[srcset]")) {
          if (source.srcset) result.srcsets.push(source.srcset);
        }
      }
      result.alt = el.alt || el.getAttribute("aria-label") || "";
    }
    if (el.tagName === "VIDEO") {
      result.poster = el.poster;
      result.tweetIds = findTweetIds(el);
    }
    result.pinUrl = findPinUrl(el);
  }

  // Inline data/blob URLs must be read inside the browser context.
  if (srcUrl && (srcUrl.startsWith("data:") || srcUrl.startsWith("blob:"))) {
    if (srcUrl.startsWith("data:")) {
      result.dataUrl = srcUrl;
    } else {
      try {
        result.dataUrl = await readInline(srcUrl);
      } catch {
        // A streamed video's blob: URL is not a file and cannot be read.
      }
    }
  } else if (srcUrl && /^https?:\/\//i.test(srcUrl)) {
    // Same-origin media may require the browser's session cookies.
    try {
      const parsed = new URL(srcUrl, window.location.href);
      if (parsed.origin === window.location.origin) {
        result.dataUrl = await readInline(parsed.href, { credentials: "include" });
      }
    } catch {
      // Cross-origin or blocked; backend fetches with Referer instead.
    }
  }

  return result;
}

/**
 * Executed in the page's own world. A streamed player only exposes a blob: URL,
 * but React sites such as Pinterest keep the complete MP4 in the component data
 * around it. The poster's file name identifies this video among its neighbours.
 */
function findStreamedVideoFiles(srcUrl) {
  const video = [...document.querySelectorAll("video")].find((el) => el.currentSrc === srcUrl || el.src === srcUrl);
  const assetId = video?.poster.split("/").pop().split(".")[0];
  const fiberKey = video && Object.keys(video).find((key) => key.startsWith("__reactFiber$"));
  if (!fiberKey || !assetId || assetId.length < 16) return [];

  function collect(root) {
    const files = new Map();
    const seen = new Set();
    const queue = [root];
    for (let i = 0; i < queue.length && i < 20000; i += 1) {
      const value = queue[i];
      if (!value || typeof value !== "object" || value instanceof Node || seen.has(value)) continue;
      seen.add(value);
      const { url } = value;
      if (typeof url === "string" && /^https?:[^?#]+\.mp4(?:[?#]|$)/i.test(url) && url.includes(assetId)) {
        files.set(url, Number(value.width) || 0);
      }
      for (const [key, child] of Object.entries(value)) {
        if (!key.startsWith("_")) queue.push(child);
      }
    }
    return [...files].sort((a, b) => b[1] - a[1]).map(([url]) => url);
  }

  for (let fiber = video[fiberKey], depth = 0; fiber && depth < 60; fiber = fiber.return, depth += 1) {
    const files = collect(fiber.memoizedProps);
    if (files.length > 0) return files;
  }
  return [];
}

async function streamedVideoFiles(target, srcUrl) {
  try {
    const [injection] = await chrome.scripting.executeScript({
      target,
      world: "MAIN",
      func: findStreamedVideoFiles,
      args: [srcUrl],
    });
    return injection?.result ?? [];
  } catch {
    return [];
  }
}

async function showPageToast(tabId, payload) {
  if (typeof tabId !== "number" || tabId < 0) return false;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["toast.js"],
    });
    await chrome.tabs.sendMessage(tabId, { type: "DEJA_TOAST", payload });
    return true;
  } catch {
    return false;
  }
}

async function resolveTargetFolder(info) {
  const stored = await getStoredFolder();
  const folders = Array.isArray(info?.folders) ? info.folders : [""];
  if (folders.includes(stored)) {
    return stored;
  }
  await setStoredFolder("");
  return "";
}

async function saveMedia(clickInfo, tab) {
  const tabId = tab?.id;
  const srcUrl = clickInfo.srcUrl;
  if (!srcUrl) return;

  await showPageToast(tabId, { state: "saving", message: "正在保存到 Déjà…" });

  let info;
  try {
    info = await getClipInfo();
  } catch (err) {
    const shown = await showPageToast(tabId, {
      state: "error",
      title: "未连接到 Déjà",
      detail: err.message,
    });
    if (!shown) await flashBadge("!", "#d97706");
    return;
  }

  if (!info.vaultOpen) {
    const shown = await showPageToast(tabId, {
      state: "error",
      title: "Déjà 未打开素材库",
      detail: "请先在 Déjà 中打开一个文件夹。",
    });
    if (!shown) await flashBadge("!", "#d97706");
    return;
  }

  let pageMeta = {
    currentSrc: srcUrl,
    srcsets: [],
    pinUrl: null,
    alt: "",
    pageTitle: tab?.title || "",
    pageUrl: clickInfo.pageUrl || tab?.url || "",
    dataUrl: srcUrl.startsWith("data:") ? srcUrl : null,
    poster: "",
    tweetIds: [],
  };

  const target = { tabId, frameIds: [clickInfo.frameId ?? 0] };
  if (typeof tabId === "number" && tabId >= 0) {
    try {
      const results = await chrome.scripting.executeScript({
        target,
        func: inspectClickedMediaInPage,
        args: [srcUrl],
      });
      if (results?.[0]?.result) {
        pageMeta = { ...pageMeta, ...results[0].result };
      }
    } catch {
      // Restricted pages still fall back to clickInfo.srcUrl and clickInfo.pageUrl.
    }
  }

  const srcsetUrls = pageMeta.srcsets.flatMap((raw) => parseSrcset(raw, pageMeta.pageUrl));
  const urls = buildCandidateUrls({
    srcUrl,
    srcsetUrls,
    currentSrc: pageMeta.currentSrc,
  });
  let tweetVideo = null;
  if (srcUrl.startsWith("blob:") && !pageMeta.dataUrl) {
    tweetVideo = await findTweetVideo(pageMeta.tweetIds, pageMeta.poster);
    urls.push(...(tweetVideo?.urls ?? (await streamedVideoFiles(target, srcUrl))));
  }
  if (!pageMeta.dataUrl && urls.length === 0) {
    const shown = await showPageToast(tabId, {
      state: "error",
      title: "保存失败",
      detail: "网页没有提供可下载的完整文件。",
    });
    if (!shown) await flashBadge("!", "#dc2626");
    return;
  }
  const source = tweetVideo?.source ?? resolveSourceUrl({
    pinUrl: pageMeta.pinUrl,
    linkUrl: clickInfo.linkUrl,
    pageUrl: pageMeta.pageUrl || clickInfo.pageUrl,
    srcUrl,
  });
  const name = deriveFilename({
    source,
    alt: tweetVideo?.title ?? pageMeta.alt,
    pageTitle: pageMeta.pageTitle,
  });
  const folder = await resolveTargetFolder(info);

  const requestPayload = {
    folder,
    urls,
    dataUrl: pageMeta.dataUrl,
    name,
    source,
    referer: pageMeta.pageUrl || clickInfo.pageUrl || null,
    tags: [],
    note: "",
    force: false,
  };

  try {
    const res = await saveClip(requestPayload);
    if (res.status === "duplicate") {
      const shown = await showPageToast(tabId, {
        state: "duplicate",
        title: "素材库里已有这个文件",
        detail: res.existingPath,
        relPath: res.existingPath,
        pendingRequest: { ...requestPayload, force: true },
      });
      if (!shown) await flashBadge("=", "#71717a");
      return;
    }

    await recordRecent({
      relPath: res.relPath,
      name: res.name,
      folder: res.folder,
      source: source || "",
      savedAt: Date.now(),
    });

    const shown = await showPageToast(tabId, {
      state: "saved",
      title: `已保存到 ${folderLabel(res.folder)}`,
      detail: res.name,
      relPath: res.relPath,
    });
    if (!shown) await flashBadge("✓", "#30bf71");
  } catch (err) {
    const shown = await showPageToast(tabId, {
      state: "error",
      title: "保存失败",
      detail: err.message,
    });
    if (!shown) await flashBadge("!", "#dc2626");
  }
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  await saveMedia(info, tab);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      if (message?.type === "GET_STATE") {
        const targetFolder = await getStoredFolder();
        const { recentClips = [] } = await chrome.storage.local.get("recentClips");
        try {
          const info = await getClipInfo();
          const folders = Array.isArray(info.folders) ? info.folders : [""];
          const validFolder = folders.includes(targetFolder) ? targetFolder : "";
          if (validFolder !== targetFolder) {
            await setStoredFolder(validFolder);
          } else {
            await syncContextMenuTitle(validFolder);
          }
          sendResponse({
            ok: true,
            connected: true,
            info,
            targetFolder: validFolder,
            recentClips,
          });
        } catch (err) {
          sendResponse({
            ok: true,
            connected: false,
            error: err.message,
            targetFolder,
            recentClips,
          });
        }
        return;
      }

      if (message?.type === "SAVE_VIDEO") {
        sendResponse({ ok: true });
        const tab = await chrome.tabs.get(message.tabId);
        await saveMedia({ srcUrl: message.srcUrl, pageUrl: tab.url, frameId: 0 }, tab);
        return;
      }

      if (message?.type === "SET_FOLDER") {
        const folder = typeof message.folder === "string" ? message.folder : "";
        await setStoredFolder(folder);
        sendResponse({ ok: true, targetFolder: folder });
        return;
      }

      if (message?.type === "CLIP_LOCATE") {
        await locateClip(message.relPath);
        sendResponse({ ok: true });
        return;
      }

      if (message?.type === "CLIP_UNDO") {
        await undoClip(message.relPath);
        await removeRecent(message.relPath);
        sendResponse({ ok: true });
        return;
      }

      if (message?.type === "CLIP_FORCE_SAVE") {
        const res = await saveClip({ ...message.request, force: true });
        await recordRecent({
          relPath: res.relPath,
          name: res.name,
          folder: res.folder,
          source: message.request?.source || "",
          savedAt: Date.now(),
        });
        sendResponse({ ok: true, data: res });
        return;
      }

      sendResponse({ ok: false, error: "unknown message" });
    } catch (err) {
      sendResponse({ ok: false, error: err?.message || "操作失败" });
    }
  })();
  return true;
});
