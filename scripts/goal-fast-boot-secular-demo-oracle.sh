#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

CLI="$WORK_DIR/jiwa-cli"
WASM="$WORK_DIR/jiwa-core.wasm"

CLI_BUILD_ERR=""
if ! go build -o "$CLI" ./cmd/jiwa-cli 2>"$WORK_DIR/cli-build.err"; then
  CLI_BUILD_ERR="$(head -n 3 "$WORK_DIR/cli-build.err" | tr '\n' ' ')"
fi

python3 - "$CLI" "$WASM" "$REPO_ROOT" "$CLI_BUILD_ERR" <<'EOF'
import gzip
import json
import os
import re
import shutil
import subprocess
import sys

cli_path, wasm_path, repo_root, cli_build_err = sys.argv[1:5]

MAX_WASM_GZIP_BYTES = 2_621_440  # 2.5 MB
MAX_ENTRY_JS_RAW_BYTES = 163_840  # 160 KB raw
MAX_ENTRY_JS_GZ_BYTES = 61_440    # 60 KB gzipped

CHECK_IDS = [
    "check:go-core-zero-regression",
    "check:secular-ode-to-joy-demo-asset",
    "check:entry-js-bundle-budget-and-code-splitting",
    "check:wasm-cache-and-progressive-boot",
    "check:web-typecheck-and-unit-tests",
    "check:e2e-auto-loaded-secular-demo-and-lazy-chunks",
    "check:e2e-dual-viewport-desktop-and-mobile-parity",
]

passed_checks = set()
failures = []


def fail(check_id: str, msg: str) -> None:
    failures.append(f"FAIL {check_id}: {msg}")


def run(cmd, cwd=repo_root, env=None, timeout=180):
    return subprocess.run(
        cmd,
        cwd=cwd,
        env=env,
        text=True,
        capture_output=True,
        timeout=timeout,
    )


def check_1_go_core():
    cid = "check:go-core-zero-regression"
    res = run(["go", "test", "-race", "-count=1", "./pkg/core/..."])
    if res.returncode != 0:
        fail(cid, f"go test ./pkg/core/... failed: {(res.stderr or res.stdout).strip()[:220]}")
        return

    env = dict(os.environ, GOOS="js", GOARCH="wasm")
    w = run(["go", "build", "-ldflags=-s -w", "-o", wasm_path, "./cmd/jiwa-wasm"], env=env)
    if w.returncode != 0:
        fail(cid, f"wasm build failed: {w.stderr.strip()[:220]}")
        return

    with open(wasm_path, "rb") as fh:
        gz_len = len(gzip.compress(fh.read(), compresslevel=9))
    if gz_len > MAX_WASM_GZIP_BYTES:
        fail(cid, f"wasm gzip size {gz_len} exceeds {MAX_WASM_GZIP_BYTES}")
        return

    pub_wasm = os.path.join(repo_root, "web", "public", "jiwa-core.wasm")
    if os.path.isdir(os.path.dirname(pub_wasm)):
        shutil.copy2(wasm_path, pub_wasm)

    passed_checks.add(cid)


def check_2_secular_demo():
    cid = "check:secular-ode-to-joy-demo-asset"
    demo_path = os.path.join(repo_root, "web", "public", "demos", "ode-to-joy.jiwa.json")
    if not os.path.isfile(demo_path):
        fail(cid, "missing web/public/demos/ode-to-joy.jiwa.json")
        return

    try:
        with open(demo_path, encoding="utf-8") as fh:
            score = json.load(fh)
    except Exception as exc:
        fail(cid, f"invalid ode-to-joy.jiwa.json: {exc}")
        return

    meta = score.get("metadata", {})
    title = str(meta.get("title", ""))
    composer = str(meta.get("composer", ""))
    measures = score.get("measureMap", [])
    parts = score.get("parts", [])

    if "ode to joy" not in title.lower():
        fail(cid, f"expected title containing 'Ode to Joy', got {title!r}")
        return
    if "beethoven" not in composer.lower():
        fail(cid, f"expected composer containing 'Beethoven', got {composer!r}")
        return
    if len(measures) < 16:
        fail(cid, f"expected >= 16 full measures in Ode to Joy demo, got {len(measures)}")
        return
    if len(parts) < 4:
        fail(cid, f"expected >= 4 SATB parts in Ode to Joy demo, got {len(parts)}")
        return

    if cli_build_err:
        fail(cid, f"jiwa-cli build failed: {cli_build_err}")
        return

    val = run([cli_path, "validate", demo_path])
    if val.returncode != 0:
        fail(cid, f"jiwa-cli validate failed: {(val.stderr or val.stdout).strip()[:220]}")
        return

    lnt = run([cli_path, "lint", "--pack", "choral", demo_path])
    if lnt.returncode != 0:
        fail(cid, f"jiwa-cli lint failed: {(lnt.stderr or lnt.stdout).strip()[:220]}")
        return
    try:
        diags = json.loads(lnt.stdout)
    except Exception as exc:
        fail(cid, f"invalid lint JSON output: {exc}")
        return
    if isinstance(diags, list) and len(diags) > 0:
        fail(cid, f"Ode to Joy demo must pass choral lint with 0 diagnostics, got {len(diags)}")
        return

    passed_checks.add(cid)


