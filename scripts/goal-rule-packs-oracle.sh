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
import gzip
import json
import os
import re
import subprocess
import sys

cli_path, wasm_path, dist_dir, repo_root, work_dir, cli_build_err = sys.argv[1:7]

MAX_WASM_GZIP_BYTES = 2_621_440  # 2.5 MB

CHECK_IDS = [
    "check:go-core-zero-regression",
    "check:rule-pack-engine-and-json-validation",
    "check:cli-lint-pack-flags",
    "check:wasm-rule-pack-bridge",
    "check:web-typecheck-and-unit-tests",
    "check:e2e-rule-pack-selector-and-rehearse-airgap",
    "check:e2e-musescore-score-header-and-tempo",
]

passed_checks = set()
failures = []


def fail(check_id: str, msg: str) -> None:
    failures.append(f"FAIL {check_id}: {msg}")


def run(cmd, cwd=repo_root, env=None, input_text=None, timeout=180):
    return subprocess.run(
        cmd,
        cwd=cwd,
        env=env,
        input=input_text,
        text=True,
        capture_output=True,
        timeout=timeout,
    )


def has_float64(rel_dir: str) -> list[str]:
    bad = []
    full_dir = os.path.join(repo_root, rel_dir)
    for fname in sorted(os.listdir(full_dir)):
        if not fname.endswith(".go") or fname.endswith("_test.go"):
            continue
        p = os.path.join(full_dir, fname)
        with open(p, encoding="utf-8") as fh:
            for lineno, line in enumerate(fh, 1):
                code = line.split("//", 1)[0]
                if re.search(r"\bfloat64\b", code):
                    bad.append(f"{rel_dir}/{fname}:{lineno}")
    return bad


def check_1_go_core():
    cid = "check:go-core-zero-regression"
    bad_floats = has_float64("pkg/core/score") + has_float64("pkg/core/lint")
    if bad_floats:
        fail(cid, f"float64 forbidden in pure core: {', '.join(bad_floats[:5])}")
        return
    res = run(["go", "test", "-race", "-count=1", "./pkg/core/..."])
    if res.returncode != 0:
        fail(cid, f"go test ./pkg/core/... failed: {(res.stdout + res.stderr).strip()[:300]}")
        return
    wasm_env = dict(os.environ, GOOS="js", GOARCH="wasm")
    wres = run(["go", "build", "-o", wasm_path, "./cmd/jiwa-wasm"], env=wasm_env)
    if wres.returncode != 0:
        fail(cid, f"wasm build failed: {wres.stderr.strip()[:300]}")
        return
    with open(wasm_path, "rb") as fh:
        gz_len = len(gzip.compress(fh.read()))
    if gz_len >= MAX_WASM_GZIP_BYTES:
        fail(cid, f"wasm gzip size {gz_len} >= {MAX_WASM_GZIP_BYTES}")
        return
    passed_checks.add(cid)


def check_2_rule_pack_engine():
    cid = "check:rule-pack-engine-and-json-validation"
    lint_dir = os.path.join(repo_root, "pkg/core/lint")
    src = ""
    for fname in sorted(os.listdir(lint_dir)):
        if fname.endswith(".go") and not fname.endswith("_test.go"):
            with open(os.path.join(lint_dir, fname), encoding="utf-8") as fh:
                src += fh.read() + "\n"
    required = ["type RulePack", "DefaultRulePackRegistry", "ParseRulePackJSON", '"choral"', '"strings"', '"keyboard"', '"none"']
    missing = [tok for tok in required if tok not in src]
    if missing:
        fail(cid, f"missing required rule-pack symbols/IDs in pkg/core/lint: {', '.join(missing)}")
        return
    passed_checks.add(cid)


