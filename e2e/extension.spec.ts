import { chromium, expect, test } from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scratchVault } from "./helpers";

const vault = scratchVault("extension");
const VIDEO_ID = "0123456789abcdef0123456789abcdef";
const mp4 = (label: string) => Buffer.concat([Buffer.from("\0\0\0\x18ftypisom", "latin1"), Buffer.from(label)]);
const png = (size: number) => readFileSync(`extension/icons/icon-${size}.png`);

let server: Server;
let port: number;

test.beforeEach(async () => {
  const files: Record<string, Buffer> = {
    "/small.png": png(16),
    "/large.png": png(128),
    "/neighbour.mp4": mp4("neighbour"),
    [`/${VIDEO_ID}_720w.mp4`]: mp4("clicked"),
  };
  server = createServer((request, response) => {
    const media = `http://localhost:${port}`;
    const pages: Record<string, string> = {
      "/image": `<img alt="Poster study" src="${media}/small.png" srcset="${media}/small.png 16w, ${media}/large.png 128w" sizes="16px">`,
      "/video": `<title>Streamed clip</title><video poster="/${VIDEO_ID}.0000000.jpg"></video><script>
        const video = document.querySelector("video");
        video.src = URL.createObjectURL(new MediaSource());
        video.__reactFiber$test = { memoizedProps: { pins: [
          { url: "${media}/neighbour.mp4", width: 1920 },
          { url: "${media}/${VIDEO_ID}_720w.mp4", width: 720 },
        ] } };
      </script>`,
    };
    const path = request.url ?? "";
    response.setHeader("Content-Type", pages[path] ? "text/html" : "application/octet-stream");
    response.end(pages[path] ?? files[path]);
  });
  await new Promise<void>((ready) => server.listen(0, ready));
  port = (server.address() as AddressInfo).port;
});

test.afterEach(() => {
  server.closeAllConnections();
  server.close();
});

test("插件保存的是原图和被点的那个视频，不是缩略图或旁边的视频", async ({ request }) => {
  await request.post("http://127.0.0.1:5177/api/open_vault", { data: { path: vault.path, sort: "name" } });

  const dir = mkdtempSync(join(tmpdir(), "deja-chrome-"));
  const extension = join(dir, "extension");
  cpSync("extension", extension, { recursive: true });
  const api = join(extension, "lib/api.js");
  writeFileSync(api, readFileSync(api, "utf8").replace("5178", "5177"));
  // A dispatched menu click does not carry the activeTab grant a real one does.
  const manifest = join(extension, "manifest.json");
  writeFileSync(manifest, JSON.stringify({ ...JSON.parse(readFileSync(manifest, "utf8")), host_permissions: ["<all_urls>"] }));

  const context = await chromium.launchPersistentContext(join(dir, "profile"), {
    channel: "chromium",
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  try {
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
    const page = await context.newPage();
    const save = async (path: string) => {
      await page.goto(`http://127.0.0.1:${port}${path}`);
      const srcUrl = await page.locator("img, video").evaluate((el) => (el as HTMLImageElement | HTMLVideoElement).currentSrc || (el as HTMLVideoElement).src);
      await worker.evaluate(async ([srcUrl, pageUrl]) => {
        const { chrome } = globalThis as any;
        const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
        chrome.contextMenus.onClicked.dispatch({ menuItemId: "deja-save-media", srcUrl, pageUrl, frameId: 0 }, tab);
      }, [srcUrl, page.url()]);
      await expect(page.getByText("已保存到 根目录")).toBeVisible();
    };

    await save("/image");
    expect(readFileSync(join(vault.path, "Poster study.png"))).toEqual(png(128));

    await save("/video");
    expect(readFileSync(join(vault.path, "Streamed clip.mp4"))).toEqual(mp4("clicked"));
  } finally {
    await context.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
