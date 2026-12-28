#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

CLI="$WORK_DIR/jiwa-cli"
WASM="$WORK_DIR/jiwa-core.wasm"
DIST_DIR="$WORK_DIR/dist"

CLI_BUILD_ERR=""
if ! go build -o "$CLI" ./cmd/jiwa-cli 2>"$WORK_DIR/cli-build.err"; then
  CLI_BUILD_ERR="$(head -n 3 "$WORK_DIR/cli-build.err" | tr '\n' ' ')"
fi

python3 - "$CLI" "$WASM" "$DIST_DIR" "$REPO_ROOT" "$WORK_DIR" "$CLI_BUILD_ERR" <<'EOF'
import glob
import gzip
import json
import os
import re
import shutil
import subprocess
import sys

cli_path, wasm_path, dist_dir, repo_root, work_dir, cli_build_err = sys.argv[1:7]

MAX_WASM_GZIP_BYTES = 2_621_440  # 2.5 MB

CHECK_IDS = [
    "check:go-core-zero-regression",
    "check:ssaattbb-8voice-divisi-core-and-links",
    "check:web-typecheck-and-unit-tests",
    "check:design-tokens-and-offline-fonts",
    "check:beat-click-playhead-contract",
    "check:stem-exporter-contracts",
    "check:e2e-asymmetric-first-run-hero",
    "check:e2e-studio-moods-and-rehearse-copy",
    "check:e2e-playful-rehearsal-beat-click-and-8voice",
    "check:e2e-mobile-390-stage-and-share-sheet",
    "check:e2e-offline-wav-stem-export",
]

passed_checks = set()
failures = []
wasm_built = False


def fail(cid: str, reason: str) -> None:
    clean = re.sub(r"\s+", " ", str(reason)).strip()
    if len(clean) > 170:
        clean = clean[:167] + "..."
    failures.append(f"[FAIL] {cid}: {clean}")


def short_err(raw: bytes, fallback: str) -> str:
    txt = raw.decode("utf-8", errors="replace").strip()
    txt = re.sub(r"\s+", " ", txt)
    if not txt:
        txt = fallback
    if len(txt) > 130:
        txt = txt[:127] + "..."
    return txt


