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
    "check:musical-dynamic-gain-and-headroom",
    "check:pluggable-sound-engine-registry",
    "check:lazy-soundbank-loader-and-cache",
    "check:cc0-acoustic-engine-adapter",
    "check:soundfont-sf2-sf3-and-local-drop",
    "check:ui-sound-engine-switcher-and-dropzone",
    "check:bundle-budget-ontology-and-tests",
    "check:e2e-pluggable-sound-engines-and-fallback",
]


def read_text(rel_path):
    full = os.path.join(repo_root, rel_path)
    if not os.path.isfile(full):
        return ""
    with open(full, "r", encoding="utf-8", errors="replace") as f:
        return f.read()


def collect_ts_sources(rel_dir):
    base = os.path.join(repo_root, rel_dir)
    out = {}
    if not os.path.isdir(base):
        return out
    for root, _, files in os.walk(base):
        for fn in files:
            if fn.endswith(".ts") and not fn.endswith(".d.ts"):
                full = os.path.join(root, fn)
                rel = os.path.relpath(full, repo_root)
                out[rel] = read_text(rel)
    return out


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


playback_files = collect_ts_sources("web/src/playback")
editor_files = collect_ts_sources("web/src/editor")
all_playback_non_test = "\n".join(
    txt for path, txt in playback_files.items() if ".test." not in path and "__tests__" not in path
)
all_playback_tests = "\n".join(
    txt for path, txt in playback_files.items() if ".test." in path or "__tests__" in path
)
all_editor_non_test = "\n".join(
    txt for path, txt in editor_files.items() if ".test." not in path and "__tests__" not in path
)

results = {}

# 1. check:musical-dynamic-gain-and-headroom
expr_txt = read_text("web/src/playback/core/studioExpression.ts")
bus_txt = read_text("web/src/playback/adapters/partMixBus.ts")
hyb_txt = read_text("web/src/playback/adapters/hybridVoiceRenderer.ts")
syn_txt = read_text("web/src/playback/adapters/synthFallbackVoice.ts")
stem_txt = read_text("web/src/playback/core/stemExporter.ts")
c1_missing = []
if "export function velocityToMusicalGain" not in expr_txt:
    c1_missing.append("studioExpression.ts missing velocityToMusicalGain")
if "export function velocityToBrightnessScale" not in expr_txt:
    c1_missing.append("studioExpression.ts missing velocityToBrightnessScale")
if "0.42" not in bus_txt or "threshold" not in bus_txt or "ratio" not in bus_txt or "threshold.value = -12" in bus_txt:
    c1_missing.append("partMixBus.ts missing 0.42 headroom trim / -2dB safety limiter")
for label, txt in [("hybridVoiceRenderer", hyb_txt), ("synthFallbackVoice", syn_txt), ("stemExporter", stem_txt)]:
    if "velocityToMusicalGain" not in txt:
        c1_missing.append(f"{label} does not call velocityToMusicalGain")
results[CHECK_IDS[0]] = (len(c1_missing) == 0, "; ".join(c1_missing) or "exponential dynamic gain & safety limiter wired")

# 2. check:pluggable-sound-engine-registry
ports_txt = read_text("web/src/editor/domain/ports.ts")
ports_ifaces = len(re.findall(r"^\s*export\s+interface\s+", ports_txt, re.MULTILINE))
main_txt = read_text("web/src/main.ts")
c2_missing = []
if ports_ifaces != EXPECTED_PORTS_INTERFACES:
    c2_missing.append(f"ports.ts has {ports_ifaces} interfaces (expected {EXPECTED_PORTS_INTERFACES})")
for mode_id in ["fast-offline", "studio-samples", "cc0-acoustic", "soundfont"]:
    if f'"{mode_id}"' not in all_playback_non_test and f"'{mode_id}'" not in all_playback_non_test:
        c2_missing.append(f"playback missing engine id {mode_id}")
if not re.search(r"interface\s+SoundEngine\w*|type\s+SoundEngine\w*", all_playback_non_test):
    c2_missing.append("playback missing SoundEngine plugin/registry contract")
if not re.search(r"\bimport\s*\(", all_playback_non_test):
    c2_missing.append("playback missing dynamic import() for lazy engines")
if re.search(r"soundfont|cc0Acoustic|cc0-acoustic", main_txt, re.IGNORECASE):
    c2_missing.append("main.ts eagerly references cc0/soundfont adapter")
results[CHECK_IDS[1]] = (len(c2_missing) == 0, "; ".join(c2_missing) or "pluggable lazy engine registry & 15-interface ports.ts")

# 3. check:lazy-soundbank-loader-and-cache
c3_missing = []
if "jiwa-soundbanks" not in all_playback_non_test:
    c3_missing.append("missing default jiwa-soundbanks base URL")
if "caches.open" not in all_playback_non_test and "CacheStorage" not in all_playback_non_test:
    c3_missing.append("missing Cache API soundbank persistence")
if not re.search(r"onProgress|progress", all_playback_non_test, re.IGNORECASE):
    c3_missing.append("missing download progress reporting")
if not re.search(r"manifest", all_playback_non_test, re.IGNORECASE):
    c3_missing.append("missing manifest loader/validator")
results[CHECK_IDS[2]] = (len(c3_missing) == 0, "; ".join(c3_missing) or "lazy manifest loader, progress, and Cache API wired")

