#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

WASM="$WORK_DIR/jiwa-core.wasm"

python3 - "$WASM" "$REPO_ROOT" <<'EOF'
import gzip
import os
import shutil
import subprocess
import sys

wasm_path, repo_root = sys.argv[1:3]

MAX_WASM_GZIP_BYTES = 2_621_440  # 2.5 MB
MAX_ENTRY_JS_RAW_BYTES = 163_840  # 160 KB raw
MAX_ENTRY_JS_GZ_BYTES = 61_440    # 60 KB gzipped

CHECK_IDS = [
    "check:go-core-zero-regression",
    "check:entry-js-bundle-budget-preserved",
    "check:studio-home-contracts-and-navigation",
    "check:web-typecheck-and-unit-tests",
    "check:e2e-studio-home-and-real-ode-to-joy-demo",
    "check:e2e-shared-link-bypass-and-dual-viewport-parity",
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


def check_2_bundle_budget():
    cid = "check:entry-js-bundle-budget-preserved"
    bld = run(["npm", "--prefix", "web", "run", "build"])
    if bld.returncode != 0:
        fail(cid, f"npm run build failed: {(bld.stderr or bld.stdout).strip()[:240]}")
        return

    assets_dir = os.path.join(repo_root, "web", "dist", "assets")
    js_files = sorted(f for f in os.listdir(assets_dir) if f.endswith(".js")) if os.path.isdir(assets_dir) else []
    entry_candidates = [f for f in js_files if f.startswith("index-")]
    if not entry_candidates:
        fail(cid, "no index-*.js entry chunk found in web/dist/assets")
        return

    with open(os.path.join(assets_dir, entry_candidates[0]), "rb") as fh:
        raw_bytes = fh.read()
    gz_bytes = len(gzip.compress(raw_bytes, compresslevel=9))

    if len(raw_bytes) > MAX_ENTRY_JS_RAW_BYTES:
        fail(cid, f"entry chunk {entry_candidates[0]} is {len(raw_bytes)} B raw (budget <= {MAX_ENTRY_JS_RAW_BYTES} B)")
        return
    if gz_bytes > MAX_ENTRY_JS_GZ_BYTES:
        fail(cid, f"entry chunk {entry_candidates[0]} is {gz_bytes} B gzip (budget <= {MAX_ENTRY_JS_GZ_BYTES} B)")
        return
    if len(js_files) < 4:
        fail(cid, f"expected >= 4 split JS chunks, got {len(js_files)}")
        return

    passed_checks.add(cid)


def check_3_studio_home_contracts():
    cid = "check:studio-home-contracts-and-navigation"
    hero_path = os.path.join(repo_root, "web", "src", "editor", "adapters", "emptyPresetView.ts")
    header_path = os.path.join(repo_root, "web", "src", "editor", "adapters", "chromeHeaderView.ts")
    with open(hero_path, encoding="utf-8") as fh:
        hero_src = fh.read()
    with open(header_path, encoding="utf-8") as fh:
        header_src = fh.read()

    if "Abide With Me" in hero_src or "W. H. Monk" in hero_src:
        fail(cid, "legacy hymn copy must be removed from emptyPresetView.ts in favor of Ode to Joy")
        return

    req_hero = ("studio-home", "hero-open-score-btn", "hero-play-btn", "hero-connect-agent-btn", "Ode to Joy")
    missing = [t for t in req_hero if t not in hero_src]
    if missing:
        fail(cid, f"emptyPresetView.ts missing Studio Home tokens: {', '.join(missing)}")
        return

    if "Studio Home" not in header_src:
        fail(cid, "chromeHeaderView.ts missing 'Studio Home' return navigation entry in File menu")
        return

    passed_checks.add(cid)


def check_4_web_tests():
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


def check_5_and_6_e2e():
    c5 = "check:e2e-studio-home-and-real-ode-to-joy-demo"
    c6 = "check:e2e-shared-link-bypass-and-dual-viewport-parity"
    spec_path = os.path.join(repo_root, "web", "e2e", "studio-home-landing.spec.ts")
    if not os.path.isfile(spec_path):
        fail(c5, "missing web/e2e/studio-home-landing.spec.ts")
        fail(c6, "missing web/e2e/studio-home-landing.spec.ts")
        return

    pw = run(
        ["npx", "playwright", "test", "e2e/studio-home-landing.spec.ts", "--reporter=list"],
        cwd=os.path.join(repo_root, "web"),
        timeout=180,
    )
    if pw.returncode != 0:
        err = (pw.stderr or pw.stdout).strip()[-280:]
        fail(c5, f"playwright e2e failed: {err}")
        fail(c6, f"playwright e2e failed: {err}")
        return

    passed_checks.add(c5)
    passed_checks.add(c6)


check_1_go_core()
check_2_bundle_budget()
check_3_studio_home_contracts()
check_4_web_tests()
check_5_and_6_e2e()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"STUDIO_HOME_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

for line in failures:
    print(line)

sys.exit(0 if threshold_ok else 1)
EOF
