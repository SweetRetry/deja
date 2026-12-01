import { expect, test, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { openFolder, scratchVault, toast } from "./helpers";

const vault = scratchVault("drop");

async function openScratch(page: Page) {
  await openFolder(page, vault.path);
  await expect(page.getByTestId("thumb")).toHaveCount(12);
}

/** A fixture image with one byte appended: still a jpeg, but new to the vault. */
function freshJpeg(): string {
  return Buffer.concat([readFileSync("public/vault/乱码名-A7f3.jpg"), Buffer.from([0])]).toString("base64");
}

async function dropFile(page: Page, base64: string, name: string) {
  await page.evaluate(
    ({ base64, name }) => {
      const data = new DataTransfer();
      const raw = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      data.items.add(new File([raw], name, { type: "image/jpeg" }));
      data.setData("text/uri-list", "https://example.com/pic.jpg");
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: data, cancelable: true }));
    },
    { base64, name },
  );
}

const inspector = (page: Page) => page.getByRole("complementary", { name: "检视面板" });

test("拖入的文件写进当前文件夹，来源链接写进元数据", async ({ page }) => {
  await openScratch(page);
  await page.getByRole("button", { name: /海报/ }).first().click();

  await dropFile(page, freshJpeg(), "拖进来的.jpg");
  await expect(toast(page, "success")).toContainText("已导入 1 项到「海报」");
  await expect(inspector(page)).toHaveAttribute("data-entry", "海报/拖进来的.jpg");
  expect(existsSync(join(vault.path, "海报/拖进来的.jpg"))).toBe(true);
  expect(readFileSync(join(vault.path, ".deja/meta/海报/拖进来的.jpg.md"), "utf8")).toContain(
    "source: https://example.com/pic.jpg",
  );
});

test("只带图片链接的拖放由后端下载，同名时编号", async ({ page, baseURL }) => {
  await openScratch(page);
  // Served by vite from the fixture vault; the backend downloads it with curl.
  const src = `${baseURL}/vault/${encodeURIComponent("乱码名-A7f3.jpg")}?name=x`;
  await page.evaluate((url) => {
    const data = new DataTransfer();
    data.setData("text/html", `<a href="https://example.com/page"><img src="${url}"></a>`);
    data.setData("text/uri-list", "https://example.com/page");
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: data, cancelable: true }));
  }, src);
  await expect(toast(page, "success")).toContainText("已导入 1 项");
  await expect(inspector(page)).toHaveAttribute("data-entry", "乱码名-A7f3 2.jpg");
  expect(readFileSync(join(vault.path, ".deja/meta/乱码名-A7f3 2.jpg.md"), "utf8")).toContain(`source: ${src}`);
});

test("撤回导入删掉导入的文件和它的元数据", async ({ page }) => {
  await openScratch(page);
  await page.getByRole("button", { name: /海报/ }).first().click();
  await dropFile(page, freshJpeg(), "zz-最后一张.jpg");
  await expect(toast(page, "success")).toContainText("已导入 1 项到「海报」");

  await page.getByRole("button", { name: "撤回" }).click();
  await expect(toast(page, "success").filter({ hasText: "已撤回导入" })).toBeVisible();
  expect(existsSync(join(vault.path, "海报/zz-最后一张.jpg"))).toBe(false);
  expect(existsSync(join(vault.path, ".deja/meta/海报/zz-最后一张.jpg.md"))).toBe(false);
  await expect(page.locator('[data-rel-path="海报/zz-最后一张.jpg"]')).toHaveCount(0);
});
