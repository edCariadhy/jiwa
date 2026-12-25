#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PAGES_URL="${JIWA_PAGES_URL:-https://edcariadhy.github.io/jiwa/}"
cd "$REPO_ROOT"

# Wait for active GitHub Pages deployment on HEAD when gh CLI has a matching run.
if command -v gh >/dev/null 2>&1; then
  HEAD_SHA="$(git rev-parse HEAD 2>/dev/null || true)"
  if [ -n "$HEAD_SHA" ]; then
    RUN_JSON="$(gh run list --repo edCariadhy/jiwa --workflow deploy.yml --commit "$HEAD_SHA" --limit 1 --json status,conclusion,databaseId 2>/dev/null || echo '[]')"
    RUN_ID="$(python3 -c 'import json,sys; d=json.loads(sys.argv[1]); print(d[0]["databaseId"] if d else "")' "$RUN_JSON" 2>/dev/null || true)"
    if [ -n "$RUN_ID" ]; then
      elapsed=0
      while [ "$elapsed" -lt 90 ]; do
        STATUS="$(gh run view "$RUN_ID" --repo edCariadhy/jiwa --json status,conclusion --jq '.status + "|" + (.conclusion // "")' 2>/dev/null || echo 'unknown|')"
        st="${STATUS%%|*}"
        con="${STATUS#*|}"
        case "$st" in
          queued|in_progress|waiting|pending)
            sleep 5
            elapsed=$((elapsed + 5))
            ;;
          completed)
            if [ "$con" != "success" ]; then
              echo "FAIL: GitHub Pages deploy.yml run $RUN_ID failed for HEAD ($con)" >&2
              exit 1
            fi
            break
            ;;
          *)
            break
            ;;
        esac
      done
    else
      echo "NOTE: No deploy.yml workflow run found for HEAD $HEAD_SHA; verifying live $PAGES_URL directly."
    fi
  fi
fi

# Verify the live GitHub Pages deployment with headless Playwright Chromium.
node --input-type=module - "$REPO_ROOT" "$PAGES_URL" <<'EOF'
import { createRequire } from "node:module";
import path from "node:path";

const repoRoot = process.argv[2];
const pagesUrl = process.argv[3];
const req = createRequire(path.join(repoRoot, "web", "package.json"));
const { chromium } = req("@playwright/test");

const sep = pagesUrl.includes("?") ? "&" : "?";
const targetUrl = `${pagesUrl}${sep}audio=synth&_cb=${Date.now()}`;

const browser = await chromium.launch({ headless: true });
const errors = [];
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  page.on("dialog", (d) => {
    void d.accept();
  });
  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      errors.push(`console.error: ${msg.text()}`);
    }
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      errors.push(`http ${res.status()}: ${res.url()}`);
    }
  });

  const resp = await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 25_000 });
  if (!resp || resp.status() !== 200) {
    throw new Error(`Expected HTTP 200 from ${targetUrl}, got ${resp ? resp.status() : "null"}`);
  }

  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 20_000 });
  const demoBtn = page.getByRole("button", { name: "Abide With Me (Demo)" });
  const sheet = page.locator(".jiwa-sheet");
  await Promise.race([
    demoBtn.waitFor({ state: "visible", timeout: 20_000 }),
    sheet.waitFor({ state: "visible", timeout: 20_000 }),
  ]);
  if (await demoBtn.isVisible().catch(() => false)) {
    await demoBtn.click();
  }
  await sheet.waitFor({ state: "visible", timeout: 20_000 });

  const initialNotes = page.locator(".jiwa-page svg g.note");
  await initialNotes.first().waitFor({ state: "visible", timeout: 20_000 });
  const initialCount = await initialNotes.count();
  const bbox = await initialNotes.first().boundingBox();
  if (!bbox || bbox.width <= 0 || bbox.height <= 0) {
    throw new Error(`First SVG note has invalid bbox: ${JSON.stringify(bbox)}`);
  }

  // Interactive smoke test: switch to Single Melody, enter note C, toggle playback briefly.
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  await page.locator(".jiwa-dropdown-menu button", { hasText: "New: Single Melody" }).click();
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("c");
  await page.locator(".jiwa-page svg g.note").first().waitFor({ state: "visible", timeout: 10_000 });
  const smokeNoteCount = await page.locator(".jiwa-page svg g.note").count();
  if (smokeNoteCount < 1) {
    throw new Error("Expected >= 1 SVG note after pressing 'c' in Single Melody");
  }

  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  await page.keyboard.press("Space");

  if (errors.length > 0) {
    throw new Error(`Live GitHub Pages errors:\n${errors.join("\n")}`);
  }

  console.log(`VERIFY_GH_PAGES_OK url=${pagesUrl} notes=${initialCount} smoke_notes=${smokeNoteCount}`);
} finally {
  await browser.close();
}
EOF
