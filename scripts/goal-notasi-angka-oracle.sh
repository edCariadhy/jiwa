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
import re
import shutil
import subprocess
import sys

wasm_path, repo_root = sys.argv[1:3]
MAX_WASM_GZIP_BYTES = 2_621_440  # 2.5 MB

CHECK_IDS = [
    "check:go-core-ast-notation-agnostic",
    "check:notasi-angka-lens-renderer-and-parser",
    "check:notasi-angka-bbox-hitmap-contract",
    "check:web-typecheck-and-unit-tests",
    "check:zero-default-toolbar-footprint",
    "check:e2e-notasi-angka-lens-rehearsal-parity",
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


def check_1_ast_agnostic():
    cid = "check:go-core-ast-notation-agnostic"
    score_dir = os.path.join(repo_root, "pkg", "core", "score")
    for fname in sorted(os.listdir(score_dir)):
        if not fname.endswith(".go") or fname.endswith("_test.go"):
            continue
        with open(os.path.join(score_dir, fname), encoding="utf-8") as fh:
            text = fh.read()
        for tok in ("notasi", "angka", "numberedNotation", "NumberedNotation"):
            if tok.lower() in text.lower():
                fail(cid, f"notation-specific coupling '{tok}' found in pkg/core/score/{fname}")
                return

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


def check_2_lens_module():
    cid = "check:notasi-angka-lens-renderer-and-parser"
    engraver_dir = os.path.join(repo_root, "web", "src", "engraver")
    found_renderer = False
    for root, _, files in os.walk(engraver_dir):
        for fname in files:
            if "notasi" in fname.lower() and fname.endswith(".ts") and not fname.endswith(".test.ts"):
                found_renderer = True
    if not found_renderer:
        fail(cid, "missing optional notasi-angka lens renderer module under web/src/engraver")
        return
    passed_checks.add(cid)


def check_3_hitmap_tests():
    cid = "check:notasi-angka-bbox-hitmap-contract"
    test_path = os.path.join(repo_root, "web", "src", "engraver", "__tests__", "notasiAngkaLens.test.ts")
    if not os.path.isfile(test_path):
        fail(cid, "missing web/src/engraver/__tests__/notasiAngkaLens.test.ts")
        return
    res = run(["npx", "vitest", "run", "src/engraver/__tests__/notasiAngkaLens.test.ts"], cwd=os.path.join(repo_root, "web"))
    if res.returncode != 0:
        fail(cid, f"notasiAngkaLens.test.ts failed: {(res.stderr or res.stdout).strip()[-240:]}")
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
    c5 = "check:zero-default-toolbar-footprint"
    c6 = "check:e2e-notasi-angka-lens-rehearsal-parity"
    spec_path = os.path.join(repo_root, "web", "e2e", "notasi-angka-lens.spec.ts")
    if not os.path.isfile(spec_path):
        fail(c5, "missing web/e2e/notasi-angka-lens.spec.ts")
        fail(c6, "missing web/e2e/notasi-angka-lens.spec.ts")
        return
    pw = run(
        ["npx", "playwright", "test", "e2e/notasi-angka-lens.spec.ts", "--reporter=list"],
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


check_1_ast_agnostic()
check_2_lens_module()
check_3_hitmap_tests()
check_4_web_tests()
check_5_and_6_e2e()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"NOTASI_ANGKA_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

for line in failures:
    print(line)

sys.exit(0 if threshold_ok else 1)
EOF
