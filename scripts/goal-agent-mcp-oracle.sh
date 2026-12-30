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

CHECK_IDS = [
    "check:go-core-zero-regression",
    "check:llms-and-ai-discovery-files",
    "check:cli-mcp-stdio-jsonrpc",
    "check:wasm-mcp-jsonrpc-bridge",
    "check:web-typecheck-and-unit-tests",
    "check:e2e-byo-agent-byok-and-rehearse-airgap",
    "check:e2e-ghost-diff-and-bar-review-port",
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
    if not os.path.isdir(full_dir):
        return bad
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
    bad_floats = []
    for d in ("pkg/core/measure", "pkg/core/note", "pkg/core/score", "pkg/core/lint", "pkg/core/dsl", "pkg/core/musicxml"):
        bad_floats.extend(has_float64(d))
    if bad_floats:
        fail(cid, f"float64 forbidden in pure core: {', '.join(bad_floats[:5])}")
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
        fail(cid, f"wasm gzip size {gz_len} exceeds budget {MAX_WASM_GZIP_BYTES}")
        return

    pub_wasm = os.path.join(repo_root, "web", "public", "jiwa-core.wasm")
    if os.path.isdir(os.path.dirname(pub_wasm)):
        shutil.copy2(wasm_path, pub_wasm)

    passed_checks.add(cid)


def check_2_discovery_files():
    cid = "check:llms-and-ai-discovery-files"
    llms_path = os.path.join(repo_root, "web", "public", "llms.txt")
    ai_json_path = os.path.join(repo_root, "web", "public", "ai.json")
    if not os.path.isfile(llms_path):
        fail(cid, "missing web/public/llms.txt")
        return
    if not os.path.isfile(ai_json_path):
        fail(cid, "missing web/public/ai.json")
        return

    with open(llms_path, encoding="utf-8") as fh:
        llms_txt = fh.read()
    if len(llms_txt.strip()) < 200 or "jiwa-cli" not in llms_txt or "mcp" not in llms_txt.lower():
        fail(cid, "web/public/llms.txt must document jiwa-cli and MCP tools (>= 200 chars)")
        return

    try:
        with open(ai_json_path, encoding="utf-8") as fh:
            ai_obj = json.load(fh)
    except Exception as exc:
        fail(cid, f"web/public/ai.json invalid JSON: {exc}")
        return

    if not isinstance(ai_obj, dict) or "name" not in ai_obj or "tools" not in ai_obj:
        fail(cid, "web/public/ai.json must be an object with 'name' and 'tools' keys")
        return

    combined = llms_txt + "\n" + json.dumps(ai_obj)
    for forbidden in ("/Users/", "/home/", "sk-", "AIza", "AKIA"):
        if forbidden in combined:
            fail(cid, f"private path or credential token leaked in discovery files: {forbidden}")
            return

    passed_checks.add(cid)


def check_3_cli_mcp_stdio():
    cid = "check:cli-mcp-stdio-jsonrpc"
    if cli_build_err:
        fail(cid, f"jiwa-cli build failed: {cli_build_err}")
        return

    demo_path = os.path.join(repo_root, "web/src/editor/adapters/demoAbideWithMe.json")
    with open(demo_path, encoding="utf-8") as fh:
        demo_score = json.load(fh)

    reqs = [
        {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "oracle", "version": "1.0"}}},
        {"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}},
        {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "lint_score", "arguments": {"score": demo_score, "pack": "choral"}}},
    ]
    payload = "\n".join(json.dumps(r) for r in reqs) + "\n"

    try:
        res = run([cli_path, "mcp"], input_text=payload, timeout=30)
    except Exception as exc:
        fail(cid, f"jiwa-cli mcp invocation failed: {exc}")
        return

    if res.returncode != 0:
        fail(cid, f"jiwa-cli mcp exited {res.returncode}: {(res.stderr or res.stdout).strip()[:220]}")
        return

    lines = [ln.strip() for ln in res.stdout.splitlines() if ln.strip()]
    responses = {}
    for ln in lines:
        try:
            obj = json.loads(ln)
            if "id" in obj:
                responses[obj["id"]] = obj
        except Exception:
            continue

    if 1 not in responses or "result" not in responses[1]:
        fail(cid, "jiwa-cli mcp missing valid initialize response (id=1)")
        return
    tools = responses.get(2, {}).get("result", {}).get("tools", [])
    tool_names = {t.get("name") for t in tools if isinstance(t, dict)}
    required_tools = {"validate_score", "lint_score", "dispatch_commands", "encode_rehearsal_link"}
    missing = sorted(required_tools - tool_names)
    if missing:
        fail(cid, f"jiwa-cli mcp tools/list missing required tools: {', '.join(missing)}")
        return
    call_res = responses.get(3, {}).get("result")
    if not isinstance(call_res, dict) or call_res.get("isError"):
        fail(cid, f"jiwa-cli mcp tools/call lint_score failed: {responses.get(3)}")
        return

    passed_checks.add(cid)


