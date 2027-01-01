import {
  ByokConfigPolicyVO,
  type ByokProtocol,
  type ByokProviderConfig,
  type ByokRedactedSummary,
  type ByokStorageMode,
} from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { AgentBridgePolicy } from "../domain/agentBridgePolicy";

export interface AgentModalCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly onByokSend: (config: ByokProviderConfig) => void;
  readonly onCopyError: (copyableText: string) => void;
  readonly onCopyText: (text: string, label: string) => void;
  readonly ensureMcpReady?: () => Promise<void>;
}

export type ByokPresetId = "gemini" | "openai" | "anthropic" | "custom";
export type McpClientId = "antigravity" | "claude" | "cursor";
type StudioTabId = "byok" | "mcp";

export interface ByokProviderPreset {
  readonly id: ByokPresetId;
  readonly label: string;
  readonly protocol: ByokProtocol;
  readonly endpointUrl: string;
  readonly model: string;
}

export const BYOK_PROVIDER_PRESETS: Readonly<Record<ByokPresetId, ByokProviderPreset>> = Object.freeze({
  gemini: Object.freeze({ id: "gemini", label: "Gemini", protocol: "gemini", endpointUrl: "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", model: "gemini-2.5-flash" }),
  openai: Object.freeze({ id: "openai", label: "OpenAI", protocol: "openai-compatible", endpointUrl: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini" }),
  anthropic: Object.freeze({ id: "anthropic", label: "Anthropic", protocol: "anthropic", endpointUrl: "https://api.anthropic.com/v1/messages", model: "claude-sonnet-4-20250514" }),
  custom: Object.freeze({ id: "custom", label: "Custom", protocol: "openai-compatible", endpointUrl: "", model: "" }),
});

const BUILTIN_PRESET_IDS: readonly Exclude<ByokPresetId, "custom">[] = ["gemini", "openai", "anthropic"];
const MCP_CLIENT_IDS: readonly McpClientId[] = ["antigravity", "claude", "cursor"];
const STARTER_CHIPS: readonly (readonly [string, string])[] = [
  ["agent-starter-chip-divisi", "Split Soprano into S1/S2 divisi"],
  ["agent-starter-chip-lint", "Fix choral lint warnings"],
  ["agent-starter-chip-transpose", "Transpose down a major second"],
];
const STORAGE_KEY = "jiwa.byok.config.v1";

export interface McpClientSpec {
  readonly id: McpClientId;
  readonly label: string;
  readonly testId: string;
  readonly installCommand: string;
  readonly configPath: string;
}

export type McpSelfTestResult =
  | { readonly ok: true; readonly tools: readonly string[] }
  | { readonly ok: false; readonly message: string };

const INSTALL_URL = "https://raw.githubusercontent.com/edCariadhy/jiwa/main/scripts/install-jiwa-cli.sh";
const MCP_CLIENT_CATALOG: Readonly<Record<McpClientId, McpClientSpec>> = Object.freeze({
  antigravity: Object.freeze({ id: "antigravity", label: "Antigravity", testId: "agent-mcp-client-antigravity", installCommand: `curl -fsSL ${INSTALL_URL} | sh -s -- --configure-mcp antigravity`, configPath: "~/.gemini/config/mcp_config.json" }),
  claude: Object.freeze({ id: "claude", label: "Claude", testId: "agent-mcp-client-claude", installCommand: `curl -fsSL ${INSTALL_URL} | sh -s -- --configure-mcp claude`, configPath: "~/Library/Application Support/Claude/claude_desktop_config.json (macOS) · ~/.config/Claude/claude_desktop_config.json (Linux)" }),
  cursor: Object.freeze({ id: "cursor", label: "Cursor", testId: "agent-mcp-client-cursor", installCommand: `curl -fsSL ${INSTALL_URL} | sh -s -- --configure-mcp cursor`, configPath: "~/.cursor/mcp.json" }),
});
const MCP_CONFIG_JSON = JSON.stringify({ mcpServers: { jiwa: { command: "~/.local/bin/jiwa-cli", args: ["mcp"] } } }, null, 2);
const MCP_STARTER_PROMPT = "Using the jiwa MCP tools, validate and arrange this SATB hymn via dispatch_commands, check choral rules with lint_score, and return a clickable #s=1... rehearsal link via encode_rehearsal_link.";
const MCP_NOT_LOADED_MSG = "In-browser WASM MCP engine is not loaded yet. Wait for score boot or run jiwa-cli mcp locally.";
const TOOLS_LIST_REQUEST = '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}';

function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === "object" && v !== null && !Array.isArray(v); }

/** Encapsulated MCP onboarding catalog and defensive in-browser WASM self-test runner. */
export class McpOnboardingGuide {
  public static clientSpec(id: McpClientId): McpClientSpec { return MCP_CLIENT_CATALOG[id]; }
  public static manualConfigJson(): string { return MCP_CONFIG_JSON; }
  public static starterPrompt(): string { return MCP_STARTER_PROMPT; }

  public static runBrowserSelfTest(): McpSelfTestResult {
    const bridge = (globalThis as Record<string, unknown>)["__jiwaMcp"];
    if (!isRecord(bridge) || typeof bridge["handleMcpRequest"] !== "function") return { ok: false, message: MCP_NOT_LOADED_MSG };
    let raw: unknown;
    try { raw = (bridge["handleMcpRequest"] as (req: string) => unknown)(TOOLS_LIST_REQUEST); }
    catch (err: unknown) { return { ok: false, message: `MCP self-test threw: ${(err instanceof Error ? err.message : String(err)) || "unknown error"}` }; }
    if (typeof raw !== "string") return { ok: false, message: "MCP self-test returned a non-string response." };
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return { ok: false, message: "MCP self-test returned invalid JSON." }; }
    if (!isRecord(parsed)) return { ok: false, message: "MCP self-test response was not a JSON object." };
    if (parsed["error"]) {
      const e = parsed["error"];
      return { ok: false, message: isRecord(e) && typeof e["message"] === "string" ? e["message"] : "MCP self-test returned a JSON-RPC error." };
    }
    const rawTools = isRecord(parsed["result"]) ? parsed["result"]["tools"] : undefined;
    if (!Array.isArray(rawTools)) return { ok: false, message: "MCP self-test response is missing result.tools." };
    const tools = rawTools.filter((t): t is Record<string, unknown> => isRecord(t) && typeof t["name"] === "string" && t["name"].length > 0).map((t) => t["name"] as string);
    return tools.length > 0 ? { ok: true, tools } : { ok: false, message: "MCP self-test returned zero tools." };
  }
}

