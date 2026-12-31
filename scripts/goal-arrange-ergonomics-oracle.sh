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
    "check:go-core-adjacent-add-part-and-zero-regression",
    "check:spacing-and-layout-token-system",
    "check:agent-studio-no-copy-prompt-and-mcp-tutorial",
    "check:parts-divisi-and-grouped-palettes-contracts",
    "check:web-typecheck-and-unit-tests",
    "check:e2e-divisi-parts-and-grouped-palettes",
    "check:e2e-agent-studio-byok-and-mcp-onboarding",
    "check:e2e-spacing-rhythm-and-rehearse-airgap",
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


def has_float64(rel_dir: str) -> list[str]:
    bad = []
    full_dir = os.path.join(repo_root, rel_dir)
    if not os.path.isdir(full_dir):
        return bad
    for fname in sorted(os.listdir(full_dir)):
        if not fname.endswith(".go") or fname.endswith("_test.go"):
            continue
        with open(os.path.join(full_dir, fname), encoding="utf-8") as fh:
            for lineno, line in enumerate(fh, 1):
                code = line.split("//", 1)[0]
                if re.search(r"\bfloat64\b", code):
                    bad.append(f"{rel_dir}/{fname}:{lineno}")
    return bad


def check_1_go_core():
    cid = "check:go-core-adjacent-add-part-and-zero-regression"
    bad_floats = []
    for d in ("pkg/core/measure", "pkg/core/note", "pkg/core/score", "pkg/core/lint", "pkg/core/dsl", "pkg/core/musicxml"):
        bad_floats.extend(has_float64(d))
    if bad_floats:
        fail(cid, f"float64 forbidden in pure core: {', '.join(bad_floats[:5])}")
        return

    cmd_v2_path = os.path.join(repo_root, "pkg", "core", "score", "command_v2.go")
    with open(cmd_v2_path, encoding="utf-8") as fh:
        cmd_v2 = fh.read()
    if "InsertAfterPartID" not in cmd_v2 and "InsertAfterPartId" not in cmd_v2:
        fail(cid, "AddPartCommand missing InsertAfterPartID (insertAfterPartId) for adjacent divisi insertion")
        return

    res = run(["go", "test", "-race", "-count=1", "./pkg/...", "./cmd/..."])
    if res.returncode != 0:
        fail(cid, f"go test failed: {(res.stderr or res.stdout).strip()[:240]}")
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


def check_2_spacing_system():
    cid = "check:spacing-and-layout-token-system"
    tokens_path = os.path.join(repo_root, "web", "src", "styles", "tokens.css")
    editor_css_path = os.path.join(repo_root, "web", "src", "styles", "editor.css")
    with open(tokens_path, encoding="utf-8") as fh:
        tokens_css = fh.read()
    with open(editor_css_path, encoding="utf-8") as fh:
        editor_css = fh.read()

    required_tokens = (
        "--space-1:", "--space-2:", "--space-3:", "--space-4:",
        "--space-5:", "--space-6:", "--space-8:",
        "--radius-sm:", "--radius-md:", "--radius-lg:",
        "--z-dock:", "--z-modal:",
        "--dock-left-width:", "--inspector-right-width:",
        "--sheet-gutter:", "--touch-target-min:",
    )
    missing = [t for t in required_tokens if t not in tokens_css]
    if missing:
        fail(cid, f"web/src/styles/tokens.css missing spacing/layout tokens: {', '.join(missing[:8])}")
        return

    space_uses = len(re.findall(r"var\(--space-[0-9]+\)", editor_css))
    if space_uses < 20:
        fail(cid, f"web/src/styles/editor.css uses var(--space-*) only {space_uses} times (expected >= 20)")
        return

    if re.search(r"https?://fonts\.(googleapis|gstatic)\.com", tokens_css + editor_css):
        fail(cid, "external CDN font URLs forbidden in CSS")
        return

    passed_checks.add(cid)


