#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

python3 - "$REPO_ROOT" <<'EOF'
import glob
import gzip
import os
import re
import subprocess
import sys

repo_root = sys.argv[1]

MAX_ENTRY_JS_RAW_BYTES = 163_840  # 160 KB raw
MAX_ENTRY_JS_GZ_BYTES = 61_440    # 60 KB gzipped
EXPECTED_PORTS_INTERFACES = 15

CHECK_IDS = [
    "check:product-first-hero-copy-and-ctas",
    "check:web-audio-analyser-tap",
    "check:archival-audio-visualizer-canvas",
    "check:full-viewport-hero-layout-and-css",
    "check:ports-ontology-and-bundle-budget",
    "check:e2e-product-hero-and-get-started",
    "check:e2e-audio-viz-live-and-reduced-motion",
]


def read_text(rel_path):
    full = os.path.join(repo_root, rel_path)
    if not os.path.isfile(full):
        return ""
    with open(full, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


def run_cmd(cmd, cwd=None, timeout=180):
    try:
        proc = subprocess.run(
            cmd,
            cwd=cwd or repo_root,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        return proc.returncode, proc.stdout, proc.stderr
    except Exception as exc:
        return 1, "", str(exc)


empty_view = read_text("web/src/editor/adapters/emptyPresetView.ts")
viz_src = read_text("web/src/editor/adapters/heroAudioVisualizer.ts")
audition_ctrl = read_text("web/src/editor/adapters/heroAuditionController.ts")
mix_bus = read_text("web/src/playback/adapters/partMixBus.ts")
player_src = read_text("web/src/playback/webAudioPlayer.ts")
editor_css = read_text("web/src/styles/editor.css")
e2e_spec = read_text("web/e2e/studio-home-landing.spec.ts")
ports_txt = read_text("web/src/editor/domain/ports.ts")
pkg_json = read_text("web/package.json")

results = {}

# 1. check:product-first-hero-copy-and-ctas
c1_missing = []
if "hero-get-started-btn" not in empty_view:
    c1_missing.append("emptyPresetView.ts missing hero-get-started-btn")
if "Get Started" not in empty_view:
    c1_missing.append("emptyPresetView.ts missing Get Started label")
if "Try Ode to Joy" not in empty_view:
    c1_missing.append("emptyPresetView.ts missing Try Ode to Joy secondary CTA label")
if not re.search(r"Choral\s*&\s*ensemble\s+notation|notation.*alive\s+in\s+your\s+browser", empty_view, re.IGNORECASE):
    c1_missing.append("emptyPresetView.ts missing product-first headline copy")
if "MCP" not in empty_view or "agent" not in empty_view.lower():
    c1_missing.append("emptyPresetView.ts missing musicians + MCP agent subtitle")
if "jiwa-hero-eyebrow" in empty_view:
    c1_missing.append("emptyPresetView.ts must not render jiwa-hero-eyebrow")
results[CHECK_IDS[0]] = (len(c1_missing) == 0, "; ".join(c1_missing) or "product-first H1, subtitle, Get Started & Try Ode to Joy CTAs wired")

# 2. check:web-audio-analyser-tap
c2_missing = []
if "createAnalyser" not in mix_bus or "sampleSpectrum" not in mix_bus:
    c2_missing.append("partMixBus.ts missing passive AnalyserNode / sampleSpectrum")
if "sampleAudioFrame" not in player_src:
    c2_missing.append("webAudioPlayer.ts missing sampleAudioFrame")
if "sampleAudioFrame" not in audition_ctrl:
    c2_missing.append("heroAuditionController.ts missing optional sampleAudioFrame hook")
results[CHECK_IDS[1]] = (len(c2_missing) == 0, "; ".join(c2_missing) or "passive AnalyserNode spectrum tap wired cleanly")

# 3. check:archival-audio-visualizer-canvas
c3_missing = []
if not viz_src:
    c3_missing.append("missing web/src/editor/adapters/heroAudioVisualizer.ts")
else:
    for tok in ["data-viz-active", "prefers-reduced-motion", "requestAnimationFrame", "hidden"]:
        if tok not in viz_src:
            c3_missing.append(f"heroAudioVisualizer.ts missing {tok}")
if "hero-audio-viz" not in empty_view and "hero-audio-viz" not in viz_src:
    c3_missing.append("missing hero-audio-viz canvas testid")
if "HeroAudioVisualizer" not in empty_view and "heroAudioVisualizer" not in empty_view:
    c3_missing.append("emptyPresetView.ts does not mount HeroAudioVisualizer")
results[CHECK_IDS[2]] = (len(c3_missing) == 0, "; ".join(c3_missing) or "HeroAudioVisualizer canvas, ambient/live/reduced states & mount present")

# 4. check:full-viewport-hero-layout-and-css
c4_missing = []
for tok in ["hero-audio-viz", "jiwa-hero-cta", "min-height"]:
    if tok not in editor_css and tok.replace("hero-audio-viz", "jiwa-hero-viz") not in editor_css:
        c4_missing.append(f"editor.css missing {tok} styling")
if re.search(r'"three"|"@react-three|"pixi|"lottie|"gsap', pkg_json, re.IGNORECASE):
    c4_missing.append("forbidden heavy animation library added to web/package.json")
results[CHECK_IDS[3]] = (len(c4_missing) == 0, "; ".join(c4_missing) or "full-viewport hero & canvas CSS present with zero heavy deps")

# 5. check:ports-ontology-and-bundle-budget
c5_errs = []
ports_ifaces = len(re.findall(r"^\s*export\s+interface\s+", ports_txt, re.MULTILINE))
if ports_ifaces != EXPECTED_PORTS_INTERFACES:
    c5_errs.append(f"ports.ts has {ports_ifaces} interfaces (expected {EXPECTED_PORTS_INTERFACES})")
rc_go, _, err_go = run_cmd(["go", "test", "-race", "-count=1", "./pkg/core/..."])
if rc_go != 0:
    c5_errs.append(f"go test failed: {err_go.strip()[:120]}")
rc_ts, _, err_ts = run_cmd(["npm", "--prefix", "web", "run", "typecheck"])
if rc_ts != 0:
    c5_errs.append(f"typecheck failed: {err_ts.strip()[:120]}")
rc_vt, _, err_vt = run_cmd(["npm", "--prefix", "web", "run", "test"])
if rc_vt != 0:
    c5_errs.append(f"vitest failed: {err_vt.strip()[:120]}")
rc_bd, _, err_bd = run_cmd(["npm", "--prefix", "web", "run", "build"])
if rc_bd != 0:
    c5_errs.append(f"vite build failed: {err_bd.strip()[:120]}")
else:
    chunks = glob.glob(os.path.join(repo_root, "web/dist/assets/*.js"))
    entries = glob.glob(os.path.join(repo_root, "web/dist/assets/index-*.js"))
    if len(chunks) < 4:
        c5_errs.append(f"expected >= 4 JS chunks, got {len(chunks)}")
    if not entries:
        c5_errs.append("missing web/dist/assets/index-*.js")
    else:
        raw_bytes = open(entries[0], "rb").read()
        gz_bytes = gzip.compress(raw_bytes, compresslevel=9)
        if len(raw_bytes) > MAX_ENTRY_JS_RAW_BYTES:
            c5_errs.append(f"entry JS raw {len(raw_bytes)} > {MAX_ENTRY_JS_RAW_BYTES}")
        if len(gz_bytes) > MAX_ENTRY_JS_GZ_BYTES:
            c5_errs.append(f"entry JS gz {len(gz_bytes)} > {MAX_ENTRY_JS_GZ_BYTES}")
results[CHECK_IDS[4]] = (len(c5_errs) == 0, "; ".join(c5_errs) or "ports.ts (15), Go core, TS, Vitest & Vite bundle budgets green")

# 6. check:e2e-product-hero-and-get-started
c6_missing = [tok for tok in ["hero-get-started-btn", "Try Ode to Joy"] if tok not in e2e_spec]
results[CHECK_IDS[5]] = (
    len(c6_missing) == 0,
    ("studio-home-landing.spec.ts missing assertions for: " + ", ".join(c6_missing)) if c6_missing else "Get Started & product-first hero E2E assertions present",
)

# 7. check:e2e-audio-viz-live-and-reduced-motion
c7_errs = []
for tok in ["hero-audio-viz", "data-viz-active"]:
    if tok not in e2e_spec:
        c7_errs.append(f"studio-home-landing.spec.ts missing {tok}")
if not c7_errs and not c6_missing:
    rc_e2e, out_e2e, err_e2e = run_cmd(
        ["npx", "playwright", "test", "e2e/studio-home-landing.spec.ts"],
        cwd=os.path.join(repo_root, "web"),
        timeout=180,
    )
    if rc_e2e != 0:
        lines = (err_e2e or out_e2e).strip().splitlines()
        c7_errs.append(lines[-1][:160] if lines else "playwright studio-home-landing failed")
    else:
        for prior in ["scripts/goal-studio-home-oracle.sh", "scripts/goal-harmonic-flow-hero-oracle.sh"]:
            if os.path.isfile(os.path.join(repo_root, prior)):
                rc_p, _, err_p = run_cmd([f"./{prior}"], timeout=180)
                if rc_p != 0:
                    c7_errs.append(f"{prior} regressed: {err_p.strip()[:100]}")
results[CHECK_IDS[6]] = (len(c7_errs) == 0, "; ".join(c7_errs) or "audio-viz E2E & prior Studio Home oracles 100% green")

passed = 0
for cid in CHECK_IDS:
    ok, msg = results[cid]
    status = "PASS" if ok else "FAIL"
    if ok:
        passed += 1
    print(f"[{status}] {cid}: {msg}")

metric = (passed / len(CHECK_IDS)) * 100.0
print(f"BIZWF_ORACLE_METRIC={metric:.2f}")
sys.exit(0 if passed == len(CHECK_IDS) else 1)
EOF
