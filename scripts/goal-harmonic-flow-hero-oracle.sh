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
    "check:deboxed-hero-and-voice-flow-svg",
    "check:pure-css-flow-animation-and-reduced-motion",
    "check:ports-ontology-and-bundle-budget",
    "check:e2e-harmonic-voice-flow-desktop-and-mobile",
    "check:e2e-live-audition-and-spotlight-interaction",
    "check:e2e-reduced-motion-and-existing-studio-home-oracle",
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
editor_css = read_text("web/src/styles/editor.css")
e2e_spec = read_text("web/e2e/studio-home-landing.spec.ts")
ports_txt = read_text("web/src/editor/domain/ports.ts")
pkg_json = read_text("web/package.json")

results = {}

# 1. check:deboxed-hero-and-voice-flow-svg
c1_missing = []
for tok in [
    "hero-voice-flow-svg",
    "jiwa-flow-conduit",
    "jiwa-flow-pulse",
    "jiwa-flow-staff",
    "jiwa-flow-playhead",
    "data-playing",
    "data-spotlight",
]:
    if tok not in empty_view:
        c1_missing.append(f"emptyPresetView.ts missing {tok}")
if not re.search(r"M\s*[\d.]+\s+[\d.]+\s+C\s*[\d.]+", empty_view) and "C " not in empty_view and "C${" not in empty_view:
    c1_missing.append("emptyPresetView.ts missing cubic Bezier path construction")
if "toggleVoice" not in empty_view:
    c1_missing.append("emptyPresetView.ts missing interactive toggleVoice binding")
results[CHECK_IDS[0]] = (len(c1_missing) == 0, "; ".join(c1_missing) or "de-boxed voice-flow SVG stage & bindings present")

# 2. check:pure-css-flow-animation-and-reduced-motion
c2_missing = []
for tok in [
    ".jiwa-flow-conduit",
    ".jiwa-flow-pulse",
    ".jiwa-flow-playhead",
    ".jiwa-flow-ripple",
    "@keyframes",
    "data-spotlight",
]:
    if tok not in editor_css:
        c2_missing.append(f"editor.css missing {tok}")
rm_match = re.search(r"@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([\s\S]*?)\n\}", editor_css)
if not rm_match or "jiwa-flow-" not in rm_match.group(1):
    c2_missing.append("editor.css missing .jiwa-flow-* rules inside @media (prefers-reduced-motion: reduce)")
if re.search(r'"three"|"@react-three|"pixi|"lottie|"gsap', pkg_json, re.IGNORECASE):
    c2_missing.append("forbidden heavy animation library added to web/package.json")
results[CHECK_IDS[1]] = (len(c2_missing) == 0, "; ".join(c2_missing) or "pure CSS flow keyframes, spotlight dimming & reduced-motion guard present")

# 3. check:ports-ontology-and-bundle-budget
c3_errs = []
ports_ifaces = len(re.findall(r"^\s*export\s+interface\s+", ports_txt, re.MULTILINE))
if ports_ifaces != EXPECTED_PORTS_INTERFACES:
    c3_errs.append(f"ports.ts has {ports_ifaces} interfaces (expected {EXPECTED_PORTS_INTERFACES})")
rc_go, _, err_go = run_cmd(["go", "test", "-race", "-count=1", "./pkg/core/..."])
if rc_go != 0:
    c3_errs.append(f"go test failed: {err_go.strip()[:120]}")
rc_ts, _, err_ts = run_cmd(["npm", "--prefix", "web", "run", "typecheck"])
if rc_ts != 0:
    c3_errs.append(f"typecheck failed: {err_ts.strip()[:120]}")
rc_vt, _, err_vt = run_cmd(["npm", "--prefix", "web", "run", "test"])
if rc_vt != 0:
    c3_errs.append(f"vitest failed: {err_vt.strip()[:120]}")
rc_bd, _, err_bd = run_cmd(["npm", "--prefix", "web", "run", "build"])
if rc_bd != 0:
    c3_errs.append(f"vite build failed: {err_bd.strip()[:120]}")
else:
    chunks = glob.glob(os.path.join(repo_root, "web/dist/assets/*.js"))
    entries = glob.glob(os.path.join(repo_root, "web/dist/assets/index-*.js"))
    if len(chunks) < 4:
        c3_errs.append(f"expected >= 4 JS chunks, got {len(chunks)}")
    if not entries:
        c3_errs.append("missing web/dist/assets/index-*.js")
    else:
        raw_bytes = open(entries[0], "rb").read()
        gz_bytes = gzip.compress(raw_bytes, compresslevel=9)
        if len(raw_bytes) > MAX_ENTRY_JS_RAW_BYTES:
            c3_errs.append(f"entry JS raw {len(raw_bytes)} > {MAX_ENTRY_JS_RAW_BYTES}")
        if len(gz_bytes) > MAX_ENTRY_JS_GZ_BYTES:
            c3_errs.append(f"entry JS gz {len(gz_bytes)} > {MAX_ENTRY_JS_GZ_BYTES}")
results[CHECK_IDS[2]] = (len(c3_errs) == 0, "; ".join(c3_errs) or "ports.ts (15), Go core, TS, Vitest & Vite bundle budgets green")

# 4. check:e2e-harmonic-voice-flow-desktop-and-mobile
c4_missing = [tok for tok in ["hero-voice-flow-svg", "jiwa-flow-conduit", "jiwa-flow-staff"] if tok not in e2e_spec]
results[CHECK_IDS[3]] = (
    len(c4_missing) == 0,
    ("studio-home-landing.spec.ts missing assertions for: " + ", ".join(c4_missing)) if c4_missing else "desktop & mobile voice-flow geometry assertions present",
)

# 5. check:e2e-live-audition-and-spotlight-interaction
c5_missing = [tok for tok in ["data-playing", "data-spotlight", "animationName"] if tok not in e2e_spec]
results[CHECK_IDS[4]] = (
    len(c5_missing) == 0,
    ("studio-home-landing.spec.ts missing live play/spotlight assertions for: " + ", ".join(c5_missing)) if c5_missing else "live audition animation & spotlight opacity assertions present",
)

# 6. check:e2e-reduced-motion-and-existing-studio-home-oracle
c6_errs = []
if "reducedMotion" not in e2e_spec:
    c6_errs.append("studio-home-landing.spec.ts missing reducedMotion emulation check")
if not c6_errs and not c4_missing and not c5_missing:
    rc_e2e, out_e2e, err_e2e = run_cmd(
        ["npx", "playwright", "test", "e2e/studio-home-landing.spec.ts"],
        cwd=os.path.join(repo_root, "web"),
        timeout=180,
    )
    if rc_e2e != 0:
        lines = (err_e2e or out_e2e).strip().splitlines()
        c6_errs.append(lines[-1][:160] if lines else "playwright studio-home-landing failed")
    elif os.path.isfile(os.path.join(repo_root, "scripts/goal-studio-home-oracle.sh")):
        rc_sh, _, err_sh = run_cmd(["./scripts/goal-studio-home-oracle.sh"], timeout=180)
        if rc_sh != 0:
            c6_errs.append(f"goal-studio-home-oracle.sh regressed: {err_sh.strip()[:120]}")
results[CHECK_IDS[5]] = (len(c6_errs) == 0, "; ".join(c6_errs) or "reduced-motion E2E & studio-home oracle passed")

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