def check_3_agent_studio_and_tutorial():
    cid = "check:agent-studio-no-copy-prompt-and-mcp-tutorial"
    modal_path = os.path.join(repo_root, "web", "src", "editor", "adapters", "agentBridgeModalView.ts")
    with open(modal_path, encoding="utf-8") as fh:
        modal_src = fh.read()

    forbidden_old = ("agent-copy-prompt-btn", "agent-prompt-preview", "agent-reply-input")
    still_present = [t for t in forbidden_old if t in modal_src]
    if still_present:
        fail(cid, f"clumsy copy-paste prompt UI must be removed from agentBridgeModalView.ts: {', '.join(still_present)}")
        return

    required_new = (
        "agent-tab-byok",
        "agent-tab-mcp",
        "agent-mcp-client-antigravity",
        "agent-mcp-client-claude",
        "agent-mcp-client-cursor",
        "agent-mcp-selftest-btn",
        "install-jiwa-cli.sh",
    )
    missing = [t for t in required_new if t not in modal_src]
    if missing:
        fail(cid, f"agentBridgeModalView.ts missing 2-tab Studio / MCP onboarding elements: {', '.join(missing)}")
        return

    passed_checks.add(cid)


def check_4_grouped_ergonomics():
    cid = "check:parts-divisi-and-grouped-palettes-contracts"
    adapters_dir = os.path.join(repo_root, "web", "src", "editor", "adapters")
    all_ts = ""
    for root, _, files in os.walk(adapters_dir):
        if "__tests__" in root:
            continue
        for fname in sorted(files):
            if fname.endswith(".ts"):
                with open(os.path.join(root, fname), encoding="utf-8") as fh:
                    all_ts += fh.read() + "\n"

    required = (
        "arrange-left-dock",
        "dock-tab-parts",
        "dock-tab-notation",
        "part-split-divisi-btn",
        "add-part-picker",
        "arrange-right-inspector",
        "inspector-tab-rules",
        "inspector-tab-sound",
    )
    missing = [t for t in required if t not in all_ts]
    if missing:
        fail(cid, f"web/src/editor/adapters missing ergonomic dock/inspector testids: {', '.join(missing)}")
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


def check_6_to_8_e2e():
    c6 = "check:e2e-divisi-parts-and-grouped-palettes"
    c7 = "check:e2e-agent-studio-byok-and-mcp-onboarding"
    c8 = "check:e2e-spacing-rhythm-and-rehearse-airgap"

    spec_path = os.path.join(repo_root, "web", "e2e", "arrange-ergonomics-and-mcp.spec.ts")
    if not os.path.isfile(spec_path):
        for cid in (c6, c7, c8):
            fail(cid, "missing web/e2e/arrange-ergonomics-and-mcp.spec.ts")
        return

    pw = run(
        ["npx", "playwright", "test", "e2e/arrange-ergonomics-and-mcp.spec.ts", "--reporter=list"],
        cwd=os.path.join(repo_root, "web"),
        timeout=180,
    )
    if pw.returncode != 0:
        err = (pw.stderr or pw.stdout).strip()[-280:]
        for cid in (c6, c7, c8):
            fail(cid, f"playwright e2e failed: {err}")
        return

    passed_checks.add(c6)
    passed_checks.add(c7)
    passed_checks.add(c8)


check_1_go_core()
check_2_spacing_system()
check_3_agent_studio_and_tutorial()
check_4_grouped_ergonomics()
check_5_web_tests()
check_6_to_8_e2e()

total = len(CHECK_IDS)
passed = len(passed_checks)
metric = round(passed * 100.0 / total, 2)
threshold_ok = passed == total

print(f"BIZWF_ORACLE_METRIC={metric}")
print(f"ARRANGE_ERGONOMICS_SUMMARY: checks={passed}/{total} threshold_ok={threshold_ok}")

for line in failures:
    print(line)

sys.exit(0 if threshold_ok else 1)
EOF