const NO_SCORE_BYOK_HINT = "Open or create a score first to compose with BYOK.";
const MCP_WARMING_MSG = "Warming WASM MCP engine...";

/** Immutable presentation Value Object projecting EditorSnapshot into Agent Studio state. */
export class AgentModalViewModel {
  private readonly open: boolean;
  private readonly scoreLoaded: boolean;
  private readonly tab: StudioTabId;
  private readonly hasErr: boolean;
  private readonly busy: boolean;
  private readonly errorText: string;
  private readonly errorCopyable: string;

  private constructor(snap: EditorSnapshot) {
    this.scoreLoaded = snap.score !== null;
    this.tab = snap.agentModalTab;
    this.open =
      snap.posture === "arrange" &&
      !snap.rehearsal.readOnlyHashLock &&
      snap.agentModalOpen &&
      (this.scoreLoaded || this.tab === "mcp");
    this.hasErr = snap.agentValidationError !== null;
    this.busy = snap.agentBusy;
    this.errorText = snap.agentValidationError ? `[${snap.agentValidationError.stage}:${snap.agentValidationError.code}] ${snap.agentValidationError.message}` : "";
    this.errorCopyable = snap.agentValidationError ? AgentBridgePolicy.formatCopyableError(snap.agentValidationError) : "";
    Object.freeze(this);
  }

  public static fromSnapshot(snap: EditorSnapshot): AgentModalViewModel { return new AgentModalViewModel(snap); }
  public isOpen(): boolean { return this.open; }
  public hasScoreLoaded(): boolean { return this.scoreLoaded; }
  public requestedTab(): StudioTabId { return this.tab; }
  public hasValidationError(): boolean { return this.hasErr; }
  public isBusy(): boolean { return this.busy; }
  public errorDisplayText(): string { return this.errorText; }
  public copyableErrorText(): string { return this.errorCopyable; }
}

