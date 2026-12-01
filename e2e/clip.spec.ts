import { expect, test, type APIRequestContext } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { scratchVault } from "./helpers";

const CLIP = "http://127.0.0.1:5177/clip";
const EXT_ORIGIN = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
const vault = scratchVault("clip");

// Minimal valid 1x1 PNG bytes, distinct from fixture assets.
const PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const PNG_DATA_URL = `data:image/png;base64,${PNG_BYTES.toString("base64")}`;

async function openVault(request: APIRequestContext) {
  await request.post("http://127.0.0.1:5177/api/open_vault", {
    data: { path: vault.path, sort: "name" },
  });
}

test("拒绝网页跨域来源和非 JSON 写入，放行 Chrome 扩展来源", async ({ request }) => {
  const foreign = await request.get(`${CLIP}/info`, {
    headers: { Origin: "https://evil.example" },
  });
  expect(foreign.status()).toBe(403);

  const nullOrigin = await request.post(`${CLIP}/save`, {
    headers: { Origin: "null", "Content-Type": "application/json" },
    data: { folder: "", dataUrl: PNG_DATA_URL },
  });
  expect(nullOrigin.status()).toBe(403);

  const nonJson = await request.post(`${CLIP}/save`, {
    headers: { Origin: EXT_ORIGIN, "Content-Type": "text/plain" },
    data: "folder=",
  });
  expect(nonJson.status()).toBe(415);

  const preflight = await request.fetch(`${CLIP}/save`, {
    method: "OPTIONS",
    headers: { Origin: EXT_ORIGIN },
  });
  expect(preflight.status()).toBe(204);
  expect(preflight.headers()["access-control-allow-origin"]).toBe(EXT_ORIGIN);
});

test("完整链路：读取库信息、保存原图与来源、判重、定位、撤销", async ({ request }) => {
  await openVault(request);

  const infoRes = await request.get(`${CLIP}/info`, {
    headers: { Origin: EXT_ORIGIN },
  });
  expect(infoRes.status()).toBe(200);
  expect(infoRes.headers()["access-control-allow-origin"]).toBe(EXT_ORIGIN);
  const info = (await infoRes.json()) as {
    ok: boolean;
    vaultOpen: boolean;
    files: number;
    folders: string[];
  };
  expect(info.ok).toBe(true);
  expect(info.vaultOpen).toBe(true);
  expect(info.files).toBe(12);
  expect(info.folders).toContain("UI参考/登录页");

  const savedRes = await request.post(`${CLIP}/save`, {
    headers: { Origin: EXT_ORIGIN, "Content-Type": "application/json" },
    data: {
      folder: "UI参考",
      dataUrl: PNG_DATA_URL,
      name: "pin-61537473",
      source: "https://www.pinterest.com/pin/61537473/",
      tags: ["插画", "奇幻"],
      note: "构图参考",
    },
  });
  expect(savedRes.status()).toBe(200);
  const saved = (await savedRes.json()) as {
    ok: boolean;
    status: string;
    relPath: string;
    folder: string;
    name: string;
  };
  expect(saved).toMatchObject({
    ok: true,
    status: "saved",
    relPath: "UI参考/pin-61537473.png",
    folder: "UI参考",
    name: "pin-61537473.png",
  });
  expect(existsSync(join(vault.path, saved.relPath))).toBe(true);
  const sidecar = readFileSync(join(vault.path, ".deja/meta", `${saved.relPath}.md`), "utf8");
  expect(sidecar).toContain("source: https://www.pinterest.com/pin/61537473/");
  expect(sidecar).toContain("tags: [插画, 奇幻]");
  expect(sidecar).toContain("构图参考");

  // Saving the exact same bytes again triggers duplicate detection instead of writing a copy.
  const dupeRes = await request.post(`${CLIP}/save`, {
    headers: { Origin: EXT_ORIGIN, "Content-Type": "application/json" },
    data: {
      folder: "UI参考",
      dataUrl: PNG_DATA_URL,
      name: "pin-61537473",
      source: "https://www.pinterest.com/pin/61537473/",
    },
  });
  expect(dupeRes.status()).toBe(200);
  const dupe = (await dupeRes.json()) as { status: string; existingPath: string };
  expect(dupe).toMatchObject({
    status: "duplicate",
    existingPath: "UI参考/pin-61537473.png",
  });

  // Locate answers for a file the vault lists; the e2e server has no window to show.
  const locate = (relPath: string) =>
    request.post(`${CLIP}/locate`, { headers: { Origin: EXT_ORIGIN, "Content-Type": "application/json" }, data: { relPath } });
  expect(await (await locate(saved.relPath)).json()).toEqual({ ok: true, shown: false });
  expect((await locate("nope.png")).status()).toBe(400);

  // Undo deletes the imported clip and its sidecar, but refuses untouched user files.
  const undoRes = await request.post(`${CLIP}/undo`, {
    headers: { Origin: EXT_ORIGIN, "Content-Type": "application/json" },
    data: { relPath: saved.relPath },
  });
  expect(undoRes.status()).toBe(200);
  expect(existsSync(join(vault.path, saved.relPath))).toBe(false);
  expect(existsSync(join(vault.path, ".deja/meta", `${saved.relPath}.md`))).toBe(false);

  const refuseUndo = await request.post(`${CLIP}/undo`, {
    headers: { Origin: EXT_ORIGIN, "Content-Type": "application/json" },
    data: { relPath: "UI参考/登录页/深色登录-dribbble.jpg" },
  });
  expect(refuseUndo.status()).toBe(400);
});

