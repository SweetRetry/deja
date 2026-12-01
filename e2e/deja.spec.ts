import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { FIXTURE_VAULT, openFolder } from "./helpers";

const META_DIR = join(FIXTURE_VAULT, ".deja/meta");

async function openVault(page: Page) {
  await openFolder(page);
  await expect(page.locator('[data-slot="sidebar"]')).toHaveAttribute("data-state", "expanded");
  await expect(page.getByTestId("thumb").first()).toBeVisible();
}

/** Ranking must be deterministic here, so the keyword list is the one asserted.
 *  While there is a query the filter panel offers the ranking instead of the sort. */
async function selectImage(page: Page, relPath: string) {
  await page.goto("/");
  await expect(page.getByTestId("thumb").first()).toBeVisible();
  await page.locator(`[data-rel-path="${relPath}"]`).click();
  await expect(page.getByRole("complementary", { name: "检视面板" })).toHaveAttribute("data-entry", relPath);
}

function metaFile(relPath: string) {
  return join(META_DIR, `${relPath}.md`);
}

test.afterEach(() => {
  for (const relPath of ["摄影/人像/黄昏逆光-01.jpg", "海报/深色海报.jpg"]) {
    const path = metaFile(relPath);
    if (existsSync(path)) {
      const text = readFileSync(path, "utf8");
      // Only remove files this suite created; the seeded fixtures stay.
      if (!text.includes("source:")) rmSync(path, { force: true });
    }
  }
});

test("标签写进 .deja/meta 并跨刷新保留", async ({ page }) => {
  await openVault(page);
  await selectImage(page, "摄影/人像/黄昏逆光-01.jpg");
  await page.getByLabel("添加标签").fill("逆光参考");
  await page.getByLabel("添加标签").press("Enter");
  const file = metaFile("摄影/人像/黄昏逆光-01.jpg");
  await expect
    .poll(() => (existsSync(file) ? readFileSync(file, "utf8") : ""), { timeout: 5000 })
    .toContain("逆光参考");
  await page.reload();
  await selectImage(page, "摄影/人像/黄昏逆光-01.jpg");
  await expect(page.getByRole("button", { name: /逆光参考/ })).toBeVisible();
});

test("评分与备注写进 frontmatter", async ({ page }) => {
  await openVault(page);
  await selectImage(page, "海报/深色海报.jpg");
  await page.getByRole("button", { name: "评为 4 星" }).click();
  await expect(page.getByRole("button", { name: "评为 4 星" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "评为 5 星" })).toHaveAttribute("aria-pressed", "false");
  await page.getByLabel("备注").fill("深色底，留白多，可做封面。");
  const file = metaFile("海报/深色海报.jpg");
  await expect
    .poll(() => (existsSync(file) ? readFileSync(file, "utf8") : ""), { timeout: 6000 })
    .toContain("深色底，留白多，可做封面。");
  const text = readFileSync(file, "utf8");
  expect(text).toContain("rating: 4");
  expect(text.startsWith("---\n")).toBe(true);
});