function safeStorage(mode: ByokStorageMode): Storage | null {
  if (typeof window === "undefined") return null;
  try { return mode === "session" ? window.sessionStorage : mode === "local" ? window.localStorage : null; } catch { return null; }
}

/** Encapsulated BYOK credential vault defaulting strictly to Gemini + volatile memory. */
export class ByokKeyVault {
  private config: ByokProviderConfig = { protocol: BYOK_PROVIDER_PRESETS.gemini.protocol, endpointUrl: BYOK_PROVIDER_PRESETS.gemini.endpointUrl, model: BYOK_PROVIDER_PRESETS.gemini.model, apiKey: "", storageMode: "memory" };

  public constructor() { this.hydrateIfOptedIn(); }
  public readConfig(): ByokProviderConfig { return { ...this.config }; }

  public applyPreset(presetId: ByokPresetId): ByokProviderConfig {
    const p = BYOK_PROVIDER_PRESETS[presetId];
    return this.updateConfig({ protocol: p.protocol, endpointUrl: p.endpointUrl, model: p.model });
  }

  public resolvePresetId(): ByokPresetId {
    for (const id of BUILTIN_PRESET_IDS) {
      const p = BYOK_PROVIDER_PRESETS[id];
      if (this.config.protocol === p.protocol && this.config.endpointUrl === p.endpointUrl && this.config.model === p.model) return id;
    }
    return "custom";
  }

  public updateConfig(patch: Partial<ByokProviderConfig>): ByokProviderConfig {
    const prevMode = this.config.storageMode;
    this.config = { ...this.config, ...patch };
    if (prevMode !== this.config.storageMode) this.removePersisted(prevMode);
    this.persistIfOptedIn();
    return this.readConfig();
  }

  public clearKey(): void {
    this.config = { ...this.config, apiKey: "" };
    this.removePersisted("session");
    this.removePersisted("local");
  }

  public toSanitizedSummary(): ByokRedactedSummary { return ByokConfigPolicyVO.fromConfig(this.config).redactedSummary(); }

  private hydrateIfOptedIn(): void {
    for (const mode of ["session", "local"] as const) {
      const store = safeStorage(mode);
      if (!store) continue;
      try {
        const raw = store.getItem(STORAGE_KEY);
        if (!raw) continue;
        const p = JSON.parse(raw) as Partial<ByokProviderConfig>;
        if (!isRecord(p)) continue;
        const protocol: ByokProtocol = p.protocol === "openai-compatible" || p.protocol === "gemini" || p.protocol === "anthropic" ? p.protocol : "gemini";
        this.config = ByokConfigPolicyVO.fromConfig({
          protocol,
          endpointUrl: typeof p.endpointUrl === "string" ? p.endpointUrl : "",
          model: typeof p.model === "string" ? p.model : "",
          apiKey: typeof p.apiKey === "string" ? p.apiKey : "",
          storageMode: mode,
        }).config;
        return;
      } catch { /* ignore corrupt storage entries */ }
    }
  }

  private persistIfOptedIn(): void {
    const store = safeStorage(this.config.storageMode);
    if (!store) return;
    try { store.setItem(STORAGE_KEY, JSON.stringify(this.config)); } catch { /* fall back to memory */ }
  }

