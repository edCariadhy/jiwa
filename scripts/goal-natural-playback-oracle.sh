#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

WASM="$WORK_DIR/jiwa-core.wasm"

python3 - "$WASM" "$REPO_ROOT" <<'EOF'
import gzip
import json
import os
import re
import shutil
import subprocess
import sys

wasm_path, repo_root = sys.argv[1:3]
MAX_WASM_GZIP_BYTES = 2_621_440  # 2.5 MB

CHECK_IDS = [
    "check:go-core-zero-regression",
    "check:offline-audio-pack-and-studio-manifest",
    "check:orchestral-and-choir-sampler-contracts",
    "check:web-typecheck-and-unit-tests",
    "check:offline-wav-stem-natural-render",
    "check:e2e-natural-playback-and-mode-switch",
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


def check_2_audio_packs():
    cid = "check:offline-audio-pack-and-studio-manifest"
    base_pack = run(["node", "scripts/build-audio-pack.mjs", "--verify"])
    if base_pack.returncode != 0:
        fail(cid, f"baseline audio pack verify failed: {(base_pack.stderr or base_pack.stdout).strip()[:220]}")
        return

    studio_manifest = os.path.join(repo_root, "web", "public", "audio", "studio-bank.json")
    if not os.path.isfile(studio_manifest):
        fail(cid, "missing web/public/audio/studio-bank.json lazy-loaded orchestral+choir manifest")
        return

    try:
        with open(studio_manifest, encoding="utf-8") as fh:
            data = json.load(fh)
    except Exception as exc:
        fail(cid, f"invalid studio-bank.json: {exc}")
        return

    families = set(data.get("families", {}).keys()) if isinstance(data.get("families"), dict) else set()
    required = {"choir", "strings", "brass", "woodwinds", "piano"}
    missing = sorted(required - families)
    if missing:
        fail(cid, f"studio-bank.json missing instrument families: {', '.join(missing)}")
        return

    if not data.get("license"):
        fail(cid, "studio-bank.json missing license metadata")
        return

    passed_checks.add(cid)


def check_3_sampler_contracts():
    cid = "check:orchestral-and-choir-sampler-contracts"
    pb_dir = os.path.join(repo_root, "web", "src", "playback")
    all_ts = ""
    for root, _, files in os.walk(pb_dir):
        for fname in files:
            if fname.endswith(".ts") and "__tests__" not in root and not fname.endswith(".test.ts"):
                with open(os.path.join(root, fname), encoding="utf-8") as fh:
                    all_ts += fh.read() + "\n"

    required_tokens = ("StudioSample", "ConvolverNode", "createConvolver")
    missing = [t for t in required_tokens if t not in all_ts]
    if missing:
        fail(cid, f"web/src/playback missing natural sampler/reverb tokens: {', '.join(missing)}")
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


def check_5_wav_render_test():
    cid = "check:offline-wav-stem-natural-render"
    test_path = os.path.join(repo_root, "web", "src", "playback", "__tests__", "naturalStudioPlayback.test.ts")
    if not os.path.isfile(test_path):
        fail(cid, "missing web/src/playback/__tests__/naturalStudioPlayback.test.ts")
        return
    res = run(["npx", "vitest", "run", "src/playback/__tests__/naturalStudioPlayback.test.ts"], cwd=os.path.join(repo_root, "web"))
    if res.returncode != 0:
        fail(cid, f"naturalStudioPlayback.test.ts failed: {(res.stderr or res.stdout).strip()[-240:]}")
        return
    passed_checks.add(cid)


def check_6_e2e():
    cid = "check:e2e-natural-playback-and-mode-switch"
    spec_path = os.path.join(repo_root, "web", "e2e", "natural-playback.spec.ts")
    if not os.path.isfile(spec_path):
        fail(cid, "missing web/e2e/natural-playback.spec.ts")
        return
    pw = run(
        ["npx", "playwright", "test", "e2e/natural-playback.spec.ts", "--reporter=list"],
        cwd=os.path.join(repo_root, "web"),
        timeout=180,
    )
    if pw.returncode != 0:
        fail(cid, f"playwright e2e failed: {(pw.stderr or pw.stdout).strip()[-280:]}")
        return
    passed_checks.add(cid)


check_1_go_core()
check_2_audio_packs()
check_3_sampler_contracts()
check_4_web_tests()
check_5_wav_render_test()
check_6_e2e()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"NATURAL_PLAYBACK_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

for line in failures:
    print(line)

sys.exit(0 if threshold_ok else 1)
EOF