def read_text(rel_path: str) -> str:
    full = os.path.join(repo_root, rel_path)
    if not os.path.isfile(full):
        return ""
    with open(full, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


def run_cli(args, stdin_bytes=None, timeout=15):
    if cli_build_err:
        return None
    return subprocess.run(
        [cli_path, *args],
        input=stdin_bytes,
        capture_output=True,
        timeout=timeout,
    )


def check_1_go_core_and_wasm() -> None:
    global wasm_built
    cid = "check:go-core-zero-regression"
    # Purity check: zero float64 in non-test pkg/core/score/*.go (strip comments first)
    score_files = glob.glob(os.path.join(repo_root, "pkg/core/score/*.go"))
    for fp in score_files:
        if fp.endswith("_test.go"):
            continue
        with open(fp, "r", encoding="utf-8", errors="replace") as f:
            txt = f.read()
        code_only = re.sub(r"/\*.*?\*/", "", txt, flags=re.S)
        code_only = re.sub(r"//.*", "", code_only)
        if re.search(r"\bfloat64\b", code_only):
            fail(cid, f"float64 forbidden in {os.path.relpath(fp, repo_root)}")
            return

    gt = subprocess.run(
        ["go", "test", "-count=1", "./pkg/core/..."],
        cwd=repo_root,
        capture_output=True,
        timeout=120,
    )
    if gt.returncode != 0:
        fail(cid, f"go test failed: {short_err(gt.stdout + gt.stderr, 'go test error')}")
        return

    env = os.environ.copy()
    env["GOOS"] = "js"
    env["GOARCH"] = "wasm"
    wb = subprocess.run(
        ["go", "build", "-ldflags=-s -w", "-o", wasm_path, "./cmd/jiwa-wasm"],
        cwd=repo_root,
        env=env,
        capture_output=True,
        timeout=120,
    )
    if wb.returncode != 0:
        fail(cid, f"wasm build failed: {short_err(wb.stderr, 'wasm build error')}")
        return

    with open(wasm_path, "rb") as f:
        gz_bytes = len(gzip.compress(f.read(), compresslevel=9))
    if gz_bytes >= MAX_WASM_GZIP_BYTES:
        fail(cid, f"wasm gzip size {gz_bytes} >= {MAX_WASM_GZIP_BYTES}")
        return

    wasm_built = True
    passed_checks.add(cid)


def check_2_ssaattbb_divisi_core() -> None:
    cid = "check:ssaattbb-8voice-divisi-core-and-links"
    if cli_build_err:
        fail(cid, f"jiwa-cli build failed: {cli_build_err}")
        return

    # 1. Verify ssaattbb-choir preset creates 8 valid divisi parts & compiles playback
    script = json.dumps({"preset": "ssaattbb-choir", "ops": []}).encode("utf-8")
    proc = run_cli(["replay", "-"], stdin_bytes=script)
    if proc is None or proc.returncode != 0:
        fail(cid, f"replay ssaattbb-choir failed: {short_err(proc.stderr if proc else b'', 'replay error')}")
        return
    try:
        score = json.loads(proc.stdout)
    except Exception as exc:
        fail(cid, f"replay invalid JSON: {exc}")
        return

    parts = score.get("parts") or []
    if len(parts) != 8:
        fail(cid, f"expected 8 divisi parts in ssaattbb-choir, got {len(parts)}")
        return
    expected_short = ["S1", "S2", "A1", "A2", "T1", "T2", "B1", "B2"]
    got_short = [p.get("shortName") for p in parts]
    if got_short != expected_short:
        fail(cid, f"expected shortNames {expected_short}, got {got_short}")
        return

    vproc = run_cli(["validate", "-"], stdin_bytes=proc.stdout)
    if vproc is None or vproc.returncode != 0:
        fail(cid, f"validate ssaattbb-choir failed: {short_err(vproc.stderr if vproc else b'', 'validate error')}")
        return

    cproc = run_cli(["compile-playback", "--no-humanize", "-"], stdin_bytes=proc.stdout)
    if cproc is None or cproc.returncode != 0:
        fail(cid, f"compile-playback ssaattbb-choir failed: {short_err(cproc.stderr if cproc else b'', 'compile error')}")
        return

    # 2. Verify RehearsalLinkParams.Validate accepts s1..b2 and part:<id> in Go tests
    rl_src = read_text("pkg/core/score/rehearsal_link.go")
    for tok in ('"s1"', '"s2"', '"a1"', '"a2"', '"t1"', '"t2"', '"b1"', '"b2"'):
        if tok not in rl_src:
            fail(cid, f"pkg/core/score/rehearsal_link.go missing divisi focus token {tok}")
            return
    if "part:" not in rl_src:
        fail(cid, "pkg/core/score/rehearsal_link.go missing explicit part:<id> focus support")
        return

    passed_checks.add(cid)


def check_3_web_typecheck_and_tests() -> None:
    cid = "check:web-typecheck-and-unit-tests"
    tc = subprocess.run(
        ["npm", "--prefix", "web", "run", "typecheck"],
        cwd=repo_root,
        capture_output=True,
        timeout=90,
    )
    if tc.returncode != 0:
        fail(cid, f"typecheck failed: {short_err(tc.stdout + tc.stderr, 'typecheck error')}")
        return

    ut = subprocess.run(
        ["npm", "--prefix", "web", "run", "test"],
        cwd=repo_root,
        capture_output=True,
        timeout=120,
    )
    if ut.returncode != 0:
        fail(cid, f"unit tests failed: {short_err(ut.stdout + ut.stderr, 'vitest error')}")
        return

    passed_checks.add(cid)


def check_4_design_tokens_and_offline_fonts() -> None:
    cid = "check:design-tokens-and-offline-fonts"
    tokens = read_text("web/src/styles/tokens.css")
    editor_css = read_text("web/src/styles/editor.css")
    index_html = read_text("web/index.html")
    combined_css = tokens + "\n" + editor_css

    # Strictly forbid external CDN font/stylesheet requests (breaks offlineHarness)
    for bad in ("fonts.googleapis.com", "fonts.gstatic.com", "cdn.jsdelivr.net", "unpkg.com"):
        if bad in index_html or bad in combined_css:
            fail(cid, f"external CDN reference '{bad}' forbidden (breaks offline mode)")
            return

    # Locked Indigo 2026 tokens + chromatic voice tokens + 3 moods
    required_snippets = [
        "#161748",
        "#EEF2F7",
        "#FCFCFA",
        "--v-soprano",
        "--v-alto",
        "--v-tenor",
        "--v-bass",
        'data-theme="indigo"',
        'data-theme="lilac"',
        'data-theme="pop"',
        "prefers-reduced-motion",
    ]
    for snip in required_snippets:
        if snip.lower() not in combined_css.lower():
            fail(cid, f"missing locked visual token/selector '{snip}' in web/src/styles/")
            return

    # Spotlight CSS rules must support at least 8 staves (SSAATTBB)
    for staff_n in ("7", "8"):
        if f'data-spotlight-staff="{staff_n}"' not in combined_css:
            fail(cid, f'editor.css missing data-spotlight-staff="{staff_n}" for 8-voice divisi')
            return

    passed_checks.add(cid)


def check_5_beat_click_playhead_contract() -> None:
    cid = "check:beat-click-playhead-contract"
    proj_src = read_text("web/src/editor/domain/overlayProjector.ts")
    if not proj_src:
        fail(cid, "overlayProjector.ts not found")
        return

    # Must NOT linearly slide activeHit.anchorX by progressInEvent
    if re.search(r"activeHit\.anchorX\s*\+.*progressInEvent", proj_src):
        fail(cid, "PlayheadInterpolationStrategy still linearly slides anchorX by progressInEvent")
        return

    # Run a focused Vitest verification script via node/npx vitest or inspect direct behavior via tsx/vitest
    test_files = glob.glob(os.path.join(repo_root, "web/src/editor/**/*.test.ts"), recursive=True)
    has_snap_test = False
    for tf in test_files:
        with open(tf, "r", encoding="utf-8", errors="replace") as f:
            txt = f.read()
        if "progressInEvent" in txt and ("anchorX" in txt or "beat" in txt.lower() or "snap" in txt.lower()):
            if "0.85" in txt or "0.8" in txt or "0.75" in txt or "snap" in txt.lower():
                has_snap_test = True
                break
    if not has_snap_test:
        fail(cid, "missing unit test proving beat-snapped playhead holds anchorX across progressInEvent")
        return

    # Also verify no CSS transition sliding playhead X
    css = read_text("web/src/styles/editor.css")
    if re.search(r"\.jiwa-playhead[^}]*transition\s*:[^;]*(transform|left|x\b)", css, re.S):
        fail(cid, "editor.css must not apply smooth X slide transition to .jiwa-playhead")
        return

    passed_checks.add(cid)


def check_6_stem_exporter_contracts() -> None:
    cid = "check:stem-exporter-contracts"
    pb_files = glob.glob(os.path.join(repo_root, "web/src/playback/**/*.ts"), recursive=True)
    found_wav = False
    found_modes = False
    for fp in pb_files:
        if fp.endswith(".test.ts"):
            continue
        with open(fp, "r", encoding="utf-8", errors="replace") as f:
            txt = f.read()
        if "RIFF" in txt and "WAVE" in txt:
            found_wav = True
        if ("hard-solo" in txt or "spotlight" in txt) and ("encodeWav" in txt or "renderStem" in txt or "exportStem" in txt):
            found_modes = True

    if not found_wav:
        fail(cid, "no RIFF/WAVE encoder implementation found under web/src/playback/")
        return
    if not found_modes:
        fail(cid, "no stem renderer supporting full/spotlight/hard-solo modes under web/src/playback/")
        return

    # Must have dedicated stem unit tests
    stem_tests = [
        fp for fp in glob.glob(os.path.join(repo_root, "web/src/**/*.test.ts"), recursive=True)
        if "stem" in os.path.basename(fp).lower()
    ]
    if not stem_tests:
        fail(cid, "missing dedicated *stem*.test.ts unit test file under web/src/")
        return

    passed_checks.add(cid)


def check_7_to_11_playwright_e2e() -> None:
    e2e_ids = [
        "check:e2e-asymmetric-first-run-hero",
        "check:e2e-studio-moods-and-rehearse-copy",
        "check:e2e-playful-rehearsal-beat-click-and-8voice",
        "check:e2e-mobile-390-stage-and-share-sheet",
        "check:e2e-offline-wav-stem-export",
    ]
    if not wasm_built:
        for cid in e2e_ids:
            fail(cid, "skipped because WASM build failed")
        return

    vb = subprocess.run(
        ["npx", "vite", "build", "--outDir", dist_dir, "--emptyOutDir"],
        cwd=os.path.join(repo_root, "web"),
        capture_output=True,
        timeout=90,
    )
    if vb.returncode != 0:
        err = short_err(vb.stdout + vb.stderr, f"vite exit {vb.returncode}")
        for cid in e2e_ids:
            fail(cid, f"vite build failed: {err}")
        return

    shutil.copy2(wasm_path, os.path.join(dist_dir, "jiwa-core.wasm"))

    pw_script = r"""
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const [repoRoot, distDir] = process.argv.slice(-2);
const req = createRequire(path.join(repoRoot, "web", "package.json"));
const { chromium } = req("@playwright/test");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
};

const server = http.createServer((request, response) => {
  const urlPath = (request.url || "/").split("?")[0];
  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const resolved = path.resolve(distDir, rel);
  if (!resolved.startsWith(path.resolve(distDir))) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }
  const target = fs.existsSync(resolved) && fs.statSync(resolved).isFile()
    ? resolved
    : path.join(distDir, "index.html");
  const ext = path.extname(target).toLowerCase();
  response.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(target).pipe(response);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
const origin = `http://127.0.0.1:${port}`;

const result = {
  c7Ok: false, c7Err: "",
  c8Ok: false, c8Err: "",
  c9Ok: false, c9Err: "",
  c10Ok: false, c10Err: "",
  c11Ok: false, c11Err: "",
};

function parseWav16(buf) {
  if (buf.length < 44) throw new Error(`wav too small: ${buf.length} bytes`);
  if (buf.toString("ascii", 0, 4) !== "RIFF") throw new Error("missing RIFF header");
  if (buf.toString("ascii", 8, 12) !== "WAVE") throw new Error("missing WAVE header");
  let offset = 12;
  let audioFormat = 0, channels = 0, sampleRate = 0, bitsPerSample = 0;
  let dataStart = -1, dataLen = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const sz = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === "fmt ") {
      audioFormat = buf.readUInt16LE(body);
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bitsPerSample = buf.readUInt16LE(body + 14);
    } else if (id === "data") {
      dataStart = body;
      dataLen = Math.min(sz, buf.length - body);
    }
    offset = body + sz + (sz % 2);
  }
  if (audioFormat !== 1 || bitsPerSample !== 16) {
    throw new Error(`expected PCM16 (fmt=1,bits=16), got fmt=${audioFormat},bits=${bitsPerSample}`);
  }
  if (sampleRate < 8000 || channels < 1 || dataStart < 0 || dataLen < 100) {
    throw new Error(`invalid wav metadata sr=${sampleRate} ch=${channels} dataLen=${dataLen}`);
  }
  const sampleCount = Math.floor(dataLen / 2);
  const samples = new Float32Array(sampleCount);
  let sumSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const s = buf.readInt16LE(dataStart + i * 2) / 32768;
    samples[i] = s;
    sumSq += s * s;
  }
  const rms = Math.sqrt(sumSq / sampleCount);
  const durationSec = sampleCount / (sampleRate * channels);
  return { sampleRate, channels, durationSec, rms, samples };
}

async function createOfflinePage(browser, viewport) {
  const context = await browser.newContext({ viewport, acceptDownloads: true });
  const page = await context.newPage();
  const errs = [];
  await page.route("**/*", (route) => {
    const u = route.request().url();
    if (u.startsWith("http://127.0.0.1") || u.startsWith("http://localhost") || u.startsWith("data:") || u.startsWith("blob:")) {
      return route.continue();
    }
    errs.push(`external-request:${u}`);
    return route.abort();
  });
  page.on("dialog", (d) => { void d.accept(); });
  page.on("pageerror", (e) => errs.push(`pageerror:${e.message}`));
  page.on("console", (m) => { if (m.type() === "error") errs.push(`console:${m.text()}`); });
  page.on("response", (r) => { if (r.status() >= 400) errs.push(`http-${r.status()}:${r.url()}`); });
  return { context, page, errs };
}

const browser = await chromium.launch({ headless: true });
try {
  // CHECK 7: Asymmetric First-Run Hero (1440x900)
  {
    const { context, page, errs } = await createOfflinePage(browser, { width: 1440, height: 900 });
    try {
      await page.goto(`${origin}/?audio=synth`, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.getByTestId("hero-screen").waitFor({ state: "visible", timeout: 10_000 });
      const playBtn = page.getByTestId("hero-play-btn");
      const wave = page.getByTestId("hero-waveform");
      const preview = page.getByTestId("hero-preview-card");
      await playBtn.waitFor({ state: "visible", timeout: 5_000 });
      await wave.waitFor({ state: "visible", timeout: 5_000 });
      await preview.waitFor({ state: "visible", timeout: 5_000 });

      const playBox = await playBtn.boundingBox();
      const prevBox = await preview.boundingBox();
      if (!playBox || !prevBox) throw new Error("missing hero bounding boxes");
      if (!(playBox.x < prevBox.x)) {
        throw new Error(`expected asymmetric 2-col layout (play.x=${playBox.x} < preview.x=${prevBox.x})`);
      }
      if (prevBox.y + prevBox.height > 900) {
        throw new Error(`hero preview card clipped below 900px fold (${prevBox.y + prevBox.height})`);
      }

      // Open Abide With Me via compatible accessible button
      const openBtn = page.getByRole("button", { name: "Abide With Me (Demo)" });
      await openBtn.click();
      await page.locator(".jiwa-sheet").waitFor({ state: "visible", timeout: 10_000 });
      await page.locator(".jiwa-page svg g.note").first().waitFor({ state: "visible", timeout: 10_000 });
      const noteCount = await page.locator(".jiwa-page svg g.note").count();
      if (noteCount < 80) throw new Error(`expected >=80 notes in Abide With Me, got ${noteCount}`);
      if (errs.length > 0) throw new Error(errs[0]);
      result.c7Ok = true;
    } catch (e) {
      result.c7Err = String(e && e.message ? e.message : e);
    } finally {
      await context.close();
    }
  }

  // CHECK 8: Studio Moods (Indigo default + Lilac/Pop persistence + ?theme=pop) & Jargon-Free Rehearse
  {
    const { context, page, errs } = await createOfflinePage(browser, { width: 1440, height: 900 });
    try {
      await page.goto(`${origin}/?audio=synth&preset=satb-choir`, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 10_000 });
      const defaultTheme = await page.evaluate(() => document.documentElement.dataset.theme);
      if (defaultTheme !== "indigo") throw new Error(`expected default theme 'indigo', got '${defaultTheme}'`);

      const headerBox = await page.locator(".jiwa-header").boundingBox();
      if (!headerBox || headerBox.height > 40.5) throw new Error(`header height ${headerBox?.height} > 40px`);
      const ctrlCount = await page.locator(".jiwa-header-control").count();
      if (ctrlCount > 6) throw new Error(`header controls ${ctrlCount} > 6`);

      await page.getByTestId("mood-btn-lilac").click();
      if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== "lilac") {
        throw new Error("clicking mood-btn-lilac did not switch theme to lilac");
      }
      await page.reload({ waitUntil: "domcontentloaded" });
      await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 10_000 });
      if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== "lilac") {
        throw new Error("lilac theme did not persist across reload");
      }

      await page.goto(`${origin}/?audio=synth&preset=satb-choir&theme=pop`, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 10_000 });
      if ((await page.evaluate(() => document.documentElement.dataset.theme)) !== "pop") {
        throw new Error("?theme=pop query param did not hydrate pop theme");
      }

      // Switch to Rehearse and assert zero dev jargon in visible UI
      await page.locator(".jiwa-sheet").focus();
      await page.keyboard.press("\\");
      await page.locator(".jiwa-rehearse-dock").waitFor({ state: "visible", timeout: 5_000 });
      const visibleText = await page.evaluate(() => document.body.innerText);
      for (const bad of ["Share #s=", "Cmd+K", "Fork to Arrange"]) {
        if (visibleText.includes(bad)) throw new Error(`forbidden dev jargon visible in Rehearse view: '${bad}'`);
      }

      // Verify goal-verify.sh file menu entry remains intact
      await page.getByRole("button", { name: "jiwa ▾" }).click();
      await page.locator(".jiwa-dropdown-menu button", { hasText: "New: Single Melody" }).waitFor({ state: "visible", timeout: 3_000 });
      if (errs.length > 0) throw new Error(errs[0]);
      result.c8Ok = true;
    } catch (e) {
      result.c8Err = String(e && e.message ? e.message : e);
    } finally {
      await context.close();
    }
  }

  // CHECK 9: Playful Rehearsal Touches + Beat-Click Caret + 8-Voice SSAATTBB Divisi
  {
    const { context, page, errs } = await createOfflinePage(browser, { width: 1440, height: 900 });
    try {
      await page.goto(`${origin}/?audio=synth`, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
      await page.locator(".jiwa-page svg g.note").first().waitFor({ state: "visible", timeout: 10_000 });

      await page.locator(".jiwa-sheet").focus();
      await page.keyboard.press("\\");
      const dock = page.locator(".jiwa-rehearse-dock");
      await dock.waitFor({ state: "visible", timeout: 5_000 });

      // Spotlight Alto via keyboard '2' -> 0 Verovio re-renders + chromatic active voice
      await page.keyboard.press("2");
      const spotStaff = await page.locator(".jiwa-sheet").getAttribute("data-spotlight-staff");
      if (spotStaff !== "2") throw new Error(`expected data-spotlight-staff=2, got ${spotStaff}`);
      const activeVoice = await dock.getAttribute("data-active-voice");
      if (activeVoice !== "alto") throw new Error(`expected dock data-active-voice='alto', got '${activeVoice}'`);
      const vRenders = await page.evaluate(() => window.__jiwaMetrics?.verovioRendersOnSpotlight ?? -1);
      if (vRenders !== 0) throw new Error(`expected 0 Verovio re-renders on Spotlight, got ${vRenders}`);

      // Touch-friendly Loop Range Stepper -> set tight 1-bar loop (Bar 1 to 1) & verify rep badge increments
      await page.getByTestId("loop-popover-trigger").click();
      await page.getByTestId("loop-end-dec").waitFor({ state: "visible", timeout: 3_000 });
      for (let i = 0; i < 16; i++) {
        const endTxt = (await page.getByTestId("loop-end-val").innerText()).trim();
        if (endTxt === "1") break;
        await page.getByTestId("loop-end-dec").click();
      }
      await page.locator(".jiwa-loop-bracket").first().waitFor({ state: "visible", timeout: 3_000 });

      // Play at 100%+ briefly to observe active-bar glow, beat-snapped playhead, and loop rep counter >= x2
      await page.locator(".jiwa-sheet").focus();
      await page.keyboard.press("Space");
      await page.locator(".jiwa-active-bar-glow").first().waitFor({ state: "visible", timeout: 5_000 });
      await page.waitForFunction(() => {
        const el = document.querySelector(".jiwa-playhead");
        if (!el) return false;
        const vis = el.getAttribute("visibility") ?? getComputedStyle(el).visibility;
        if (vis !== "visible") return false;
        const y1 = Number(el.getAttribute("y1") ?? 0);
        const y2 = Number(el.getAttribute("y2") ?? 0);
        const rect = el.getBoundingClientRect();
        return Math.abs(y2 - y1) > 0 || rect.height > 0;
      }, { timeout: 5_000 });
      // Wait up to 4.5s for 1-bar loop at 96 BPM (~2.5s) to wrap once
      let repHit = false;
      for (let i = 0; i < 25; i++) {
        const repTxt = (await page.getByTestId("loop-rep-badge").innerText().catch(() => "")).trim();
        const m = repTxt.match(/(\d+)/);
        if (m && Number(m[1]) >= 2) { repHit = true; break; }
        await page.waitForTimeout(200);
      }
      await page.keyboard.press("Space");
      if (!repHit) throw new Error("loop-rep-badge did not increment to >= 2 across a 1-bar loop wrap");

      // 8-Voice Divisi SSAATTBB preset check
      await page.goto(`${origin}/?audio=synth&preset=ssaattbb-choir`, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.locator(".jiwa-page svg g.staff").first().waitFor({ state: "visible", timeout: 12_000 });
      const staffCount = await page.locator(".jiwa-page svg g.staff").count();
      if (staffCount < 8) throw new Error(`expected >=8 staves in ssaattbb-choir, got ${staffCount}`);

      await page.locator(".jiwa-sheet").focus();
      await page.keyboard.press("\\");
      await dock.waitFor({ state: "visible", timeout: 5_000 });
      await page.keyboard.press("6");
      if ((await page.locator(".jiwa-sheet").getAttribute("data-spotlight-staff")) !== "6") {
        throw new Error("key '6' did not spotlight staff 6 (T2) in 8-voice divisi");
      }
      await page.keyboard.press("8");
      if ((await page.locator(".jiwa-sheet").getAttribute("data-spotlight-staff")) !== "8") {
        throw new Error("key '8' did not spotlight staff 8 (B2) in 8-voice divisi");
      }
      const op1 = await page.locator('.jiwa-sheet g.staff[data-n="1"]').first().evaluate(el => Number(getComputedStyle(el).opacity));
      const op8 = await page.locator('.jiwa-sheet g.staff[data-n="8"]').first().evaluate(el => Number(getComputedStyle(el).opacity));
      if (!(op1 < 0.5 && op8 > 0.9)) {
        throw new Error(`expected staff 8 lit (1) & staff 1 dimmed (<0.5), got op1=${op1}, op8=${op8}`);
      }
      if (errs.length > 0) throw new Error(errs[0]);
      result.c9Ok = true;
    } catch (e) {
      result.c9Err = String(e && e.message ? e.message : e);
    } finally {
      await context.close();
    }
  }

  // CHECK 10: Mobile 390x844 No-Overflow + Stage Popover + Share Sheet (SATB + SSAATTBB divisi links)
  {
    const { context, page, errs } = await createOfflinePage(browser, { width: 390, height: 844 });
    try {
      await page.goto(`${origin}/?audio=synth&preset=satb-choir`, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.locator(".jiwa-sheet").waitFor({ state: "visible", timeout: 10_000 });
      await page.locator(".jiwa-sheet").focus();
      await page.keyboard.press("\\");
      const dock = page.locator(".jiwa-rehearse-dock");
      await dock.waitFor({ state: "visible", timeout: 5_000 });

      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (overflow > 1) throw new Error(`mobile 390px horizontal overflow: ${overflow}px`);

      const tapBtns = dock.locator(".jiwa-mobile-tap:visible");
      const tapCount = await tapBtns.count();
      if (tapCount < 4) throw new Error(`expected >=4 visible mobile tap buttons, got ${tapCount}`);
      for (let i = 0; i < tapCount; i++) {
        const box = await tapBtns.nth(i).boundingBox();
        if (!box || box.width < 43.5 || box.height < 43.5) {
          throw new Error(`mobile tap target #${i} too small: ${JSON.stringify(box)}`);
        }
      }

      // Open interactive 2D Choir Stage popover on mobile
      await page.getByTestId("mobile-stage-toggle").click({ timeout: 4_000 });
      const stagePop = page.getByTestId("mobile-stage-popover");
      await stagePop.waitFor({ state: "visible", timeout: 3_000 });
      const bubbleCount = await stagePop.locator(".jiwa-stage-node").count();
      if (bubbleCount < 4) throw new Error(`expected >=4 stage bubbles on mobile, got ${bubbleCount}`);

      // Share Sheet: verify SATB Alto link & SSAATTBB T2 divisi link round-trip without colliding with T1
      await page.goto(`${origin}/?audio=synth&preset=ssaattbb-choir`, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.locator(".jiwa-page svg g.staff").first().waitFor({ state: "visible", timeout: 12_000 });
      await page.getByTestId("share-trigger").click({ timeout: 4_000 });
      await page.getByTestId("share-sheet").waitFor({ state: "visible", timeout: 3_000 });
      await page.getByTestId("share-copy-full").waitFor({ state: "visible", timeout: 3_000 });
      await page.getByTestId("share-copy-part-t2").click({ timeout: 4_000 });
      const t2Link = (await page.getByTestId("share-last-link").getAttribute("data-url") || await page.getByTestId("share-last-link").innerText()).trim();
      const hashIdx = t2Link.indexOf("#s=");
      if (hashIdx < 0) throw new Error(`share-copy-part-t2 did not produce #s= link: '${t2Link}'`);
      const t2Hash = t2Link.slice(hashIdx);

      await page.goto(`${origin}/?audio=synth${t2Hash}`, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.locator(".jiwa-rehearse-dock").waitFor({ state: "visible", timeout: 10_000 });
      const hydratedStaff = await page.locator(".jiwa-sheet").getAttribute("data-spotlight-staff");
      if (hydratedStaff !== "6") {
        throw new Error(`T2 divisi link expected data-spotlight-staff=6, got '${hydratedStaff}'`);
      }
      if (errs.length > 0) throw new Error(errs[0]);
      result.c10Ok = true;
    } catch (e) {
      result.c10Err = String(e && e.message ? e.message : e);
    } finally {
      await context.close();
    }
  }

  // CHECK 11: Client-Side Offline Voice-Part WAV Stem Export + Real Part Isolation Proof
  {
    const { context, page, errs } = await createOfflinePage(browser, { width: 1440, height: 900 });
    try {
      await page.goto(`${origin}/?audio=synth`, { waitUntil: "domcontentloaded", timeout: 15_000 });
      await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
      await page.locator(".jiwa-page svg g.note").first().waitFor({ state: "visible", timeout: 10_000 });

      // Set a 2-bar loop (Bars 1-2) for fast deterministic WAV verification
      await page.locator(".jiwa-sheet").focus();
      await page.keyboard.press("\\");
      await page.getByTestId("loop-popover-trigger").click({ timeout: 4_000 });
      for (let i = 0; i < 16; i++) {
        const endTxt = (await page.getByTestId("loop-end-val").innerText()).trim();
        if (endTxt === "2") break;
        await page.getByTestId("loop-end-dec").click({ timeout: 4_000 });
      }
      await page.getByTestId("share-trigger").click({ timeout: 4_000 });
      await page.getByTestId("share-sheet").waitFor({ state: "visible", timeout: 3_000 });

      async function downloadWav(testId) {
        const dlPromise = page.waitForEvent("download", { timeout: 25_000 });
        dlPromise.catch(() => null);
        await page.getByTestId(testId).click({ timeout: 4_000 });
        const dl = await dlPromise;
        const fp = await dl.path();
        if (!fp) throw new Error(`download path unavailable for ${testId}`);
        return parseWav16(fs.readFileSync(fp));
      }

      const fullWav = await downloadWav("export-stem-full");
      const sopWav = await downloadWav("export-stem-part-soprano");
      const bassWav = await downloadWav("export-stem-part-bass");

      for (const [name, w] of [["full", fullWav], ["soprano", sopWav], ["bass", bassWav]]) {
        if (!(w.durationSec > 1.0 && w.durationSec < 20.0)) {
          throw new Error(`${name} WAV unexpected duration ${w.durationSec.toFixed(2)}s`);
        }
        if (!(w.rms > 0.003)) {
          throw new Error(`${name} WAV appears silent (rms=${w.rms.toFixed(5)})`);
        }
      }

      // Prove Soprano isolated stem != Bass isolated stem (real part separation, not cloned buffer)
      const n = Math.min(sopWav.samples.length, bassWav.samples.length);
      let diffSq = 0;
      for (let i = 0; i < n; i++) {
        const d = sopWav.samples[i] - bassWav.samples[i];
        diffSq += d * d;
      }
      const diffRms = Math.sqrt(diffSq / Math.max(1, n));
      if (!(diffRms > 0.005)) {
        throw new Error(`soprano vs bass stems not meaningfully isolated (diffRms=${diffRms.toFixed(5)})`);
      }

      if (errs.length > 0) throw new Error(errs[0]);
      result.c11Ok = true;
    } catch (e) {
      result.c11Err = String(e && e.message ? e.message : e);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  server.close();
}

console.log(JSON.stringify(result));
"""
    pw = subprocess.run(
        ["node", "--input-type=module", "-e", pw_script, "--", repo_root, dist_dir],
        capture_output=True,
        timeout=120,
    )
    if pw.returncode != 0:
        err = short_err(pw.stderr, f"playwright exit {pw.returncode}")
        for cid in e2e_ids:
            fail(cid, err)
        return

    try:
        res = json.loads(pw.stdout.decode("utf-8", errors="replace").strip().splitlines()[-1])
    except Exception as exc:
        for cid in e2e_ids:
            fail(cid, f"invalid playwright JSON: {exc}")
        return

    mapping = [
        ("check:e2e-asymmetric-first-run-hero", "c7Ok", "c7Err"),
        ("check:e2e-studio-moods-and-rehearse-copy", "c8Ok", "c8Err"),
        ("check:e2e-playful-rehearsal-beat-click-and-8voice", "c9Ok", "c9Err"),
        ("check:e2e-mobile-390-stage-and-share-sheet", "c10Ok", "c10Err"),
        ("check:e2e-offline-wav-stem-export", "c11Ok", "c11Err"),
    ]
    for cid, ok_k, err_k in mapping:
        if res.get(ok_k):
            passed_checks.add(cid)
        else:
            fail(cid, res.get(err_k) or "failed")


check_1_go_core_and_wasm()
check_2_ssaattbb_divisi_core()
check_3_web_typecheck_and_tests()
check_4_design_tokens_and_offline_fonts()
check_5_beat_click_playhead_contract()
check_6_stem_exporter_contracts()
check_7_to_11_playwright_e2e()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

# Emit metric first so truncation at bizwf's 4 KB excerpt cap never hides it.
print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"CHORAL_WEDGE_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

buf = ""
for line in failures:
    if len(buf) + len(line) + 1 > 3400:
        print(f"... ({len(failures)} total failures; truncated)")
        break
    print(line)
    buf += line + "\n"

sys.exit(0 if threshold_ok else 1)
EOF