# 4. check:cc0-acoustic-engine-adapter
c4_missing = []
cc0_src = any("cc0" in p.lower() and ".test." not in p and "__tests__" not in p for p in playback_files)
cc0_test = any("cc0" in p.lower() and (".test." in p or "__tests__" in p) for p in playback_files) or ("cc0-acoustic" in all_playback_tests)
if not cc0_src:
    c4_missing.append("missing dedicated cc0 acoustic adapter module under web/src/playback/")
if not cc0_test:
    c4_missing.append("missing Vitest coverage for cc0-acoustic engine")
results[CHECK_IDS[3]] = (len(c4_missing) == 0, "; ".join(c4_missing) or "cc0-acoustic adapter & unit tests present")

# 5. check:soundfont-sf2-sf3-and-local-drop
c5_missing = []
sf_src = any("soundfont" in p.lower() and ".test." not in p and "__tests__" not in p for p in playback_files)
sf_test = any("soundfont" in p.lower() and (".test." in p or "__tests__" in p) for p in playback_files) or ("soundfont" in all_playback_tests)
if not sf_src:
    c5_missing.append("missing dedicated soundfont adapter module under web/src/playback/")
if not sf_test:
    c5_missing.append("missing Vitest coverage for soundfont adapter")
if not re.search(r"\.sf2|\.sf3|sf2|sf3", all_playback_non_test, re.IGNORECASE):
    c5_missing.append("missing .sf2/.sf3 support in playback")
if not re.search(r"indexedDB|ArrayBuffer|localSoundFont|loadLocal", all_playback_non_test, re.IGNORECASE):
    c5_missing.append("missing local SoundFont file/buffer ingestion")
results[CHECK_IDS[4]] = (len(c5_missing) == 0, "; ".join(c5_missing) or "soundfont SF2/SF3 + local file ingestion & tests present")

# 6. check:ui-sound-engine-switcher-and-dropzone
required_testids = [
    "sound-engine-mode-fast-offline",
    "sound-engine-mode-studio-samples",
    "sound-engine-mode-cc0-acoustic",
    "sound-engine-mode-soundfont",
    "soundfont-local-file-input",
    "soundbank-status",
]
c6_missing = [tid for tid in required_testids if tid not in all_editor_non_test]
results[CHECK_IDS[5]] = (len(c6_missing) == 0, ("missing UI testids: " + ", ".join(c6_missing)) if c6_missing else "all 6 sound engine UI hooks wired")

# 7. check:bundle-budget-ontology-and-tests
c7_errs = []
rc_go, _, err_go = run_cmd(["go", "test", "-race", "-count=1", "./pkg/core/..."])
if rc_go != 0:
    c7_errs.append(f"go test failed: {err_go.strip()[:120]}")
rc_ts, _, err_ts = run_cmd(["npm", "--prefix", "web", "run", "typecheck"])
if rc_ts != 0:
    c7_errs.append(f"typecheck failed: {err_ts.strip()[:120]}")
rc_vt, _, err_vt = run_cmd(["npm", "--prefix", "web", "run", "test"])
if rc_vt != 0:
    c7_errs.append(f"vitest failed: {err_vt.strip()[:120]}")
rc_bd, _, err_bd = run_cmd(["npm", "--prefix", "web", "run", "build"])
if rc_bd != 0:
    c7_errs.append(f"vite build failed: {err_bd.strip()[:120]}")
else:
    chunks = glob.glob(os.path.join(repo_root, "web/dist/assets/*.js"))
    entries = glob.glob(os.path.join(repo_root, "web/dist/assets/index-*.js"))
    if len(chunks) < 4:
        c7_errs.append(f"expected >= 4 JS chunks, got {len(chunks)}")
    if not entries:
        c7_errs.append("missing web/dist/assets/index-*.js")
    else:
        raw_bytes = open(entries[0], "rb").read()
        gz_bytes = gzip.compress(raw_bytes, compresslevel=9)
        if len(raw_bytes) > MAX_ENTRY_JS_RAW_BYTES:
            c7_errs.append(f"entry JS raw {len(raw_bytes)} > {MAX_ENTRY_JS_RAW_BYTES}")
        if len(gz_bytes) > MAX_ENTRY_JS_GZ_BYTES:
            c7_errs.append(f"entry JS gz {len(gz_bytes)} > {MAX_ENTRY_JS_GZ_BYTES}")
results[CHECK_IDS[6]] = (len(c7_errs) == 0, "; ".join(c7_errs) or "Go core, TS, Vitest, Vite build & bundle budgets green")

# 8. check:e2e-pluggable-sound-engines-and-fallback
e2e_spec = "web/e2e/pluggable-sound-engines.spec.ts"
if not os.path.isfile(os.path.join(repo_root, e2e_spec)):
    results[CHECK_IDS[7]] = (False, f"missing {e2e_spec}")
else:
    rc_e2e, out_e2e, err_e2e = run_cmd(
        ["npx", "playwright", "test", "e2e/pluggable-sound-engines.spec.ts"],
        cwd=os.path.join(repo_root, "web"),
        timeout=180,
    )
    if rc_e2e != 0:
        detail = (err_e2e or out_e2e).strip().splitlines()
        msg = detail[-1] if detail else "playwright failed"
        results[CHECK_IDS[7]] = (False, msg[:160])
    else:
        results[CHECK_IDS[7]] = (True, "pluggable-sound-engines.spec.ts passed")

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
