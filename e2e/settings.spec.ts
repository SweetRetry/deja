import { expect, test, type Page } from "@playwright/test";
import { openFolder } from "./helpers";

// Relative to baseURL: vite proxies /api to the e2e backend.
const API = "/api";
/** What e2e:api starts with: no Gemini calls, so the suite runs offline. */
const DEFAULTS = { semantic: false };

async function openVault(page: Page) {
  await openFolder(page);
  await expect(page.getByTestId("thumb").first()).toBeVisible();
}

async function openSettings(page: Page) {
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await expect(page.getByTestId("settings")).toBeVisible();
}

// settings.json is shared by every test against this backend; leave it as found.
test.afterEach(async ({ request }) => {
  await request.post(`${API}/save_settings`, { data: { settings: DEFAULTS } });
});

test("没有 API key 时弹出填写窗口，选暂不使用就关掉语义搜索，后端只按关键词排序", async ({ page, request }) => {
  await request.post(`${API}/save_settings`, { data: { settings: { ...DEFAULTS, semantic: true } } });
  await openVault(page);
  const prompt = page.getByTestId("key-dialog");
  await expect(prompt).toBeVisible();
  await prompt.getByRole("button", { name: "暂不使用" }).click();
  await expect(prompt).toBeHidden();

  await openSettings(page);
  await page.getByRole("tab", { name: "语义搜索" }).click();
  await expect(page.getByRole("group", { name: "按画面内容搜索" }).getByRole("button", { name: "关闭" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Gemini API key")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByPlaceholder(/搜索/).fill("黄昏");
  await page.getByTestId("center").getByRole("button", { name: "筛选", exact: true }).click();
  await expect(page.getByRole("group", { name: "搜索方式" })).toHaveCount(0);

  const res = await request.post(`${API}/search`, { data: { query: "黄昏", semantic: true, filter: {} } });
  const body = (await res.json()) as { data: { semantic: boolean } };
  expect(body.data.semantic).toBe(false);
});