  private removePersisted(mode: ByokStorageMode): void {
    const store = safeStorage(mode);
    if (!store) return;
    try { store.removeItem(STORAGE_KEY); } catch { /* ignore */ }
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, testId?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (testId) node.dataset.testid = testId;
  return node;
}

function labeledField(labelText: string, control: HTMLElement): HTMLLabelElement {
  const label = el("label", "jiwa-agent-field"); const span = el("span", "jiwa-agent-label"); span.textContent = labelText; label.append(span, control); return label;
}

function mkBtn(label: string, testId: string, onClick: () => void, extra = ""): HTMLButtonElement {
  const btn = el("button", extra ? `jiwa-btn ${extra}` : "jiwa-btn", testId);
  btn.type = "button";
  btn.textContent = label;
  btn.addEventListener("click", onClick);
  return btn;
}

function mkTab(label: string, testId: string, selected: boolean, onClick: () => void): HTMLButtonElement {
  const btn = el("button", "jiwa-agent-tab", testId);
  btn.type = "button";
  btn.textContent = label;
  btn.setAttribute("role", "tab");
  btn.setAttribute("aria-selected", String(selected));
  btn.addEventListener("click", onClick);
  return btn;
}

function mkStatus(testId: string): HTMLParagraphElement {
  const p = el("p", "jiwa-agent-status", testId); p.setAttribute("role", "status"); p.setAttribute("aria-live", "polite"); return p;
}

function mkStep(t: string): HTMLElement {
  const s = el("div", "jiwa-agent-step"); const h = el("p", "jiwa-agent-step-title"); h.textContent = t; s.appendChild(h); return s;
}

function mkSelect(testId: string, options: readonly (readonly [string, string])[], value: string, onChange: (v: string) => void): HTMLSelectElement {
  const sel = el("select", "jiwa-agent-input", testId);
  for (const [val, text] of options) {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = text;
    sel.appendChild(opt);
  }
  sel.value = value;
  sel.addEventListener("change", () => onChange(sel.value));
  return sel;
}

function mkInput(type: string, testId: string, placeholder: string, value: string, onInput: (v: string) => void): HTMLInputElement {
  const inp = el("input", "jiwa-agent-input", testId);
  inp.type = type;
  inp.placeholder = placeholder;
  inp.value = value;
  if (type === "password") inp.autocomplete = "off";
  inp.addEventListener("input", () => onInput(inp.value));
  return inp;
}

/** Accessible 2-tab Agent Studio modal: BYOK Compose & guided MCP Onboarding with live WASM self-test. */
export class AgentBridgeModalView {
  public readonly root: HTMLElement;
  public readonly vault = new ByokKeyVault();
  private readonly cb: AgentModalCallbacks;
  private activeTab: StudioTabId = "byok";
  private activeClient: McpClientId = "antigravity";
  private lastCopyableError = "";
  private wasOpen = false;
  private selfTestGen = 0;

  private readonly byokTabBtn: HTMLButtonElement;
  private readonly mcpTabBtn: HTMLButtonElement;
  private readonly byokPanel: HTMLElement;
  private readonly mcpPanel: HTMLElement;
  private instructionInput!: HTMLInputElement;
  private studioStatus!: HTMLParagraphElement;
  private byokSendBtn!: HTMLButtonElement;
  private errorBox!: HTMLDivElement;
  private errorText!: HTMLParagraphElement;
  private clientTabs!: Record<McpClientId, HTMLButtonElement>;
  private installCmdEl!: HTMLElement;
  private configPathEl!: HTMLElement;
  private selfTestStatusEl!: HTMLParagraphElement;
  private selfTestToolsEl!: HTMLUListElement;

  public constructor(cb: AgentModalCallbacks) {
    this.cb = cb;
    this.root = el("div", "jiwa-modal-backdrop jiwa-agent-modal-backdrop", "agent-modal");
    this.root.id = "jiwa-agent-modal";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", "Agent Studio");
    this.root.hidden = true;
    const header = el("div", "jiwa-agent-header");
    const title = el("h2", "jiwa-agent-title");
    title.textContent = "Agent Studio";
    header.append(title, mkBtn("Close", "agent-modal-close-btn", () => this.cb.dispatch({ type: "CloseAgentBridge" })));
    const modeTabs = el("div", "jiwa-agent-tabs");
    modeTabs.setAttribute("role", "tablist");
    modeTabs.setAttribute("aria-label", "Agent Studio modes");
    this.byokTabBtn = mkTab("AI Compose (BYOK)", "agent-tab-byok", true, () => this.switchMode("byok"));
    this.mcpTabBtn = mkTab("Connect Agent (MCP)", "agent-tab-mcp", false, () => this.switchMode("mcp"));
    modeTabs.append(this.byokTabBtn, this.mcpTabBtn);
    this.byokPanel = this.buildByokPanel();
    this.mcpPanel = this.buildMcpPanel();
    const modal = el("div", "jiwa-modal jiwa-agent-modal");
    modal.append(header, modeTabs, this.byokPanel, this.mcpPanel);
    this.root.appendChild(modal);
    this.root.addEventListener("click", (ev) => { if (ev.target === this.root) this.cb.dispatch({ type: "CloseAgentBridge" }); });
    this.selectMcpClient("antigravity");
  }

