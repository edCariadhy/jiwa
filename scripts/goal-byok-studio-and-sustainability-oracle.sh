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

CHECK_IDS = [
    "check:go-core-zero-regression",
    "check:byok-audio-render-port-and-adapters",
    "check:funding-and-oss-airgap",
    "check:web-typecheck-and-unit-tests",
    "check:e2e-byok-studio-render-ab-audition",
    "check:e2e-desktop-only-rail-and-mobile-rehearse-airgap",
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


def check_2_byok_render_port():
    cid = "check:byok-audio-render-port-and-adapters"
    web_src = os.path.join(repo_root, "web", "src")
    all_ts = ""
    for root, _, files in os.walk(web_src):
        for fname in files:
            if fname.endswith(".ts") and "__tests__" not in root and not fname.endswith(".test.ts"):
                with open(os.path.join(root, fname), encoding="utf-8") as fh:
                    all_ts += fh.read() + "\n"

    req = ("StudioRenderPort", "studio-render-prompt", "studio-render-btn")
    missing = [t for t in req if t not in all_ts]
    if missing:
        fail(cid, f"missing BYOK studio render contracts/testids in web/src: {', '.join(missing)}")
        return
    passed_checks.add(cid)


def check_3_funding_and_airgap():
    cid = "check:funding-and-oss-airgap"
    funding = os.path.join(repo_root, ".github", "FUNDING.yml")
    if not os.path.isfile(funding):
        fail(cid, "missing .github/FUNDING.yml")
        return

    idx_html = os.path.join(repo_root, "web", "index.html")
    with open(idx_html, encoding="utf-8") as fh:
        html = fh.read()
    for bad in ("googlesyndication", "doubleclick", "pagead2"):
        if bad in html.lower():
            fail(cid, f"static ad network script '{bad}' forbidden in web/index.html (must be runtime-gated desktop-only)")
            return

    passed_checks.add(cid)


def check_4_web_tests():
    cid = "check:web-typecheck-and-unit-tests"
    tc = run(["npm", "--prefix", "web", "run", "typecheck"])
    if tc.returncode != 0:
        fail(cid, f"typecheck failed: {(tc.stderr or tc.stdout).strip()[:220]}")
        return
    ut = run(["npm", "--prefix", "web", "run", "test"])
    if ut.returncode != 0:
        fail(cid, f"unit tests failed: {(ut.stderr or ut.stdout).strip()[:220]}")
        return
    passed_checks.add(cid)


def check_5_and_6_e2e():
    c5 = "check:e2e-byok-studio-render-ab-audition"
    c6 = "check:e2e-desktop-only-rail-and-mobile-rehearse-airgap"
    spec_path = os.path.join(repo_root, "web", "e2e", "byok-studio-render-and-desktop-rail.spec.ts")
    if not os.path.isfile(spec_path):
        fail(c5, "missing web/e2e/byok-studio-render-and-desktop-rail.spec.ts")
        fail(c6, "missing web/e2e/byok-studio-render-and-desktop-rail.spec.ts")
        return
    pw = run(
        ["npx", "playwright", "test", "e2e/byok-studio-render-and-desktop-rail.spec.ts", "--reporter=list"],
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
check_2_byok_render_port()
check_3_funding_and_airgap()
check_4_web_tests()
check_5_and_6_e2e()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"BYOK_STUDIO_SUSTAINABILITY_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

for line in failures:
    print(line)

sys.exit(0 if threshold_ok else 1)
EOF