def check_4_wasm_mcp_bridge():
    cid = "check:wasm-mcp-jsonrpc-bridge"
    wasm_dir = os.path.join(repo_root, "cmd/jiwa-wasm")
    src = ""
    for fname in sorted(os.listdir(wasm_dir)):
        if fname.endswith(".go"):
            with open(os.path.join(wasm_dir, fname), encoding="utf-8") as fh:
                src += fh.read() + "\n"

    missing = [tok for tok in ("__jiwaMcp", "handleMcpRequest") if tok not in src]
    if missing:
        fail(cid, f"cmd/jiwa-wasm missing MCP exports: {', '.join(missing)}")
        return

    res = run(["go", "test", "-race", "-count=1", "./cmd/..."])
    if res.returncode != 0:
        fail(cid, f"go test ./cmd/... failed: {(res.stderr or res.stdout).strip()[:220]}")
        return

    passed_checks.add(cid)


def check_5_web_typecheck_and_tests():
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


def check_6_and_7_e2e():
    c6 = "check:e2e-byo-agent-byok-and-rehearse-airgap"
    c7 = "check:e2e-ghost-diff-and-bar-review-port"

    web_src = os.path.join(repo_root, "web/src")
    all_ts = ""
    for root, _, files in os.walk(web_src):
        for fname in files:
            if fname.endswith((".ts", ".tsx")) and "__tests__" not in root:
                with open(os.path.join(root, fname), encoding="utf-8") as fh:
                    all_ts += fh.read() + "\n"

    req_c6 = ("agent-bridge-btn", "agent-copy-prompt-btn", "agent-reply-input", "agent-apply-btn")
    missing_c6 = [tok for tok in req_c6 if tok not in all_ts]
    if missing_c6:
        fail(c6, f"missing BYO-agent testids in web/src: {', '.join(missing_c6)}")

    req_c7 = ("ghost-diff-accept-btn", "ghost-diff-audition-btn", "bar-review-badge")
    missing_c7 = [tok for tok in req_c7 if tok not in all_ts]
    if missing_c7:
        fail(c7, f"missing ghost-diff/bar-review overlay testids in web/src: {', '.join(missing_c7)}")

    for secret_tok in ("sk-proj-", "AIzaSy", "AKIA"):
        if secret_tok in all_ts:
            fail(c7, f"hardcoded credential token forbidden inside public web/src: {secret_tok}")
            return

    spec_path = os.path.join(repo_root, "web/e2e/agent-byo-and-review.spec.ts")
    if not os.path.isfile(spec_path):
        if not missing_c6:
            fail(c6, "missing web/e2e/agent-byo-and-review.spec.ts")
        if not missing_c7:
            fail(c7, "missing web/e2e/agent-byo-and-review.spec.ts")
        return

    if missing_c6 or missing_c7:
        return

    pw = run(
        ["npx", "playwright", "test", "e2e/agent-byo-and-review.spec.ts", "--reporter=list"],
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
check_2_discovery_files()
check_3_cli_mcp_stdio()
check_4_wasm_mcp_bridge()
check_5_web_typecheck_and_tests()
check_6_and_7_e2e()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"AGENT_MCP_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

buf = ""
for line in failures:
    if len(buf) + len(line) + 1 > 3400:
        print(f"... ({len(failures)} total failures; truncated)")
        break
    print(line)
    buf += line + "\n"

sys.exit(0 if threshold_ok else 1)
EOF
