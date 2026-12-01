import assert from "node:assert/strict";
import test from "node:test";
import {
  buildCandidateUrls,
  cleanSourceUrl,
  deriveFilename,
  parseSrcset,
  resolveSourceUrl,
  upgradeImageUrl,
} from "../extension/lib/extract.js";

test("Pinterest 缩略图地址升级到 originals 并保留高清回退链", () => {
  const candidates = upgradeImageUrl("https://i.pinimg.com/236x/ab/cd/ef/abcdef1234.jpg");
  assert.equal(candidates[0], "https://i.pinimg.com/originals/ab/cd/ef/abcdef1234.jpg");
  assert.ok(candidates.includes("https://i.pinimg.com/originals/ab/cd/ef/abcdef1234.png"));
  assert.ok(candidates.includes("https://i.pinimg.com/736x/ab/cd/ef/abcdef1234.jpg"));
  assert.equal(candidates.at(-1), "https://i.pinimg.com/236x/ab/cd/ef/abcdef1234.jpg");
});

test("X 与 Dribbble 图片地址升级到原图参数", () => {
  assert.equal(
    upgradeImageUrl("https://pbs.twimg.com/media/abc?format=jpg&name=small")[0],
    "https://pbs.twimg.com/media/abc?format=jpg&name=orig",
  );
  assert.equal(
    upgradeImageUrl("https://cdn.dribbble.com/userupload/1/file.png?resize=400x300&vertical=center")[0],
    "https://cdn.dribbble.com/userupload/1/file.png",
  );
});

test("parseSrcset 按分辨率从高到低排序并补全相对地址", () => {
  const urls = parseSrcset(
    "/img/s.jpg 320w, /img/l.jpg 1600w, /img/m.jpg 800w",
    "https://example.com/gallery/1",
  );
  assert.deepEqual(urls, [
    "https://example.com/img/l.jpg",
    "https://example.com/img/m.jpg",
    "https://example.com/img/s.jpg",
  ]);
});

test("buildCandidateUrls 将 srcset 最大项与升级原图排在前面并去重", () => {
  const urls = buildCandidateUrls({
    srcUrl: "https://i.pinimg.com/236x/11/22/33/shot.jpg",
    srcsetUrls: ["https://i.pinimg.com/736x/11/22/33/shot.jpg"],
    currentSrc: "https://i.pinimg.com/236x/11/22/33/shot.jpg",
  });
  assert.equal(urls[0], "https://i.pinimg.com/originals/11/22/33/shot.jpg");
  assert.equal(new Set(urls).size, urls.length);
});

test("resolveSourceUrl 在 Pinterest 信息流优先取 Pin 详情链接并清理跟踪参数", () => {
  assert.equal(
    resolveSourceUrl({
      pinUrl: "https://www.pinterest.com/pin/615374730123456/?invite_code=xyz&sfo=1",
      pageUrl: "https://www.pinterest.com/",
      srcUrl: "https://i.pinimg.com/736x/11/22/33/shot.jpg",
    }),
    "https://www.pinterest.com/pin/615374730123456/",
  );
  assert.equal(
    cleanSourceUrl("https://dribbble.com/shots/123?utm_source=feed&ref=home#top"),
    "https://dribbble.com/shots/123?ref=home",
  );
});

test("deriveFilename 从 Pinterest Pin 与标题生成简短安全文件名", () => {
  assert.equal(
    deriveFilename({
      source: "https://www.pinterest.com/pin/987654/",
      alt: "Minimal Poster / Study",
      pageTitle: "Pinterest",
    }),
    "Minimal Poster Study-987654",
  );
  assert.equal(
    deriveFilename({
      source: "https://www.pinterest.com/pin/987654/",
      alt: "",
      pageTitle: "Pinterest",
    }),
    "pin-987654",
  );
});
