export const DEFAULT_BASE_URL = "http://127.0.0.1:5178";

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${DEFAULT_BASE_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    const err = new Error("未连接到 Déjà，请先启动桌面应用。");
    err.code = "OFFLINE";
    throw err;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok || (data && data.ok === false)) {
    const message = data?.error || `请求失败（${response.status}）`;
    const err = new Error(message);
    err.code = response.status === 400 && message.includes("no vault open") ? "NO_VAULT" : "API_ERROR";
    err.status = response.status;
    throw err;
  }
  return data;
}

export async function getClipInfo() {
  return request("/clip/info", { method: "GET" });
}

export async function saveClip(payload) {
  // Chrome stops an idle service worker after 30 seconds; a video can take longer.
  const keepAlive = setInterval(() => chrome.runtime.getPlatformInfo(), 20_000);
  try {
    return await request("/clip/save", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  } finally {
    clearInterval(keepAlive);
  }
}

export async function undoClip(relPath) {
  return request("/clip/undo", {
    method: "POST",
    body: JSON.stringify({ relPath }),
  });
}

export async function locateClip(relPath) {
  return request("/clip/locate", {
    method: "POST",
    body: JSON.stringify({ relPath }),
  });
}