def check_3_cli_lint_pack_flags():
    cid = "check:cli-lint-pack-flags"
    if cli_build_err:
        fail(cid, f"jiwa-cli build failed: {cli_build_err}")
        return
    demo_path = os.path.join(repo_root, "web/src/editor/adapters/demoAbideWithMe.json")
    with open(demo_path, encoding="utf-8") as fh:
        demo_json = fh.read()
    for pack in ("choral", "strings", "keyboard", "none"):
        res = run([cli_path, "lint", "--pack", pack, "-"], input_text=demo_json)
        if res.returncode != 0:
            fail(cid, f"jiwa-cli lint --pack {pack} failed: {res.stderr.strip()[:240]}")
            return
        try:
            data = json.loads(res.stdout)
        except Exception as exc:
            fail(cid, f"invalid JSON for --pack {pack}: {exc}")
            return
        if not isinstance(data, list):
            fail(cid, f"expected JSON array for --pack {pack}")
            return
        if pack == "none" and len(data) != 0:
            fail(cid, f"expected 0 diagnostics for --pack none, got {len(data)}")
            return
    passed_checks.add(cid)


def check_4_wasm_rule_pack_bridge():
    cid = "check:wasm-rule-pack-bridge"
    wasm_dir = os.path.join(repo_root, "cmd/jiwa-wasm")
    src = ""
    for fname in sorted(os.listdir(wasm_dir)):
        if fname.endswith(".go") and not fname.endswith("_test.go"):
            with open(os.path.join(wasm_dir, fname), encoding="utf-8") as fh:
                src += fh.read() + "\n"
    required = ["listRulePacks", "setRulePack"]
    missing = [tok for tok in required if tok not in src]
    if missing:
        fail(cid, f"missing WASM rule-pack exports in cmd/jiwa-wasm: {', '.join(missing)}")
        return
    passed_checks.add(cid)


def check_5_web_typecheck_and_tests():
    cid = "check:web-typecheck-and-unit-tests"
    tc = run(["npm", "--prefix", "web", "run", "typecheck"])
    if tc.returncode != 0:
        fail(cid, f"web typecheck failed: {(tc.stdout + tc.stderr).strip()[:300]}")
        return
    ut = run(["npm", "--prefix", "web", "run", "test"])
    if ut.returncode != 0:
        fail(cid, f"web unit tests failed: {(ut.stdout + ut.stderr).strip()[:300]}")
        return
    passed_checks.add(cid)


def check_6_and_7_source_and_e2e_contracts():
    c6 = "check:e2e-rule-pack-selector-and-rehearse-airgap"
    c7 = "check:e2e-musescore-score-header-and-tempo"

    web_src = os.path.join(repo_root, "web/src")
    all_ts = ""
    for root, _, files in os.walk(web_src):
        for fname in files:
            if fname.endswith((".ts", ".tsx")) and "__tests__" not in root:
                with open(os.path.join(root, fname), encoding="utf-8") as fh:
                    all_ts += fh.read() + "\n"

    if 'rule-pack-select' not in all_ts:
        fail(c6, 'missing data-testid="rule-pack-select" in web/src')
    else:
        spec_path = os.path.join(repo_root, "web/e2e/rule-packs-and-header.spec.ts")
        if not os.path.exists(spec_path):
            fail(c6, "missing web/e2e/rule-packs-and-header.spec.ts")
        else:
            passed_checks.add(c6)

    missing_hdr = [
        tok for tok in ("score-header-title", "score-header-composer", "score-header-tempo")
        if tok not in all_ts
    ]
    if missing_hdr:
        fail(c7, f"missing engraved header testids in web/src: {', '.join(missing_hdr)}")
    else:
        spec_path = os.path.join(repo_root, "web/e2e/rule-packs-and-header.spec.ts")
        if not os.path.exists(spec_path):
            fail(c7, "missing web/e2e/rule-packs-and-header.spec.ts")
        else:
            passed_checks.add(c7)


check_1_go_core()
check_2_rule_pack_engine()
check_3_cli_lint_pack_flags()
check_4_wasm_rule_pack_bridge()
check_5_web_typecheck_and_tests()
check_6_and_7_source_and_e2e_contracts()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"RULE_PACKS_HEADER_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

buf = ""
for line in failures:
    if len(buf) + len(line) + 1 > 3400:
        print(f"... ({len(failures)} total failures; truncated)")
        break
    print(line)
    buf += line + "\n"

sys.exit(0 if threshold_ok else 1)
EOF