  public focus(): void {
    this.root.hidden = false;
    if (this.activeTab === "mcp") { this.clientTabs[this.activeClient].focus(); return; }
    this.instructionInput.focus();
  }

  public render(snap: EditorSnapshot): void {
    const vm = AgentModalViewModel.fromSnapshot(snap);
    const isOpen = vm.isOpen();
    this.root.hidden = !isOpen;
    if (!isOpen) {
      this.wasOpen = false;
      this.selfTestGen += 1;
      this.clearErrorDom();
      this.byokSendBtn.disabled = false;
      if (this.studioStatus.textContent === NO_SCORE_BYOK_HINT) this.studioStatus.textContent = "";
      return;
    }
    if (!this.wasOpen) {
      this.wasOpen = true;
      this.switchMode(vm.requestedTab());
    }
    if (document.activeElement !== this.instructionInput && this.instructionInput.value !== snap.agentInstruction) {
      this.instructionInput.value = snap.agentInstruction;
    }
    this.byokSendBtn.disabled = vm.isBusy() || !vm.hasScoreLoaded();
    if (!vm.hasScoreLoaded()) {
      this.studioStatus.textContent = NO_SCORE_BYOK_HINT;
    } else if (this.studioStatus.textContent === NO_SCORE_BYOK_HINT) {
      this.studioStatus.textContent = "";
    }
    if (!vm.hasValidationError()) { this.clearErrorDom(); return; }
    this.errorBox.hidden = false;
    this.errorText.textContent = vm.errorDisplayText();
    this.lastCopyableError = vm.copyableErrorText();
  }

  private clearErrorDom(): void { this.errorBox.hidden = true; this.errorText.textContent = ""; this.lastCopyableError = ""; }

  private buildByokPanel(): HTMLElement {
    const panel = el("section", "jiwa-agent-panel", "agent-panel-byok");
    panel.setAttribute("role", "tabpanel");
    this.instructionInput = mkInput("text", "agent-instruction-input", "e.g., Reharmonize bar 2 cadence to IV-V-I", "", (instruction) => {
      this.cb.dispatch({ type: "UpdateAgentInstruction", instruction });
    });
    const chips = el("div", "jiwa-agent-chips");
    for (const [testId, prompt] of STARTER_CHIPS) {
      chips.appendChild(mkBtn(prompt, testId, () => {
        this.instructionInput.value = prompt;
        this.cb.dispatch({ type: "UpdateAgentInstruction", instruction: prompt });
        this.instructionInput.focus();
      }, "jiwa-agent-chip"));
    }
    this.studioStatus = mkStatus("agent-studio-status");
    this.byokSendBtn = mkBtn("Compose & Preview Diff", "agent-byok-send-btn", () => this.cb.onByokSend(this.vault.readConfig()), "jiwa-btn--primary");
    const actions = el("div", "jiwa-agent-row");
    actions.append(this.studioStatus, this.byokSendBtn);

    this.errorBox = el("div", "jiwa-agent-error", "agent-validation-error");
    this.errorBox.setAttribute("role", "alert");
    this.errorBox.hidden = true;
    this.errorText = el("p", "jiwa-agent-error-text");
    this.errorBox.append(this.errorText, mkBtn("Copy Error", "agent-copy-error-btn", () => { if (this.lastCopyableError) this.cb.onCopyError(this.lastCopyableError); }));

    panel.append(labeledField("Instruction", this.instructionInput), chips, this.buildByokForm(), actions, this.errorBox);
    return panel;
  }

