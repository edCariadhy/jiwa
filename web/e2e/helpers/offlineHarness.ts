import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

declare global {
  interface Window {
    __jiwaMetrics?: Record<string, number>;
  }
}

export interface OfflineSessionGuard {
  assertZeroErrors(): void;
}

export function loadSatbFixtureJson<T>(filename: string): T {
  const fullPath = resolve(
    process.cwd(),
    "..",
    "docs",
    "epics",
    "satb-choir",
    "fixtures",
    filename,
  );
  return JSON.parse(readFileSync(fullPath, "utf8")) as T;
}

export async function bootSatbEditorOffline(
  page: Page,
  query = "?audio=synth&preset=satb-choir",
  hash = "",
): Promise<OfflineSessionGuard> {
  const guard = await attachOfflineGuard(page);
  await page.goto(`/${query}${hash}`);
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  if (hash.startsWith("#s=")) {
    await page.locator(".jiwa-rehearse-dock").waitFor({ state: "visible", timeout: 15_000 });
  } else if (query.includes("preset=")) {
    await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", {
      timeout: 15_000,
    });
  }
  return guard;
}

export function loadFixtureJson<T>(filename: string): T {
  const fullPath = resolve(
    process.cwd(),
    "..",
    "docs",
    "epics",
    "single-score-mvp",
    "fixtures",
    filename,
  );
  return JSON.parse(readFileSync(fullPath, "utf8")) as T;
}

export async function attachOfflineGuard(page: Page): Promise<OfflineSessionGuard> {
  const errors: string[] = [];

  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (
      url.startsWith("http://127.0.0.1") ||
      url.startsWith("http://localhost") ||
      url.startsWith("data:") ||
      url.startsWith("blob:")
    ) {
      return route.continue();
    }
    errors.push(`Blocked external network request: ${url}`);
    return route.abort();
  });

  page.on("pageerror", (err) => {
    errors.push(`Uncaught pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`Console error: ${msg.text()}`);
    }
  });

  return {
    assertZeroErrors() {
      expect(errors).toEqual([]);
    },
  };
}

export async function bootEditorOffline(
  page: Page,
  query = "?audio=synth&preset=single-melody",
): Promise<OfflineSessionGuard> {
  const guard = await attachOfflineGuard(page);
  await page.goto(`/${query}`);
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await expect(page.locator(".jiwa-micro-hud")).toContainText("Note Entry", {
    timeout: 15_000,
  });
  await page.locator(".jiwa-sheet").focus();
  return guard;
}

export async function exportJiwaJsonText(page: Page): Promise<string> {
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.getByTestId("save-btn").click();
  const download = await downloadPromise;
  const path = await download.path();
  if (!path) throw new Error("Download path unavailable");
  return readFileSync(path, "utf8");
}

export async function importJiwaJsonText(
  page: Page,
  rawJson: string,
): Promise<void> {
  const chooserPromise = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.getByTestId("open-btn").click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "import.jiwa.json",
    mimeType: "application/json",
    buffer: Buffer.from(rawJson, "utf8"),
  });
}
