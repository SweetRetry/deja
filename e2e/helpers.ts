import { test, type Page } from "@playwright/test";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const FIXTURE_VAULT = "public/vault";

export async function openFolder(page: Page, path = FIXTURE_VAULT, { navigate = true } = {}) {
  if (navigate) await page.goto("/");
  await page.getByRole("button", { name: "打开文件夹", exact: true }).click();
  await page.getByLabel("文件夹路径").fill(path);
  await page.getByLabel("文件夹路径").press("Enter");
}

export const toast = (page: Page, type?: "success" | "error") =>
  page.locator(type ? `[data-sonner-toast][data-type="${type}"]` : "[data-sonner-toast]");

export function scratchVault(name: string, prepare?: (path: string) => void) {
  const vault = { path: "" };
  test.beforeEach(() => {
    vault.path = mkdtempSync(join(tmpdir(), `deja-${name}-`));
    cpSync(FIXTURE_VAULT, vault.path, { recursive: true });
    prepare?.(vault.path);
  });
  test.afterEach(() => {
    rmSync(vault.path, { recursive: true, force: true });
  });
  return vault;
}