  private buildByokForm(): HTMLElement {
    const cfg = this.vault.readConfig();
    const grid = el("div", "jiwa-agent-grid");
    const presetSel = mkSelect("agent-byok-preset", [["gemini", "Gemini"], ["openai", "OpenAI"], ["anthropic", "Anthropic"], ["custom", "Custom"]], this.vault.resolvePresetId(), (v) => {
      const next = this.vault.applyPreset(v as ByokPresetId);
      protocolSel.value = next.protocol;
      endpointInp.value = next.endpointUrl;
      modelInp.value = next.model;
    });
    const protocolSel = mkSelect("agent-byok-protocol", [["gemini", "Gemini"], ["openai-compatible", "OpenAI-Compatible"], ["anthropic", "Anthropic"]], cfg.protocol, (v) => {
      this.vault.updateConfig({ protocol: v as ByokProtocol }); presetSel.value = this.vault.resolvePresetId();
    });
    const endpointInp = mkInput("url", "agent-byok-endpoint", "https://your-endpoint.example/v1/...", cfg.endpointUrl, (endpointUrl) => {
      this.vault.updateConfig({ endpointUrl }); presetSel.value = this.vault.resolvePresetId();
    });
    const modelInp = mkInput("text", "agent-byok-model", "Model name", cfg.model, (model) => {
      this.vault.updateConfig({ model }); presetSel.value = this.vault.resolvePresetId();
    });
    const apiKeyInp = mkInput("password", "agent-byok-key", "Enter API key", cfg.apiKey, (apiKey) => this.vault.updateConfig({ apiKey }));
    grid.append(
      labeledField("Provider Preset", presetSel), labeledField("Protocol", protocolSel),
      labeledField("Endpoint URL", endpointInp), labeledField("Model", modelInp),
      labeledField("API Key (browser-local)", apiKeyInp),
    );
    const wrap = el("div", "jiwa-agent-form");
    wrap.append(grid, this.buildPersistRow(cfg.storageMode, apiKeyInp));
    return wrap;
  }

  private buildPersistRow(mode: ByokStorageMode, apiKeyInp: HTMLInputElement): HTMLElement {
    const toggle = el("input", "", "agent-byok-persist-toggle");
    toggle.type = "checkbox";
    toggle.checked = mode !== "memory";
    const select = mkSelect("agent-byok-storage-mode", [["memory", "Memory only (default)"], ["session", "Session storage"], ["local", "Local storage"]], mode, (v) => {
      const next = v as ByokStorageMode; toggle.checked = next !== "memory"; this.vault.updateConfig({ storageMode: next });
    });
    toggle.addEventListener("change", () => {
      const next: ByokStorageMode = toggle.checked ? (select.value === "local" ? "local" : "session") : "memory";
      select.value = next; this.vault.updateConfig({ storageMode: next });
    });
    const clearBtn = mkBtn("Clear Key", "agent-byok-clear-key-btn", () => {
      this.vault.clearKey(); apiKeyInp.value = ""; this.studioStatus.textContent = "Stored API key cleared.";
    });
    const row = el("div", "jiwa-agent-row");
    const label = el("label", "jiwa-agent-checkbox");
    const span = document.createElement("span");
    span.textContent = "Remember key";
    label.append(toggle, span);
    row.append(label, select, clearBtn);
    return row;
  }

