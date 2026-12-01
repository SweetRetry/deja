import { getClipInfo, locateClip, saveClip, undoClip } from "./lib/api.js";
import { buildCandidateUrls, deriveFilename, parseSrcset, resolveSourceUrl } from "./lib/extract.js";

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
  };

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

  async function blobToDataUrl(blob) {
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
    result.pinUrl = findPinUrl(el);
  }

  // Inline data/blob URLs must be read inside the browser context.
  if (srcUrl && (srcUrl.startsWith("data:") || srcUrl.startsWith("blob:"))) {
    if (srcUrl.startsWith("data:")) {
      result.dataUrl = srcUrl;
    } else {
      try {
        const res = await fetch(srcUrl);
        if (res.ok) {
          const blob = await res.blob();
          if (blob.size > 0 && blob.size <= 32 * 1024 * 1024) {
            result.dataUrl = await blobToDataUrl(blob);
          }
        }
      } catch {
        // Fallback handled by backend error reporting.
      }
    }
  } else if (srcUrl && /^https?:\/\//i.test(srcUrl)) {
    // Same-origin images may require the browser's session cookies.
    try {
      const parsed = new URL(srcUrl, window.location.href);
      if (parsed.origin === window.location.origin) {
        const res = await fetch(parsed.href, { credentials: "include" });
        if (res.ok) {
          const blob = await res.blob();
          if (blob.size > 0 && blob.size <= 32 * 1024 * 1024) {
            result.dataUrl = await blobToDataUrl(blob);
          }
        }
      }
    } catch {
      // Cross-origin or blocked; backend fetches with Referer instead.
    }
  }

  return result;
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

async function handleContextSave(clickInfo, tab) {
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
  };

  if (typeof tabId === "number" && tabId >= 0) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId, frameId: clickInfo.frameId ?? 0 },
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
  const source = resolveSourceUrl({
    pinUrl: pageMeta.pinUrl,
    linkUrl: clickInfo.linkUrl,
    pageUrl: pageMeta.pageUrl || clickInfo.pageUrl,
    srcUrl,
  });
  const name = deriveFilename({
    source,
    alt: pageMeta.alt,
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
        title: "素材库里已有这张图",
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
  await handleContextSave(info, tab);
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
