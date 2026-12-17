import { expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export interface OfflineSessionGuard {
  assertZeroErrors(): void;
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
  query = "?audio=synth",
): Promise<OfflineSessionGuard> {
  const guard = await attachOfflineGuard(page);
  await page.goto(`/${query}`);
  await expect(page.getByTestId("mode-badge")).toHaveText("NOTE ENTRY", {
    timeout: 15_000,
  });
  return guard;
}

export async function exportJiwaJsonText(page: Page): Promise<string> {
  const downloadPromise = page.waitForEvent("download");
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
  await page.getByTestId("open-btn").click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: "import.jiwa.json",
    mimeType: "application/json",
    buffer: Buffer.from(rawJson, "utf8"),
  });
}
