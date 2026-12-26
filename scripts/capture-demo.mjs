#!/usr/bin/env node
/**
 * Deterministic Playwright walkthrough & video-reel capturer for jiwa.
 * Emits a self-contained demo-bundle/v1 directory (manifest.json, step PNGs,
 * zoomed engraving focus crops, and reel.webm) against a live or preview URL.
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const outDir = path.resolve(process.env.DEMO_OUT || path.join(repoRoot, "demo-out"));
const scenario = (process.env.DEMO_SCENARIO || "quickstart").trim().toLowerCase();
const defaultID = scenario === "mxl-import" ? "jiwa-mxl-corpus-import" : "jiwa-keyboard-chords-expressions";
const bundleID = (process.env.DEMO_ID || defaultID).trim();
const targetURL = (process.env.DEMO_URL || "https://edcariadhy.github.io/jiwa/").trim();
const epicID = (process.env.DEMO_EPIC || "").trim();
const goalID = (process.env.DEMO_GOAL || "").trim();
const commitSHA = (process.env.DEMO_COMMIT || "").trim();

const playwrightAnchor = process.env.PLAYWRIGHT_FROM || path.join(repoRoot, "web", "package.json");
const req = createRequire(playwrightAnchor);
const { chromium } = req("@playwright/test");

const VIEWPORT = { width: 1280, height: 800 };

async function showKeyOverlay(page, keys) {
  await page.evaluate((list) => {
    let el = document.getElementById("__demo_keys_hud");
    if (!el) {
      el = document.createElement("div");
      el.id = "__demo_keys_hud";
      Object.assign(el.style, {
        position: "fixed",
        right: "22px",
        bottom: "22px",
        zIndex: "999999",
        display: "flex",
        gap: "8px",
        padding: "8px 12px",
        borderRadius: "10px",
        background: "rgba(18,19,22,0.88)",
        border: "1px solid #e09f3e",
        color: "#f7e4bc",
        fontFamily: "ui-monospace,SFMono-Regular,Menlo,monospace",
        fontSize: "14px",
        fontWeight: "650",
        boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
      });
      document.body.appendChild(el);
    }
    el.innerHTML = "";
    if (!list || list.length === 0) {
      el.style.display = "none";
      return;
    }
    el.style.display = "flex";
    for (const k of list) {
      const kbd = document.createElement("span");
      kbd.textContent = k;
      Object.assign(kbd.style, {
        padding: "2px 8px",
        borderRadius: "6px",
        background: "#262932",
        border: "1px solid #52596b",
      });
      el.appendChild(kbd);
    }
  }, keys);
}

async function locatorHotspot(locator, label) {
  try {
    const box = await locator.first().boundingBox();
    if (!box || box.width <= 0 || box.height <= 0) return undefined;
    return {
      x: Math.round(box.x),
      y: Math.round(box.y),
      width: Math.round(box.width),
      height: Math.round(box.height),
      label,
    };
  } catch {
    return undefined;
  }
}

async function captureStep(page, stepsDir, steps, spec) {
  const num = String(steps.length + 1).padStart(2, "0");
  const relShot = `steps/${num}-${spec.id}.png`;
  await page.screenshot({ path: path.join(outDir, relShot) });

  let focusCrop;
  if (spec.cropLocator) {
    try {
      const box = await spec.cropLocator.first().boundingBox();
      if (box && box.width > 20 && box.height > 20) {
        const pad = 28;
        const x = Math.max(0, Math.floor(box.x - pad));
        const y = Math.max(0, Math.floor(box.y - pad));
        const width = Math.min(VIEWPORT.width - x, Math.ceil(box.width + pad * 2));
        const height = Math.min(VIEWPORT.height - y, Math.ceil(box.height + pad * 2));
        focusCrop = `steps/${num}-${spec.id}-crop.png`;
        await page.screenshot({ path: path.join(outDir, focusCrop), clip: { x, y, width, height } });
      }
    } catch {
      focusCrop = undefined;
    }
  }

  steps.push({
    id: spec.id,
    title: spec.title,
    caption: spec.caption,
    screenshot: relShot,
    ...(focusCrop ? { focus_crop: focusCrop } : {}),
    ...(spec.action ? { action: spec.action } : {}),
    ...(spec.keys && spec.keys.length > 0 ? { keys: spec.keys } : {}),
    ...(spec.hotspot ? { hotspot: spec.hotspot } : {}),
    duration_ms: spec.duration_ms || 1500,
  });
}

async function uploadMxl(page, relCorpusPath, fileName, menuAlreadyOpen = false) {
  const buf = readFileSync(path.join(repoRoot, relCorpusPath));
  const chooserPromise = page.waitForEvent("filechooser");
  if (!menuAlreadyOpen) {
    await page.getByRole("button", { name: "jiwa ▾" }).click();
  }
  await page.getByTestId("import-musicxml-btn").click();
  const chooser = await chooserPromise;
  await chooser.setFiles({
    name: fileName,
    mimeType: "application/vnd.recordare.musicxml",
    buffer: buf,
  });
}

async function checkSvgBounds(page, stepID, findings) {
  const notes = page.locator(".jiwa-page svg g.note");
  const count = await notes.count();
  if (count === 0) {
    findings.push({ severity: "error", step_id: stepID, message: "No SVG g.note elements rendered." });
    return 0;
  }
  const box = await notes.first().boundingBox();
  if (!box || box.width <= 0 || box.height <= 0) {
    findings.push({ severity: "warn", step_id: stepID, message: "First SVG note reported zero bounding box." });
  }
  return count;
}

async function waitForCount(locator, minCount, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if ((await locator.count()) >= minCount) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

async function runQuickstartScenario(page, stepsDir, steps, findings) {
  const singleBtn = page.getByRole("button", { name: "Single Melody" });
  const sheet = page.locator(".jiwa-sheet");
  await Promise.race([
    singleBtn.waitFor({ state: "visible", timeout: 20000 }),
    sheet.waitFor({ state: "visible", timeout: 20000 }),
  ]);

  if (await singleBtn.isVisible().catch(() => false)) {
    const hs = await locatorHotspot(singleBtn, "Open Single Melody");
    await captureStep(page, stepsDir, steps, {
      id: "landing-single-melody",
      title: "Launch jiwa Single Melody Editor",
      caption: "Click Single Melody on the live deployed editor to open a clean keyboard-first sheet.",
      action: "click",
      hotspot: hs,
    });
    await singleBtn.click();
  } else {
    await page.getByRole("button", { name: "jiwa ▾" }).click();
    await page.locator(".jiwa-dropdown-menu button", { hasText: "New: Single Melody" }).click();
  }
  await sheet.waitFor({ state: "visible", timeout: 15000 });
  await sheet.focus();

  // Step 2: True multi-note chord entry (Q, C, Shift+3, Shift+5)
  await showKeyOverlay(page, ["Q", "C", "Shift+3", "Shift+5"]);
  await page.keyboard.press("q");
  await page.keyboard.press("c");
  await page.keyboard.press("Shift+Digit3");
  await page.keyboard.press("Shift+Digit5");
  await waitForCount(page.locator(".jiwa-page svg g.chord"), 1, 8000);
  await page.waitForTimeout(350);
  const chordLoc = page.locator(".jiwa-page svg g.chord");
  await checkSvgBounds(page, "chord-entry", findings);
  await captureStep(page, stepsDir, steps, {
    id: "chord-entry",
    title: "Build a 3-Note Chord via Keyboard",
    caption: "Toggle Chord Entry (Q), enter C, then stack a 3rd (Shift+3) and 5th (Shift+5) engraved by Verovio.",
    action: "keyboard",
    keys: ["Q", "C", "Shift+3", "Shift+5"],
    hotspot: await locatorHotspot(chordLoc, "Engraved C-major triad"),
    cropLocator: page.locator(".jiwa-page svg g.measure"),
  });

  // Step 3: Articulations, Fermata & Trill (Shift+S, U, H, Shift+R)
  await showKeyOverlay(page, ["Shift+S", "U", "H", "Shift+R"]);
  await page.keyboard.press("q");
  await page.keyboard.press("e");
  await page.keyboard.press("Shift+S");
  await page.keyboard.press("u");
  await page.keyboard.press("h");
  await page.keyboard.press("Shift+R");
  await waitForCount(page.locator(".jiwa-page svg g.fermata"), 1, 8000);
  await page.waitForTimeout(350);
  await captureStep(page, stepsDir, steps, {
    id: "articulations-fermata-trill",
    title: "Apply Staccato, Accent, Fermata & Trill",
    caption: "Attach musical expressions directly from the keyboard while the Micro-HUD confirms active markings.",
    action: "keyboard",
    keys: ["E", "Shift+S", "U", "H", "Shift+R"],
    hotspot: await locatorHotspot(page.locator(".jiwa-page svg g.fermata"), "Fermata & trill engraving"),
    cropLocator: page.locator(".jiwa-page svg g.measure"),
  });

  // Step 4: Grace Note & 3:2 Triplet (/, Y)
  await showKeyOverlay(page, ["G", "/", "A", "Y"]);
  await page.keyboard.press("g");
  await page.keyboard.press("/");
  await page.keyboard.press("a");
  await page.keyboard.press("y");
  await waitForCount(page.locator(".jiwa-page svg g.tuplet"), 1, 8000);
  await page.waitForTimeout(350);
  await captureStep(page, stepsDir, steps, {
    id: "grace-note-and-tuplet",
    title: "Insert Acciaccatura Grace Note & 3:2 Triplet",
    caption: "Press / for a slashed grace note and Y to wrap notes in an exact rational 3:2 triplet.",
    action: "keyboard",
    keys: ["G", "/", "A", "Y"],
    hotspot: await locatorHotspot(page.locator(".jiwa-page svg g.tuplet"), "Engraved 3:2 triplet"),
    cropLocator: page.locator(".jiwa-page svg g.measure"),
  });

  // Step 5: Live Web Audio Synth Playback
  await showKeyOverlay(page, ["Space"]);
  await page.keyboard.press("Space");
  await page.waitForTimeout(550);
  await captureStep(page, stepsDir, steps, {
    id: "web-audio-playback",
    title: "Instant Web Audio Playback with Playhead Sync",
    caption: "Press Space to hear compiled rational playback with articulations, grace timing, and synced playhead.",
    action: "playback",
    keys: ["Space"],
    hotspot: await locatorHotspot(page.locator(".jiwa-header"), "Live transport & Micro-HUD"),
  });
  await page.keyboard.press("Space");
  await showKeyOverlay(page, []);
}

async function runMxlImportScenario(page, stepsDir, steps, findings) {
  const demoBtn = page.getByRole("button", { name: "Single Melody" });
  const sheet = page.locator(".jiwa-sheet");
  await Promise.race([
    demoBtn.waitFor({ state: "visible", timeout: 20000 }),
    sheet.waitFor({ state: "visible", timeout: 20000 }),
  ]);
  if (await demoBtn.isVisible().catch(() => false)) {
    await demoBtn.click();
  }
  await sheet.waitFor({ state: "visible", timeout: 15000 });

  // Step 1: Open menu highlighting Import MusicXML / MXL
  await page.getByRole("button", { name: "jiwa ▾" }).click();
  const importBtn = page.getByTestId("import-musicxml-btn");
  await importBtn.waitFor({ state: "visible", timeout: 10000 });
  await captureStep(page, stepsDir, steps, {
    id: "open-import-menu",
    title: "Open Compressed .mxl / MusicXML Importer",
    caption: "Use the jiwa menu to import standard .mxl archives directly into the pure-Go WASM AST.",
    action: "click",
    hotspot: await locatorHotspot(importBtn, "Import MusicXML / MXL"),
  });

  // Step 2: Import Bach BWV 1.6 SATB Chorale (.mxl)
  await uploadMxl(page, "testdata/corpus/choral/bach-bwv1.6.mxl", "bach-bwv1.6.mxl", true);
  await waitForCount(page.locator(".jiwa-page svg g.note"), 20, 20000);
  await page.waitForTimeout(500);
  const bachCount = await checkSvgBounds(page, "bach-bwv1-engraved", findings);
  await captureStep(page, stepsDir, steps, {
    id: "bach-bwv1-engraved",
    title: "Engraved Bach BWV 1.6 SATB Chorale (.mxl)",
    caption: `Imported compressed .mxl directly in-browser (${bachCount} SVG notes rendered with multi-voice engraving).`,
    action: "upload",
    hotspot: await locatorHotspot(page.locator(".jiwa-page svg g.system"), "First SATB system"),
    cropLocator: page.locator(".jiwa-page svg g.system"),
  });

  // Step 3: Import Mozart K.155 String Quartet (.mxl)
  await uploadMxl(page, "testdata/corpus/chamber/mozart-k155-mvt1.mxl", "mozart-k155-mvt1.mxl");
  await waitForCount(page.locator(".jiwa-page svg g.note"), 20, 20000);
  await page.waitForTimeout(500);
  const mozartCount = await checkSvgBounds(page, "mozart-k155-engraved", findings);
  await captureStep(page, stepsDir, steps, {
    id: "mozart-k155-engraved",
    title: "Engraved Mozart Quartet K.155 Mvt. 1 (.mxl)",
    caption: `Full chamber ensemble score imported (${mozartCount} SVG notes, articulations, grace notes, multi-staff).`,
    action: "upload",
    hotspot: await locatorHotspot(page.locator(".jiwa-page svg g.system"), "Chamber quartet system"),
    cropLocator: page.locator(".jiwa-page svg g.system"),
  });

  // Step 4: Playback check
  await showKeyOverlay(page, ["Space"]);
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(600);
  await captureStep(page, stepsDir, steps, {
    id: "ensemble-playback",
    title: "Play Imported Ensemble Score",
    caption: "Press Space to audition the imported chamber score immediately in the browser.",
    action: "playback",
    keys: ["Space"],
    hotspot: await locatorHotspot(page.locator(".jiwa-header"), "Transport controls"),
  });
  await page.keyboard.press("Space");
  await showKeyOverlay(page, []);
}

async function main() {
  const startedAt = Date.now();
  const stepsDir = path.join(outDir, "steps");
  const tmpVideoDir = path.join(outDir, ".video-tmp");
  mkdirSync(stepsDir, { recursive: true });
  mkdirSync(tmpVideoDir, { recursive: true });

  const sep = targetURL.includes("?") ? "&" : "?";
  const liveURL = `${targetURL}${sep}audio=synth&_cb=${Date.now()}`;

  const metrics = { console_errors: 0, page_errors: 0, http_errors: 0, duration_ms: 0 };
  const findings = [];
  const steps = [];

  const browser = await chromium.launch({ headless: true });
  let videoPath = null;
  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      recordVideo: { dir: tmpVideoDir, size: VIEWPORT },
    });
    const page = await context.newPage();
    page.on("dialog", (d) => void d.accept());
    page.on("pageerror", (err) => {
      metrics.page_errors += 1;
      findings.push({ severity: "error", message: `pageerror: ${err.message}` });
    });
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        metrics.console_errors += 1;
        findings.push({ severity: "error", message: `console.error: ${msg.text()}` });
      }
    });
    page.on("response", (res) => {
      if (res.status() >= 400) {
        metrics.http_errors += 1;
        findings.push({ severity: "error", message: `http ${res.status()}: ${res.url()}` });
      }
    });

    const resp = await page.goto(liveURL, { waitUntil: "domcontentloaded", timeout: 25000 });
    if (!resp || resp.status() !== 200) {
      throw new Error(`Expected HTTP 200 from ${liveURL}, got ${resp ? resp.status() : "null"}`);
    }
    await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 20000 });

    if (scenario === "mxl-import") {
      await runMxlImportScenario(page, stepsDir, steps, findings);
    } else {
      await runQuickstartScenario(page, stepsDir, steps, findings);
    }

    const vid = page.video();
    await context.close();
    if (vid) {
      videoPath = await vid.path();
    }
  } finally {
    await browser.close();
  }

  let relVideo = "";
  if (videoPath) {
    relVideo = "reel.webm";
    renameSync(videoPath, path.join(outDir, relVideo));
  }
  rmSync(tmpVideoDir, { recursive: true, force: true });

  metrics.duration_ms = Date.now() - startedAt;
  const manifest = {
    schema: "demo-bundle/v1",
    id: bundleID,
    title:
      scenario === "mxl-import"
        ? "jiwa — Compressed .mxl Choral & Chamber Import"
        : "jiwa — Keyboard Chords, Expressions, Grace Notes & Tuplets",
    summary:
      scenario === "mxl-import"
        ? "Live GitHub Pages import & Verovio SVG engraving of Bach BWV 1.6 and Mozart K.155 .mxl scores."
        : "Live GitHub Pages keyboard walkthrough covering chords, articulations, fermatas, trills, grace notes, tuplets, and playback.",
    repo: "edCariadhy/jiwa",
    ...(epicID ? { epic_id: epicID } : {}),
    ...(goalID ? { goal_id: goalID } : {}),
    ...(commitSHA ? { commit_sha: commitSHA } : {}),
    target_url: targetURL,
    captured_at: new Date().toISOString(),
    viewport: VIEWPORT,
    media: relVideo ? { video: relVideo } : {},
    metrics,
    ...(findings.length > 0 ? { findings } : {}),
    steps,
  };

  writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  console.log(`DEMO_CAPTURE_OK id=${bundleID} steps=${steps.length} errors=${metrics.console_errors + metrics.page_errors + metrics.http_errors}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
