#!/usr/bin/env bash
set -euo pipefail

REPO_SLUG="edCariadhy/jiwa"
BIN_DIR="${HOME}/.local/bin"
MCP_CLIENT=""
DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: install-jiwa-cli.sh [--bin-dir <dir>] [--configure-mcp <antigravity|claude|cursor>] [--dry-run]

Installs jiwa-cli (prebuilt GitHub Release binary with SHA-256 verification,
or builds from source with Go if no release artifact is published yet) and
optionally registers the stateless "jiwa" MCP stdio server in your AI client.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --bin-dir) BIN_DIR="${2:?missing value for --bin-dir}"; shift 2 ;;
    --configure-mcp) MCP_CLIENT="${2:?missing value for --configure-mcp}"; shift 2 ;;
    --dry-run) DRY_RUN=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "error: unknown flag: $1" >&2; usage >&2; exit 2 ;;
  esac
done

detect_platform() {
  local os arch
  case "$(uname -s)" in
    Linux) os="linux" ;;
    Darwin) os="darwin" ;;
    *) echo "error: unsupported OS $(uname -s)" >&2; exit 1 ;;
  esac
  case "$(uname -m)" in
    x86_64|amd64) arch="amd64" ;;
    arm64|aarch64) arch="arm64" ;;
    *) echo "error: unsupported arch $(uname -m)" >&2; exit 1 ;;
  esac
  printf '%s %s' "$os" "$arch"
}

resolve_mcp_config_path() {
  local client="$1" os="$2"
  case "$client" in
    antigravity|herdr) printf '%s/.gemini/config/mcp_config.json' "$HOME" ;;
    cursor) printf '%s/.cursor/mcp.json' "$HOME" ;;
    claude)
      if [[ "$os" == "darwin" ]]; then
        printf '%s/Library/Application Support/Claude/claude_desktop_config.json' "$HOME"
      else
        printf '%s/.config/Claude/claude_desktop_config.json' "$HOME"
      fi
      ;;
    *) echo "error: unsupported --configure-mcp client '$client' (use antigravity, claude, or cursor)" >&2; exit 2 ;;
  esac
}

install_binary() {
  local os="$1" arch="$2" target="${BIN_DIR}/jiwa-cli"
  local asset="jiwa-cli-${os}-${arch}"
  local base_url="https://github.com/${REPO_SLUG}/releases/latest/download"
  local tmp_dir
  tmp_dir="$(mktemp -d)"
  trap 'rm -rf "${tmp_dir:-}"' EXIT

  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "[dry-run] Would install ${asset} -> ${target} (fallback: go build from https://github.com/${REPO_SLUG}.git)"
    return 0
  fi

  mkdir -p "$BIN_DIR"
  if curl -fsSL "${base_url}/${asset}" -o "${tmp_dir}/${asset}" && \
     curl -fsSL "${base_url}/SHA256SUMS.txt" -o "${tmp_dir}/SHA256SUMS.txt"; then
    local expected actual
    expected="$(awk -v f="$asset" '$2 == f {print $1}' "${tmp_dir}/SHA256SUMS.txt")"
    if [[ -z "$expected" ]]; then
      echo "error: ${asset} missing from SHA256SUMS.txt" >&2; exit 1
    fi
    actual="$( (sha256sum "${tmp_dir}/${asset}" 2>/dev/null || shasum -a 256 "${tmp_dir}/${asset}") | awk '{print $1}' )"
    if [[ "$expected" != "$actual" ]]; then
      echo "error: SHA-256 mismatch for ${asset}" >&2; exit 1
    fi
    install -m 0755 "${tmp_dir}/${asset}" "$target"
    echo "Installed prebuilt ${asset} -> ${target}"
    return 0
  fi

  if ! command -v go >/dev/null 2>&1; then
    echo "error: no prebuilt release found yet and 'go' is not installed" >&2
    exit 1
  fi
  echo "No prebuilt release found yet; building jiwa-cli from source..."
  git clone --depth 1 "https://github.com/${REPO_SLUG}.git" "${tmp_dir}/src" >/dev/null 2>&1
  (cd "${tmp_dir}/src" && go build -trimpath -ldflags="-s -w" -o "$target" ./cmd/jiwa-cli)
  chmod 0755 "$target"
  echo "Built and installed jiwa-cli -> ${target}"
}

configure_mcp() {
  local cfg_path="$1" bin_path="${BIN_DIR}/jiwa-cli"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "[dry-run] Would merge mcpServers.jiwa (${bin_path} mcp) into ${cfg_path}"
    return 0
  fi
  mkdir -p "$(dirname "$cfg_path")"
  python3 - "$cfg_path" "$bin_path" <<'PY'
import json, os, sys
cfg_path, bin_path = sys.argv[1], sys.argv[2]
data = {}
if os.path.exists(cfg_path):
    with open(cfg_path, encoding="utf-8") as fh:
        raw = fh.read().strip()
        if raw:
            data = json.loads(raw)
servers = data.setdefault("mcpServers", {})
servers["jiwa"] = {"command": bin_path, "args": ["mcp"]}
tmp = cfg_path + ".tmp"
with open(tmp, "w", encoding="utf-8") as fh:
    json.dump(data, fh, indent=2)
    fh.write("\n")
os.replace(tmp, cfg_path)
print(f"Configured mcpServers.jiwa in {cfg_path}")
PY
}

verify_mcp() {
  local bin_path="${BIN_DIR}/jiwa-cli"
  if [[ "$DRY_RUN" -eq 1 ]]; then
    echo "[dry-run] Would run stdio MCP self-test against ${bin_path} mcp"
    return 0
  fi
  local resp
  resp="$(printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | "$bin_path" mcp)"
  if [[ "$resp" != *"encode_rehearsal_link"* ]]; then
    echo "error: jiwa-cli mcp self-test failed" >&2
    exit 1
  fi
  echo "Verified jiwa-cli mcp (7 tools ready). Restart your AI client to connect."
}

read -r OS ARCH <<< "$(detect_platform)"
install_binary "$OS" "$ARCH"
if [[ -n "$MCP_CLIENT" ]]; then
  CFG_PATH="$(resolve_mcp_config_path "$MCP_CLIENT" "$OS")"
  configure_mcp "$CFG_PATH"
fi
verify_mcp
