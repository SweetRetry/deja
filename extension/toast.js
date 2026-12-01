(() => {
  if (window.__dejaToastMounted) return;
  window.__dejaToastMounted = true;

  const HOST_ID = "deja-clipper-toast-host";
  let host = null;
  let shadow = null;
  let dismissTimer = null;
  let hovering = false;
  let current = null;

  const STYLES = `
    :host {
      all: initial;
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 2147483647;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif;
      color-scheme: dark;
    }
    * {
      box-sizing: border-box;
    }
    .toast {
      width: 312px;
      background: oklch(0.261 0.004 286.1);
      color: oklch(0.971 0.003 286.4);
      border: 1px solid oklch(0.341 0.003 286.2);
      border-radius: 8px;
      padding: 12px 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      opacity: 0;
      transform: translateY(6px);
      transition: opacity 150ms cubic-bezier(0.2, 0, 0, 1), transform 200ms cubic-bezier(0.2, 0, 0, 1);
    }
    .toast.visible {
      opacity: 1;
      transform: translateY(0);
    }
    @media (prefers-reduced-motion: reduce) {
      .toast {
        transition: none;
        transform: none;
      }
    }
    .row {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 9999px;
      flex-shrink: 0;
      background: oklch(0.540 0.008 286.1);
    }
    .dot.success { background: oklch(0.712 0.164 154.1); }
    .dot.warning { background: oklch(0.758 0.140 76.7); }
    .dot.error { background: oklch(0.687 0.155 26.1); }
    .copy {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .title {
      font-size: 13px;
      font-weight: 500;
      line-height: 1.35;
      color: oklch(0.971 0.003 286.4);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .detail {
      font-size: 12px;
      line-height: 1.4;
      color: oklch(0.681 0.007 286.2);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }
    button {
      appearance: none;
      border: none;
      border-radius: 6px;
      height: 26px;
      padding: 0 8px;
      font: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      color: oklch(0.971 0.003 286.4);
      background: oklch(0.294 0.004 286.2);
      transition: background-color 150ms cubic-bezier(0.2, 0, 0, 1), color 150ms cubic-bezier(0.2, 0, 0, 1);
    }
    button:hover {
      background: oklch(0.334 0.003 286.2);
    }
    button:focus-visible {
      outline: 2px solid oklch(0.712 0.164 154.1);
      outline-offset: 2px;
    }
    button.ghost {
      background: transparent;
      color: oklch(0.681 0.007 286.2);
    }
    button.ghost:hover {
      background: oklch(0.334 0.003 286.2);
      color: oklch(0.971 0.003 286.4);
    }
    button:disabled {
      background: oklch(0.261 0.004 286.1);
      color: oklch(0.540 0.008 286.1);
      cursor: default;
    }
  `;

  function folderDisplay(folder) {
    return folder || "根目录";
  }

  function ensureHost() {
    if (host && document.contains(host)) return;
    host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement("div");
      host.id = HOST_ID;
      document.documentElement.appendChild(host);
    }
    shadow = host.shadowRoot || host.attachShadow({ mode: "open" });
  }

  function clearDismiss() {
    if (dismissTimer !== null) {
      window.clearTimeout(dismissTimer);
      dismissTimer = null;
    }
  }

  function scheduleDismiss(ms) {
    clearDismiss();
    if (hovering || !ms) return;
    dismissTimer = window.setTimeout(() => {
      const box = shadow?.querySelector(".toast");
      if (box) box.classList.remove("visible");
      window.setTimeout(() => {
        if (host && !hovering) {
          host.remove();
          host = null;
          shadow = null;
        }
      }, 200);
    }, ms);
  }

  function locateButton(relPath) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "定位";
    button.title = "在 Déjà 中显示";
    button.addEventListener("click", async () => {
      button.disabled = true;
      const res = await chrome.runtime.sendMessage({ type: "CLIP_LOCATE", relPath });
      if (!res?.ok) render({ state: "error", title: "无法打开 Déjà", detail: res?.error || "" });
      else button.disabled = false;
    });
    return button;
  }

  function render(payload) {
    current = payload;
    ensureHost();
    clearDismiss();

    shadow.textContent = "";
    const style = document.createElement("style");
    style.textContent = STYLES;
    shadow.appendChild(style);

    const toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");

    toast.addEventListener("mouseenter", () => {
      hovering = true;
      clearDismiss();
    });
    toast.addEventListener("mouseleave", () => {
      hovering = false;
      if (current?.state !== "saving") {
        scheduleDismiss(2600);
      }
    });

    const row = document.createElement("div");
    row.className = "row";

    const head = document.createElement("div");
    head.className = "head";

    const dot = document.createElement("span");
    dot.className = "dot";
    if (payload.state === "saved" || payload.state === "updated") dot.classList.add("success");
    else if (payload.state === "duplicate") dot.classList.add("warning");
    else if (payload.state === "error") dot.classList.add("error");
    head.appendChild(dot);

    const copy = document.createElement("div");
    copy.className = "copy";
    const title = document.createElement("div");
    title.className = "title";
    title.textContent = payload.title || payload.message || "";
    copy.appendChild(title);

    if (payload.detail) {
      const detail = document.createElement("div");
      detail.className = "detail";
      detail.textContent = payload.detail;
      detail.title = payload.detail;
      copy.appendChild(detail);
    }

    head.appendChild(copy);
    row.appendChild(head);

    const actions = document.createElement("div");
    actions.className = "actions";

    if (payload.relPath && (payload.state === "saved" || payload.state === "duplicate")) {
      actions.appendChild(locateButton(payload.relPath));
    }
    if (payload.state === "saved") {
      const undoBtn = document.createElement("button");
      undoBtn.type = "button";
      undoBtn.className = "ghost";
      undoBtn.textContent = "撤销";
      undoBtn.addEventListener("click", async () => {
        undoBtn.disabled = true;
        const res = await chrome.runtime.sendMessage({
          type: "CLIP_UNDO",
          relPath: payload.relPath,
        });
        if (res?.ok) {
          render({ state: "undone", title: "已撤销保存", detail: payload.detail });
        } else {
          render({ state: "error", title: "撤销失败", detail: res?.error || "" });
        }
      });
      actions.appendChild(undoBtn);
    } else if (payload.state === "duplicate" && payload.pendingRequest) {
      const forceBtn = document.createElement("button");
      forceBtn.type = "button";
      forceBtn.className = "ghost";
      forceBtn.textContent = "仍然保存";
      forceBtn.addEventListener("click", async () => {
        forceBtn.disabled = true;
        const res = await chrome.runtime.sendMessage({
          type: "CLIP_FORCE_SAVE",
          request: payload.pendingRequest,
        });
        if (res?.ok) {
          render({
            state: "saved",
            title: `已保存到 ${folderDisplay(res.data.folder)}`,
            detail: res.data.name,
            relPath: res.data.relPath,
          });
        } else {
          render({ state: "error", title: "保存失败", detail: res?.error || "" });
        }
      });
      actions.appendChild(forceBtn);
    }

    if (actions.childElementCount > 0) {
      row.appendChild(actions);
    }
    toast.appendChild(row);

    shadow.appendChild(toast);
    window.requestAnimationFrame(() => toast.classList.add("visible"));

    if (payload.state === "saved") {
      scheduleDismiss(4500);
    } else if (payload.state === "duplicate") {
      scheduleDismiss(5500);
    } else if (payload.state === "error") {
      scheduleDismiss(5000);
    } else if (payload.state === "undone") {
      scheduleDismiss(2600);
    }
  }

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === "DEJA_TOAST" && message.payload) {
      render(message.payload);
    }
  });
})();
