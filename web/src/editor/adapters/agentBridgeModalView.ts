import {
  ByokConfigPolicyVO,
  type ByokProtocol,
  type ByokProviderConfig,
  type ByokRedactedSummary,
  type ByokStorageMode,
} from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";
import { AgentBridgePolicy, AgentPromptPacketBuilder } from "../domain/agentBridgePolicy";

export interface AgentModalCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly onByokSend: (config: ByokProviderConfig) => void;
  readonly onCopyError: (copyableText: string) => void;
}

const STORAGE_KEY = "jiwa.byok.config.v1";

/** Immutable presentation Value Object projecting EditorSnapshot into Agent modal state. */
export class AgentModalViewModel {
  private readonly open: boolean;
  private readonly hasErr: boolean;
  private readonly busy: boolean;
  private readonly errorText: string;
  private readonly errorCopyable: string;

  private constructor(snap: EditorSnapshot) {
    this.open = snap.posture === "arrange" && !snap.rehearsal.readOnlyHashLock && snap.score !== null && snap.agentModalOpen;
    this.hasErr = snap.agentValidationError !== null;
    this.busy = snap.agentBusy;
    this.errorText = snap.agentValidationError
      ? `[${snap.agentValidationError.stage}:${snap.agentValidationError.code}] ${snap.agentValidationError.message}`
      : "";
    this.errorCopyable = snap.agentValidationError ? AgentBridgePolicy.formatCopyableError(snap.agentValidationError) : "";
    Object.freeze(this);
  }

  public static fromSnapshot(snap: EditorSnapshot): AgentModalViewModel { return new AgentModalViewModel(snap); }
  public isOpen(): boolean { return this.open; }
  public hasValidationError(): boolean { return this.hasErr; }
  public isBusy(): boolean { return this.busy; }
  public canSubmitReply(draft: string): boolean { return !this.busy && draft.trim().length > 0; }
  public errorDisplayText(): string { return this.errorText; }
  public copyableErrorText(): string { return this.errorCopyable; }
}

function safeStorage(mode: ByokStorageMode): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return mode === "session" ? window.sessionStorage : mode === "local" ? window.localStorage : null;
  } catch {
    return null;
  }
}

/** Encapsulated BYOK credential vault defaulting strictly to volatile memory. */
export class ByokKeyVault {
  private config: ByokProviderConfig = {
    protocol: "openai-compatible",
    endpointUrl: "",
    model: "",
    apiKey: "",
    storageMode: "memory",
  };

  public constructor() { this.hydrateIfOptedIn(); }
  public readConfig(): ByokProviderConfig { return { ...this.config }; }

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

  public toSanitizedSummary(): ByokRedactedSummary {
    return ByokConfigPolicyVO.fromConfig(this.config).redactedSummary();
  }