def check_3_bundle_budget():
    cid = "check:entry-js-bundle-budget-and-code-splitting"
    bld = run(["npm", "--prefix", "web", "run", "build"])
    if bld.returncode != 0:
        fail(cid, f"npm run build failed: {(bld.stderr or bld.stdout).strip()[:240]}")
        return

    assets_dir = os.path.join(repo_root, "web", "dist", "assets")
    if not os.path.isdir(assets_dir):
        fail(cid, "missing web/dist/assets after build")
        return

    js_files = sorted(f for f in os.listdir(assets_dir) if f.endswith(".js"))
    entry_candidates = [f for f in js_files if f.startswith("index-")]
    if not entry_candidates:
        fail(cid, f"no index-*.js entry chunk found in web/dist/assets ({js_files})")
        return

    entry_path = os.path.join(assets_dir, entry_candidates[0])
    with open(entry_path, "rb") as fh:
        raw_bytes = fh.read()
    gz_bytes = len(gzip.compress(raw_bytes, compresslevel=9))

    if len(raw_bytes) > MAX_ENTRY_JS_RAW_BYTES:
        fail(cid, f"entry chunk {entry_candidates[0]} is {len(raw_bytes)} B raw (budget <= {MAX_ENTRY_JS_RAW_BYTES} B)")
        return
    if gz_bytes > MAX_ENTRY_JS_GZ_BYTES:
        fail(cid, f"entry chunk {entry_candidates[0]} is {gz_bytes} B gzip (budget <= {MAX_ENTRY_JS_GZ_BYTES} B)")
        return
    if len(js_files) < 4:
        fail(cid, f"expected >= 4 split JS chunks in web/dist/assets, got {len(js_files)}: {js_files}")
        return

    text = raw_bytes.decode("utf-8", errors="ignore")
    if "Abide With Me" in text and "W. H. Monk" in text:
        fail(cid, "legacy demoAbideWithMe.json must not be statically inlined in entry chunk")
        return

    passed_checks.add(cid)


def check_4_wasm_cache():
    cid = "check:wasm-cache-and-progressive-boot"
    sw_path = os.path.join(repo_root, "web", "public", "sw.js")
    cache_mod = os.path.join(repo_root, "web", "src", "core-client", "assetCache.ts")
    if not os.path.isfile(sw_path) and not os.path.isfile(cache_mod):
        fail(cid, "missing immutable WASM/Verovio repeat-visit cache (web/public/sw.js or web/src/core-client/assetCache.ts)")
        return

    src_blob = ""
    for p in (sw_path, cache_mod):
        if os.path.isfile(p):
            with open(p, encoding="utf-8") as fh:
                src_blob += fh.read() + "\n"

    if "caches" not in src_blob or "jiwa-core.wasm" not in src_blob:
        fail(cid, "asset cache / service worker must cache hashed jiwa-core.wasm via Cache API")
        return

    passed_checks.add(cid)


def check_5_web_tests():
    cid = "check:web-typecheck-and-unit-tests"
    tc = run(["npm", "--prefix", "web", "run", "typecheck"])
    if tc.returncode != 0:
        fail(cid, f"typecheck failed: {(tc.stderr or tc.stdout).strip()[:240]}")
        return
    ut = run(["npm", "--prefix", "web", "run", "test"])
    if ut.returncode != 0:
        fail(cid, f"unit tests failed: {(ut.stderr or ut.stdout).strip()[:240]}")
        return
    passed_checks.add(cid)


def check_6_and_7_e2e():
    c6 = "check:e2e-auto-loaded-secular-demo-and-lazy-chunks"
    c7 = "check:e2e-dual-viewport-desktop-and-mobile-parity"
    spec_path = os.path.join(repo_root, "web", "e2e", "fast-boot-and-secular-demo.spec.ts")
    if not os.path.isfile(spec_path):
        fail(c6, "missing web/e2e/fast-boot-and-secular-demo.spec.ts")
        fail(c7, "missing web/e2e/fast-boot-and-secular-demo.spec.ts")
        return

    pw = run(
        ["npx", "playwright", "test", "e2e/fast-boot-and-secular-demo.spec.ts", "--reporter=list"],
        cwd=os.path.join(repo_root, "web"),
        timeout=180,
    )
    if pw.returncode != 0:
        err = (pw.stderr or pw.stdout).strip()[-280:]
        fail(c6, f"playwright e2e failed: {err}")
        fail(c7, f"playwright e2e failed: {err}")
        return

    passed_checks.add(c6)
    passed_checks.add(c7)


check_1_go_core()
check_2_secular_demo()
check_3_bundle_budget()
check_4_wasm_cache()
check_5_web_tests()
check_6_and_7_e2e()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"FAST_BOOT_SECULAR_DEMO_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

for line in failures:
    print(line)

sys.exit(0 if threshold_ok else 1)
EOF