  private buildMcpPanel(): HTMLElement {
    const panel = el("section", "jiwa-agent-panel", "agent-panel-mcp");
    panel.setAttribute("role", "tabpanel");
    panel.hidden = true;
    const clientBar = el("div", "jiwa-agent-client-tabs");
    clientBar.setAttribute("role", "tablist");
    clientBar.setAttribute("aria-label", "MCP client setup");
    this.clientTabs = {} as Record<McpClientId, HTMLButtonElement>;
    for (const id of MCP_CLIENT_IDS) {
      const btn = mkTab(MCP_CLIENT_CATALOG[id].label, MCP_CLIENT_CATALOG[id].testId, id === "antigravity", () => this.selectMcpClient(id));
      this.clientTabs[id] = btn;
      clientBar.appendChild(btn);
    }
    const step1 = mkStep("1. Install jiwa-cli & configure MCP");
    this.installCmdEl = el("code", "jiwa-agent-code", "agent-mcp-install-cmd");
    const cmdRow = el("div", "jiwa-agent-code-row");
    cmdRow.append(this.installCmdEl, mkBtn("Copy", "agent-mcp-copy-install-btn", () => this.cb.onCopyText(this.installCmdEl.textContent ?? "", "Install command")));
    const manual = el("details", "jiwa-agent-details");
    const summary = document.createElement("summary");
    summary.textContent = "Manual JSON config";
    this.configPathEl = el("p", "jiwa-agent-status", "agent-mcp-config-path");
    const configJsonEl = el("pre", "jiwa-agent-code", "agent-mcp-config-json");
    configJsonEl.textContent = McpOnboardingGuide.manualConfigJson();
    manual.append(summary, this.configPathEl, configJsonEl, mkBtn("Copy JSON", "agent-mcp-copy-config-btn", () => this.cb.onCopyText(configJsonEl.textContent ?? "", "MCP JSON config")));
    step1.append(cmdRow, manual);
    const step2 = mkStep("2. Verify live in-browser MCP tools");
    this.selfTestStatusEl = mkStatus("agent-mcp-selftest-status");
    this.selfTestToolsEl = el("ul", "jiwa-agent-tool-list", "agent-mcp-selftest-tools");
    const testRow = el("div", "jiwa-agent-selftest-row");
    testRow.append(mkBtn("Run Live MCP Self-Test", "agent-mcp-selftest-btn", () => this.runSelfTest(), "jiwa-btn--primary"), this.selfTestStatusEl);
    step2.append(testRow, this.selfTestToolsEl);
    const step3 = mkStep("3. Try your first prompt");
    const starterEl = el("pre", "jiwa-agent-code", "agent-mcp-starter-prompt");
    starterEl.textContent = McpOnboardingGuide.starterPrompt();
    step3.append(starterEl, mkBtn("Copy Starter Prompt", "agent-mcp-copy-starter-btn", () => this.cb.onCopyText(starterEl.textContent ?? "", "Starter prompt")));
    panel.append(clientBar, step1, step2, step3);
    return panel;
  }

  private switchMode(mode: StudioTabId): void {
    this.activeTab = mode;
    const isByok = mode === "byok";
    this.byokTabBtn.setAttribute("aria-selected", String(isByok));
    this.mcpTabBtn.setAttribute("aria-selected", String(!isByok));
    this.byokPanel.hidden = !isByok;
    this.mcpPanel.hidden = isByok;
  }

  private selectMcpClient(client: McpClientId): void {
    this.activeClient = client;
    for (const id of MCP_CLIENT_IDS) this.clientTabs[id].setAttribute("aria-selected", String(id === client));
    const spec = McpOnboardingGuide.clientSpec(client);
    this.installCmdEl.textContent = spec.installCommand;
    this.configPathEl.textContent = `Config path: ${spec.configPath}`;
  }

  private renderSelfTestResult(result: McpSelfTestResult): void {
    this.selfTestToolsEl.replaceChildren();
    if (!result.ok) { this.selfTestStatusEl.textContent = result.message; return; }
    this.selfTestStatusEl.textContent = `${result.tools.length} tools ready.`;
    for (const toolName of result.tools) {
      const li = el("li", "jiwa-agent-tool-pill");
      li.textContent = toolName;
      this.selfTestToolsEl.appendChild(li);
    }
  }

  private runSelfTest(): void {
    const bridge = (globalThis as Record<string, unknown>)["__jiwaMcp"];
    const hasBridge = isRecord(bridge) && typeof bridge["handleMcpRequest"] === "function";
    if (hasBridge || !this.cb.ensureMcpReady) {
      this.renderSelfTestResult(McpOnboardingGuide.runBrowserSelfTest());
      return;
    }
    const gen = ++this.selfTestGen;
    this.selfTestToolsEl.replaceChildren();
    this.selfTestStatusEl.textContent = MCP_WARMING_MSG;
    void this.cb.ensureMcpReady()
      .catch(() => undefined)
      .then(() => {
        if (gen !== this.selfTestGen || this.root.hidden) return;
        this.renderSelfTestResult(McpOnboardingGuide.runBrowserSelfTest());
      });
  }
}