  private hydrateIfOptedIn(): void {
    for (const mode of ["session", "local"] as const) {
      const store = safeStorage(mode);
      if (!store) continue;
      try {
        const raw = store.getItem(STORAGE_KEY);
        if (!raw) continue;
        const p = JSON.parse(raw) as Partial<ByokProviderConfig>;
        if (!p || typeof p !== "object") continue;
        this.config = ByokConfigPolicyVO.fromConfig({
          protocol: (p.protocol as ByokProtocol) ?? "openai-compatible",
          endpointUrl: typeof p.endpointUrl === "string" ? p.endpointUrl : "",
          model: typeof p.model === "string" ? p.model : "",
          apiKey: typeof p.apiKey === "string" ? p.apiKey : "",
          storageMode: mode,
        }).config;
        return;
      } catch {
        // Ignore corrupt storage entries safely.
      }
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
  const label = el("label", "jiwa-agent-field");
  const span = el("span", "jiwa-agent-label");
  span.textContent = labelText;
  label.append(span, control);
  return label;
}

function mkBtn(label: string, testId: string, onClick: () => void, primary = false): HTMLButtonElement {
  const btn = el("button", primary ? "jiwa-btn jiwa-btn--primary" : "jiwa-btn", testId);
  btn.type = "button";
  btn.textContent = label;
  btn.addEventListener("click", onClick);
  return btn;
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

/** Accessible BYO-Agent modal with persistent DOM, sync prompt preview, alert & opt-in BYOK drawer. */
export class AgentBridgeModalView {
  public readonly root: HTMLElement;
  public readonly vault = new ByokKeyVault();
  private readonly cb: AgentModalCallbacks;
  private readonly instructionInput: HTMLInputElement;
  private readonly copyStatus: HTMLParagraphElement;
  private readonly previewDetails: HTMLDetailsElement;
  private readonly previewTextarea: HTMLTextAreaElement;
  private readonly replyInput: HTMLTextAreaElement;
  private readonly applyBtn: HTMLButtonElement;
  private readonly errorBox: HTMLDivElement;
  private readonly errorText: HTMLParagraphElement;
  private readonly apiKeyInput: HTMLInputElement;
  private readonly persistToggle: HTMLInputElement;
  private readonly storageModeSelect: HTMLSelectElement;
  private readonly byokSendBtn: HTMLButtonElement;
  private latestSnap: EditorSnapshot | null = null;
  private lastCopyableError = "";

  public constructor(cb: AgentModalCallbacks) {
    this.cb = cb;
    this.root = el("div", "jiwa-modal-backdrop jiwa-agent-modal-backdrop", "agent-modal");
    this.root.id = "jiwa-agent-modal";
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", "BYO-Agent Compose Bridge");
    this.root.hidden = true;

    const modal = el("div", "jiwa-modal jiwa-agent-modal");
    const header = el("div", "jiwa-agent-header");
    const title = el("h2", "jiwa-agent-title");
    title.textContent = "BYO-Agent Compose Bridge";
    header.append(title, mkBtn("Close", "agent-modal-close-btn", () => this.cb.dispatch({ type: "CloseAgentBridge" })));

    this.instructionInput = mkInput(
      "text", "agent-instruction-input", "e.g., Reharmonize bar 2 cadence to IV-V-I", "",
      (instruction) => this.cb.dispatch({ type: "UpdateAgentInstruction", instruction }),
    );
    const copyBtn = mkBtn("Copy Prompt", "agent-copy-prompt-btn", () => {
      this.populatePromptPreviewSync();
      this.cb.dispatch({ type: "CopyAgentPromptRequested" });
    });
    this.copyStatus = el("p", "jiwa-agent-status", "agent-copy-status");
    this.copyStatus.setAttribute("role", "status");
    this.copyStatus.setAttribute("aria-live", "polite");

    this.previewDetails = el("details", "jiwa-agent-preview-details");
    const previewSummary = document.createElement("summary");
    previewSummary.textContent = "Prompt preview";
    this.previewTextarea = el("textarea", "jiwa-agent-textarea jiwa-agent-mono", "agent-prompt-preview");
    this.previewTextarea.readOnly = true;
    this.previewTextarea.rows = 5;
    this.previewDetails.append(previewSummary, this.previewTextarea);

    const promptActions = el("div", "jiwa-agent-row");
    promptActions.append(copyBtn, this.copyStatus);

    this.replyInput = el("textarea", "jiwa-agent-textarea jiwa-agent-mono", "agent-reply-input");
    this.replyInput.rows = 6;
    this.replyInput.placeholder = "Paste raw JSON commands or a fenced JSON block...";
    this.replyInput.addEventListener("input", () => this.cb.dispatch({ type: "UpdateAgentReplyDraft", draft: this.replyInput.value }));

    this.applyBtn = mkBtn(
      "Validate & Preview", "agent-apply-btn",
      () => this.cb.dispatch({ type: "SubmitAgentReply", rawText: this.replyInput.value }), true,
    );

    this.errorBox = el("div", "jiwa-agent-error", "agent-validation-error");
    this.errorBox.setAttribute("role", "alert");
    this.errorBox.hidden = true;
    this.errorText = el("p", "jiwa-agent-error-text");
    this.errorBox.append(
      this.errorText,
      mkBtn("Copy Error", "agent-copy-error-btn", () => { if (this.lastCopyableError) this.cb.onCopyError(this.lastCopyableError); }),
    );

    const cfg = this.vault.readConfig();
    const drawer = el("details", "jiwa-agent-byok-drawer", "agent-byok-drawer");
    const drawerSummary = document.createElement("summary");
    drawerSummary.textContent = "BYOK Provider (Optional, Browser-Local)";

    const protocolSelect = mkSelect(
      "agent-byok-protocol",
      [["openai-compatible", "OpenAI-Compatible"], ["gemini", "Gemini"], ["anthropic", "Anthropic"]],
      cfg.protocol,
      (v) => this.vault.updateConfig({ protocol: v as ByokProtocol }),
    );
    const endpointInput = mkInput(
      "url", "agent-byok-endpoint", "https://your-endpoint.example/v1/...", cfg.endpointUrl,
      (endpointUrl) => this.vault.updateConfig({ endpointUrl }),
    );
    const modelInput = mkInput("text", "agent-byok-model", "Model name", cfg.model, (model) => this.vault.updateConfig({ model }));
    this.apiKeyInput = mkInput("password", "agent-byok-key", "Enter API key", cfg.apiKey, (apiKey) => this.vault.updateConfig({ apiKey }));

    this.persistToggle = el("input", "", "agent-byok-persist-toggle");
    this.persistToggle.type = "checkbox";
    this.persistToggle.checked = cfg.storageMode !== "memory";
    this.storageModeSelect = mkSelect(
      "agent-byok-storage-mode",
      [["memory", "Memory only (default)"], ["session", "Session storage"], ["local", "Local storage"]],
      cfg.storageMode,
      (v) => {
        const mode = v as ByokStorageMode;
        this.persistToggle.checked = mode !== "memory";
        this.vault.updateConfig({ storageMode: mode });
      },
    );
    this.persistToggle.addEventListener("change", () => {
      const next: ByokStorageMode = this.persistToggle.checked
        ? (this.storageModeSelect.value === "local" ? "local" : "session")
        : "memory";
      this.storageModeSelect.value = next;
      this.vault.updateConfig({ storageMode: next });
    });

    const clearKeyBtn = mkBtn("Clear Key", "agent-byok-clear-key-btn", () => {
      this.vault.clearKey();
      this.apiKeyInput.value = "";
      this.copyStatus.textContent = "Stored API key cleared.";
    });
    this.byokSendBtn = mkBtn("Send with BYOK", "agent-byok-send-btn", () => this.cb.onByokSend(this.vault.readConfig()));

    const persistRow = el("div", "jiwa-agent-row");
    const persistLabel = el("label", "jiwa-agent-checkbox");
    const persistSpan = document.createElement("span");
    persistSpan.textContent = "Remember key";
    persistLabel.append(this.persistToggle, persistSpan);
    persistRow.append(persistLabel, this.storageModeSelect);

    const byokActions = el("div", "jiwa-agent-row");
    byokActions.append(clearKeyBtn, this.byokSendBtn);

    drawer.append(
      drawerSummary,
      labeledField("Protocol", protocolSelect),
      labeledField("Endpoint URL", endpointInput),
      labeledField("Model", modelInput),
      labeledField("API Key", this.apiKeyInput),
      persistRow,
      byokActions,
    );

    modal.append(header, labeledField("Instruction", this.instructionInput), promptActions, this.previewDetails, labeledField("Assistant Reply JSON", this.replyInput), this.applyBtn, this.errorBox, drawer);
    this.root.appendChild(modal);
    this.root.addEventListener("click", (ev) => {
      if (ev.target === this.root) this.cb.dispatch({ type: "CloseAgentBridge" });
    });
  }

  public focus(): void {
    this.root.hidden = false;
    this.instructionInput.focus();
  }

  public showCopyOutcome(ok: boolean, previewText: string): void {
    this.previewTextarea.value = previewText;
    if (ok) {
      this.copyStatus.textContent = "Prompt copied to clipboard.";
    } else {
      this.previewDetails.open = true;
      this.copyStatus.textContent = "Clipboard unavailable — copy manually from Prompt preview below.";
    }
  }

  public render(snap: EditorSnapshot): void {
    this.latestSnap = snap;
    const vm = AgentModalViewModel.fromSnapshot(snap);
    this.root.hidden = !vm.isOpen();
    if (!vm.isOpen()) {
      this.errorBox.hidden = true;
      this.errorText.textContent = "";
      this.lastCopyableError = "";
      this.applyBtn.disabled = false;
      this.byokSendBtn.disabled = false;
      return;
    }
    if (document.activeElement !== this.instructionInput && this.instructionInput.value !== snap.agentInstruction) {
      this.instructionInput.value = snap.agentInstruction;
    }
    if (document.activeElement !== this.replyInput && this.replyInput.value !== snap.agentReplyDraft) {
      this.replyInput.value = snap.agentReplyDraft;
    }
    if (snap.agentPromptPreview && this.previewTextarea.value !== snap.agentPromptPreview) {
      this.previewTextarea.value = snap.agentPromptPreview;
    }
    this.applyBtn.disabled = vm.isBusy();
    this.byokSendBtn.disabled = vm.isBusy();
    if (vm.hasValidationError()) {
      this.errorBox.hidden = false;
      this.errorText.textContent = vm.errorDisplayText();
      this.lastCopyableError = vm.copyableErrorText();
    } else {
      this.errorBox.hidden = true;
      this.errorText.textContent = "";
      this.lastCopyableError = "";
    }
  }

  private populatePromptPreviewSync(): void {
    const snap = this.latestSnap;
    if (!snap || !snap.score) return;
    this.previewTextarea.value = AgentPromptPacketBuilder.build(
      snap.score, this.instructionInput.value, snap.activeRulePack, snap.diagnostics,
    ).text;
  }
}
