import type {
  EditorClearLocalSoundFontResult, EditorLoadLocalSoundFontResult, EditorLocalSoundFontMetadata,
  EditorSoundEngineActivationResult, EditorSoundEngineFallbackReason, EditorSoundEngineId,
  EditorSoundEnginePhase, EditorSoundEngineStatus,
} from "./editorSoundEnginePort";

export const SOUND_ENGINE_STORAGE_KEY = "jiwa.soundEngine.v1";
export const MAX_LOCAL_SOUNDFONT_BYTES = 128 * 1024 * 1024;
const SOUNDFONT_EXT_RE = /\.(sf2|sf3)$/i;

const ENGINE_OPTIONS: readonly { readonly id: EditorSoundEngineId; readonly label: string; readonly testId: string }[] = [
  { id: "fast-offline", label: "Fast Offline", testId: "sound-engine-mode-fast-offline" },
  { id: "studio-samples", label: "Studio Samples", testId: "sound-engine-mode-studio-samples" },
  { id: "cc0-acoustic", label: "CC0 Acoustic", testId: "sound-engine-mode-cc0-acoustic" },
  { id: "soundfont", label: "SoundFont", testId: "sound-engine-mode-soundfont" },
];
const ENGINE_LABELS: Readonly<Record<EditorSoundEngineId, string>> = {
  "fast-offline": "Fast Offline", "studio-samples": "Studio Samples",
  "cc0-acoustic": "CC0 Acoustic", soundfont: "SoundFont",
};
const VALID_ENGINE_IDS = new Set<string>(ENGINE_OPTIONS.map((o) => o.id));
const FALLBACK_COPY: Readonly<Record<EditorSoundEngineFallbackReason, string>> = {
  "force-synth-locked": "Locked to offline synth by configuration", "not-registered": "Engine unavailable",
  "load-failed": "Failed to load soundbank", "activation-failed": "Failed to activate engine",
  offline: "Offline — soundbank unreachable", "http-error": "Soundbank server returned an error",
  timeout: "Soundbank load timed out", "invalid-manifest": "Invalid soundbank manifest",
  cancelled: "Switch cancelled", disposed: "Player disposed",
};

export interface LocalSoundFontFileLike { readonly name: string; readonly size: number; }
export type LocalSoundFontValidationResult =
  | { readonly ok: true; readonly name: string; readonly size: number; readonly format: "sf2" | "sf3" }
  | { readonly ok: false; readonly code: "missing-file" | "unsupported-extension" | "empty-file" | "size-limit-exceeded"; readonly message: string };

/** Pure pre-read Specification enforcing .sf2/.sf3 extension and 1 B .. 128 MiB bounds. */
export class LocalSoundFontFileSpec {
  public static isSupportedExtension(name: string): boolean { return SOUNDFONT_EXT_RE.test(name.trim()); }
  public static formatBytes(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  public static validate(file: LocalSoundFontFileLike | null | undefined): LocalSoundFontValidationResult {
    if (!file) return { ok: false, code: "missing-file", message: "No SoundFont file selected." };
    const trimmed = file.name.trim();
    if (!SOUNDFONT_EXT_RE.test(trimmed)) return { ok: false, code: "unsupported-extension", message: "Unsupported file type. Choose a .sf2 or .sf3 SoundFont file." };
    if (!Number.isFinite(file.size) || file.size <= 0) return { ok: false, code: "empty-file", message: "Selected SoundFont file is empty (0 B)." };
    if (file.size > MAX_LOCAL_SOUNDFONT_BYTES) return { ok: false, code: "size-limit-exceeded", message: "SoundFont file exceeds the 128 MiB limit." };
    return { ok: true, name: file.name, size: file.size, format: trimmed.toLowerCase().endsWith(".sf3") ? "sf3" : "sf2" };
  }
}

/** Immutable Value Object validating persisted jiwa.soundEngine.v1 identifiers. */
export class SoundEnginePreferenceVO {
  private readonly value: EditorSoundEngineId;
  private constructor(value: EditorSoundEngineId) { this.value = value; Object.freeze(this); }
  public static isValid(raw: unknown): raw is EditorSoundEngineId { return typeof raw === "string" && VALID_ENGINE_IDS.has(raw); }
  public static parse(raw: unknown): SoundEnginePreferenceVO | null { return SoundEnginePreferenceVO.isValid(raw) ? new SoundEnginePreferenceVO(raw) : null; }
  public engineId(): EditorSoundEngineId { return this.value; }
}

export interface SoundEngineLocalNotice {
  readonly kind: "error" | "info";
  readonly message: string;
  readonly fallbackReason?: EditorSoundEngineFallbackReason;
}
export interface SoundEngineUiSnapshot {
  readonly status: EditorSoundEngineStatus;
  readonly localMeta: EditorLocalSoundFontMetadata | null;
  readonly savedEngine: EditorSoundEngineId | null;
  readonly localNotice: SoundEngineLocalNotice | null;
  readonly pendingMode: EditorSoundEngineId | null;
  readonly dragDepth: number;
  readonly requestGen: number;
}
export interface SettleResult {
  readonly accepted: boolean;
  readonly shouldPersist: boolean;
  readonly persistEngineId?: EditorSoundEngineId;
}

/** Pure generation-fenced UI state machine for engine switching and local SoundFont flows. */
export class SoundEngineUiStateMachine {
  private state: SoundEngineUiSnapshot;
  public constructor(status: EditorSoundEngineStatus, localMeta: EditorLocalSoundFontMetadata | null, savedEngine: EditorSoundEngineId | null) {
    this.state = { status, localMeta, savedEngine, localNotice: null, pendingMode: null, dragDepth: 0, requestGen: 0 };
  }
  public snapshot(): SoundEngineUiSnapshot { return Object.freeze({ ...this.state }); }
  public isCurrentGeneration(gen: number): boolean { return gen === this.state.requestGen; }
  public beginModeSwitch(id: EditorSoundEngineId): number { const gen = this.state.requestGen + 1; this.state = { ...this.state, requestGen: gen, pendingMode: id, localNotice: null }; return gen; }
  private setSettled(status: EditorSoundEngineStatus, localMeta: EditorLocalSoundFontMetadata | null, localNotice: SoundEngineLocalNotice | null, savedEngine?: EditorSoundEngineId): void {
    this.state = { ...this.state, pendingMode: null, status, localMeta, localNotice, ...(savedEngine ? { savedEngine } : {}) };
  }
  public settleModeSwitch(
    gen: number, _id: EditorSoundEngineId, result: EditorSoundEngineActivationResult,
    pulledStatus: EditorSoundEngineStatus, pulledLocalMeta: EditorLocalSoundFontMetadata | null
  ): SettleResult {
    if (gen !== this.state.requestGen) return { accepted: false, shouldPersist: false };
    if (result.ok) {
      this.setSettled(pulledStatus, pulledLocalMeta, null, result.activeEngineId);
      return { accepted: true, shouldPersist: true, persistEngineId: result.activeEngineId };
    }
    const notice: SoundEngineLocalNotice | null = pulledStatus.phase !== "fallback" && result.reason !== "cancelled"
      ? { kind: "error", message: result.detail, fallbackReason: result.reason } : null;
    this.setSettled(pulledStatus, pulledLocalMeta, notice);
    return { accepted: true, shouldPersist: false };
  }
  public beginLocalLoad(): number { const gen = this.state.requestGen + 1; this.state = { ...this.state, requestGen: gen, pendingMode: "soundfont", localNotice: null, dragDepth: 0 }; return gen; }
  public settleLocalLoad(
    gen: number, result: EditorLoadLocalSoundFontResult,
    pulledStatus: EditorSoundEngineStatus, pulledLocalMeta: EditorLocalSoundFontMetadata | null
  ): SettleResult {
    if (gen !== this.state.requestGen) return { accepted: false, shouldPersist: false };
    if (result.ok && result.activation && !result.activation.ok) {
      this.setSettled(pulledStatus, pulledLocalMeta, { kind: "error", message: result.activation.detail, fallbackReason: result.activation.reason });
      return { accepted: true, shouldPersist: false };
    }
    if (result.ok) {
      this.setSettled(pulledStatus, pulledLocalMeta, null, "soundfont");
      return { accepted: true, shouldPersist: true, persistEngineId: "soundfont" };
    }
    const fallbackReason = result.reason === "force-synth-locked" ? "force-synth-locked" : undefined;
    this.setSettled(pulledStatus, pulledLocalMeta, { kind: "error", message: result.detail, fallbackReason });
    return { accepted: true, shouldPersist: false };
  }
  public beginLocalClear(): number { const gen = this.state.requestGen + 1; this.state = { ...this.state, requestGen: gen, localNotice: null }; return gen; }
  public settleLocalClear(
    gen: number, result: EditorClearLocalSoundFontResult,
    pulledStatus: EditorSoundEngineStatus, pulledLocalMeta: EditorLocalSoundFontMetadata | null
  ): SettleResult {
    if (gen !== this.state.requestGen) return { accepted: false, shouldPersist: false };
    const notice: SoundEngineLocalNotice | null = !result.ok ? { kind: "error", message: result.detail }
      : result.activation && !result.activation.ok ? { kind: "error", message: result.activation.detail, fallbackReason: result.activation.reason } : null;
    this.setSettled(pulledStatus, pulledLocalMeta, notice);
    return { accepted: true, shouldPersist: false };
  }
  public applyStatusPush(status: EditorSoundEngineStatus, localMeta: EditorLocalSoundFontMetadata | null): void {
    this.state = {
      ...this.state, status, localMeta,
      pendingMode: status.phase !== "loading" ? null : this.state.pendingMode,
      localNotice: status.phase === "ready" || status.phase === "loading" ? null : this.state.localNotice,
    };
  }
  public recordPreReadError(genOrMsg: string | number, maybeMsg?: string): void {
    const message = typeof genOrMsg === "number" ? maybeMsg ?? "" : genOrMsg;
    if (typeof genOrMsg === "number" && genOrMsg !== this.state.requestGen) return;
    this.state = {
      ...this.state,
      pendingMode: typeof genOrMsg === "number" ? null : this.state.pendingMode,
      dragDepth: 0,
      localNotice: { kind: "error", message },
    };
  }
  public dragEnter(): void { this.state = { ...this.state, dragDepth: this.state.dragDepth + 1 }; }
  public dragLeave(): void { this.state = { ...this.state, dragDepth: Math.max(0, this.state.dragDepth - 1) }; }
  public resetDrag(): void { this.state = { ...this.state, dragDepth: 0 }; }
}

export interface SoundEngineButtonState { readonly active: boolean; readonly loading: boolean; }
export interface SoundEngineStatusAttributes {
  readonly engine: EditorSoundEngineId;
  readonly phase: EditorSoundEnginePhase;
  readonly fallbackReason: EditorSoundEngineFallbackReason | null;
  readonly savedEngine: EditorSoundEngineId | null;
}

function buildStatusText(snap: SoundEngineUiSnapshot): string {
  const activeLabel = ENGINE_LABELS[snap.status.activeEngineId];
  if (snap.localNotice) {
    if (snap.localNotice.fallbackReason === "force-synth-locked") return `${activeLabel} (locked: ${FALLBACK_COPY["force-synth-locked"]})`;
    return snap.localNotice.fallbackReason ? `Fallback to ${activeLabel}: ${snap.localNotice.message}` : `Local SoundFont error: ${snap.localNotice.message}`;
  }
  if (snap.status.phase === "loading") {
    const p = snap.status.progress;
    const suffix = p && p.fraction !== null ? ` ${Math.round(Math.max(0, Math.min(1, p.fraction)) * 100)}%`
      : p && p.totalBytes === null && p.loadedBytes > 0 ? ` (${LocalSoundFontFileSpec.formatBytes(p.loadedBytes)})` : "";
    return `Loading ${ENGINE_LABELS[snap.status.requestedEngineId]}…${suffix}`;
  }
  if (snap.status.phase === "fallback") {
    const base = snap.status.fallbackReason ? FALLBACK_COPY[snap.status.fallbackReason] : "Engine fallback";
    return `Fallback to ${activeLabel}: ${base}${snap.status.detail ? ` — ${snap.status.detail}` : ""}`;
  }
  const local = snap.status.activeEngineId === "soundfont" && snap.localMeta ? ` — Local: ${snap.localMeta.name}` : "";
  const saved = snap.savedEngine && snap.savedEngine !== snap.status.activeEngineId ? ` (Saved: ${ENGINE_LABELS[snap.savedEngine]})` : "";
  return `Active: ${activeLabel}${local}${saved}`;
}

/** Immutable frozen view-model projecting SoundEngineUiSnapshot into DOM attributes and copy. */
export class SoundEngineStatusViewModel {
  public readonly statusText: string;
  public readonly isDragOver: boolean;
  private readonly snap: SoundEngineUiSnapshot;
  private constructor(snap: SoundEngineUiSnapshot) {
    this.snap = snap;
    this.statusText = buildStatusText(snap);
    this.isDragOver = snap.dragDepth > 0;
    Object.freeze(this);
  }
  public static fromState(snap: SoundEngineUiSnapshot): SoundEngineStatusViewModel { return new SoundEngineStatusViewModel(snap); }
  public buttonState(id: EditorSoundEngineId): SoundEngineButtonState {
    return { active: this.snap.status.activeEngineId === id, loading: (this.snap.status.phase === "loading" && this.snap.status.requestedEngineId === id) || this.snap.pendingMode === id };
  }
  public statusAttributes(): SoundEngineStatusAttributes {
    return {
      engine: this.snap.status.activeEngineId,
      phase: this.snap.localNotice?.fallbackReason === "force-synth-locked" ? "fallback" : this.snap.status.phase,
      fallbackReason: this.snap.localNotice?.fallbackReason ?? this.snap.status.fallbackReason ?? null,
      savedEngine: this.snap.savedEngine,
    };
  }
  public hasLocalBank(): boolean { return this.snap.localMeta !== null; }
  public localMetaText(): string {
    const m = this.snap.localMeta;
    if (!m) return "No local SoundFont loaded (private in browser)";
    return `${m.name} · ${m.format.toUpperCase()} · ${m.presetCount} ${m.presetCount === 1 ? "preset" : "presets"} · ${LocalSoundFontFileSpec.formatBytes(m.bytes)}`;
  }
}

export interface SoundEnginePreferenceStorePort { read(): EditorSoundEngineId | null; write(id: EditorSoundEngineId): void; }
/** Fault-tolerant browser localStorage adapter for jiwa.soundEngine.v1. */
export class BrowserSoundEnginePreferenceStore implements SoundEnginePreferenceStorePort {
  public read(): EditorSoundEngineId | null {
    try { return SoundEnginePreferenceVO.parse(globalThis.localStorage?.getItem(SOUND_ENGINE_STORAGE_KEY))?.engineId() ?? null; }
    catch { return null; }
  }
  public write(id: EditorSoundEngineId): void {
    try { globalThis.localStorage?.setItem(SOUND_ENGINE_STORAGE_KEY, id); }
    catch { /* ignore private-mode or quota errors */ }
  }
}

export interface TimbreSoundEngineSwitchCallbacks {
  readonly getSoundEngineStatus: () => EditorSoundEngineStatus;
  readonly onSelectSoundEngine: (id: EditorSoundEngineId) => Promise<EditorSoundEngineActivationResult>;
}
export interface TimbreLocalSoundFontCallbacks {
  readonly getLocalSoundFont: () => EditorLocalSoundFontMetadata | null;
  readonly onLoadLocalSoundFont: (buffer: ArrayBuffer, name: string) => Promise<EditorLoadLocalSoundFontResult>;
  readonly onClearLocalSoundFont: () => Promise<EditorClearLocalSoundFontResult>;
}
export type TimbreSoundEngineCallbacks = TimbreSoundEngineSwitchCallbacks & TimbreLocalSoundFontCallbacks;

function makeEl<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, testId?: string, text?: string): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag); el.className = className;
  if (testId) el.dataset.testid = testId;
  if (text !== undefined) el.textContent = text;
  return el;
}
function makeButton(className: string, testId: string, label: string, onClick: () => void): HTMLButtonElement {
  const btn = makeEl("button", className, testId, label); btn.type = "button"; btn.addEventListener("click", onClick); return btn;
}

/** DOM adapter for the 4-engine switcher grid, local .sf2/.sf3 dropzone, and live status banner. */
export class TimbreSoundEngineSectionView {
  public readonly root: HTMLDivElement;
  private readonly cb: TimbreSoundEngineCallbacks;
  private readonly store: SoundEnginePreferenceStorePort;
  private readonly machine: SoundEngineUiStateMachine;
  private readonly modeButtons = new Map<EditorSoundEngineId, HTMLButtonElement>();
  private readonly dropzone: HTMLDivElement;
  private readonly fileInput: HTMLInputElement;
  private readonly pickBtn: HTMLButtonElement;
  private readonly clearBtn: HTMLButtonElement;
  private readonly metaEl: HTMLParagraphElement;
  private readonly statusEl: HTMLParagraphElement;

  public constructor(cb: TimbreSoundEngineCallbacks, store?: SoundEnginePreferenceStorePort) {
    this.cb = cb; this.store = store ?? new BrowserSoundEnginePreferenceStore();
    this.machine = new SoundEngineUiStateMachine(cb.getSoundEngineStatus(), cb.getLocalSoundFont(), this.store.read());
    this.root = makeEl("div", "jiwa-sound-engine-section");
    const label = makeEl("span", "jiwa-timbre-field-label", undefined, "Sound Engine");
    const group = makeEl("div", "jiwa-sound-engine-grid", "sound-engine-group");
    group.setAttribute("role", "group"); group.setAttribute("aria-label", "Sound Engine");
    for (const opt of ENGINE_OPTIONS) {
      const btn = makeButton("jiwa-btn jiwa-sound-engine-btn", opt.testId, opt.label, () => { void this.handleModeClick(opt.id); });
      this.modeButtons.set(opt.id, btn); group.appendChild(btn);
    }
    this.dropzone = makeEl("div", "jiwa-soundfont-dropzone", "soundfont-dropzone");
    this.fileInput = makeEl("input", "jiwa-soundfont-file-input", "soundfont-local-file-input");
    this.fileInput.type = "file"; this.fileInput.accept = ".sf2,.sf3"; this.fileInput.setAttribute("aria-label", "Load local SF2 or SF3 SoundFont");
    this.fileInput.addEventListener("change", () => { void this.handleFileSelection(this.fileInput.files?.[0] ?? null, true); });
    const actions = makeEl("div", "jiwa-soundfont-actions");
    this.pickBtn = makeButton("jiwa-btn", "soundfont-local-pick-btn", "Load .sf2/.sf3", () => this.fileInput.click());
    this.clearBtn = makeButton("jiwa-btn", "soundfont-local-clear-btn", "Clear", () => { void this.handleClearClick(); });
    actions.append(this.pickBtn, this.clearBtn);
    this.metaEl = makeEl("p", "jiwa-soundfont-meta", "soundfont-local-meta");
    this.dropzone.append(this.fileInput, actions, this.metaEl);
    this.bindDropzoneEvents();
    this.statusEl = makeEl("p", "jiwa-soundbank-status", "soundbank-status");
    this.statusEl.setAttribute("role", "status"); this.statusEl.setAttribute("aria-live", "polite");
    this.root.append(label, group, this.dropzone, this.statusEl);
    this.render();
  }

  public syncStatus(status: EditorSoundEngineStatus, localMeta: EditorLocalSoundFontMetadata | null): void { this.machine.applyStatusPush(status, localMeta); this.render(); }
  public syncEnabledState(): void {
    for (const btn of this.modeButtons.values()) btn.disabled = false;
    this.fileInput.disabled = false; this.pickBtn.disabled = false; this.clearBtn.disabled = false;
  }
  private bindDropzoneEvents(): void {
    this.dropzone.addEventListener("dragenter", (ev) => { ev.preventDefault(); this.machine.dragEnter(); this.render(); });
    this.dropzone.addEventListener("dragover", (ev) => { ev.preventDefault(); });
    this.dropzone.addEventListener("dragleave", (ev) => { ev.preventDefault(); this.machine.dragLeave(); this.render(); });
    this.dropzone.addEventListener("drop", (ev) => { ev.preventDefault(); this.machine.resetDrag(); void this.handleFileSelection(ev.dataTransfer?.files?.[0] ?? null, false); });
  }
  private async handleModeClick(id: EditorSoundEngineId): Promise<void> {
    const gen = this.machine.beginModeSwitch(id); this.render();
    try {
      const res = await this.cb.onSelectSoundEngine(id);
      const settled = this.machine.settleModeSwitch(gen, id, res, this.cb.getSoundEngineStatus(), this.cb.getLocalSoundFont());
      if (settled.shouldPersist && settled.persistEngineId) this.store.write(settled.persistEngineId);
    } catch (err) {
      this.machine.recordPreReadError(gen, err instanceof Error ? err.message : "Failed to switch sound engine.");
    }
    this.render();
  }
  private async handleFileSelection(file: File | null, resetInput: boolean): Promise<void> {
    try {
      const v = LocalSoundFontFileSpec.validate(file);
      if (!v.ok) { this.machine.recordPreReadError(v.message); this.render(); return; }
      const gen = this.machine.beginLocalLoad(); this.render();
      let buffer: ArrayBuffer;
      try { buffer = await file!.arrayBuffer(); }
      catch (err) { this.machine.recordPreReadError(gen, err instanceof Error ? err.message : "Failed to read SoundFont file."); this.render(); return; }
      if (!this.machine.isCurrentGeneration(gen)) return;
      try {
        const res = await this.cb.onLoadLocalSoundFont(buffer, v.name);
        const settled = this.machine.settleLocalLoad(gen, res, this.cb.getSoundEngineStatus(), this.cb.getLocalSoundFont());
        if (settled.shouldPersist && settled.persistEngineId) this.store.write(settled.persistEngineId);
      } catch (err) {
        this.machine.recordPreReadError(gen, err instanceof Error ? err.message : "Failed to load local SoundFont.");
      }
      this.render();
    } finally { if (resetInput) this.fileInput.value = ""; }
  }
  private async handleClearClick(): Promise<void> {
    const gen = this.machine.beginLocalClear(); this.render();
    try {
      const res = await this.cb.onClearLocalSoundFont();
      this.machine.settleLocalClear(gen, res, this.cb.getSoundEngineStatus(), this.cb.getLocalSoundFont());
    } catch (err) {
      this.machine.recordPreReadError(gen, err instanceof Error ? err.message : "Failed to clear local SoundFont.");
    }
    this.render();
  }
  private render(): void {
    const vm = SoundEngineStatusViewModel.fromState(this.machine.snapshot());
    for (const [id, btn] of this.modeButtons) {
      const st = vm.buttonState(id);
      btn.setAttribute("aria-pressed", st.active ? "true" : "false");
      btn.dataset.active = st.active ? "true" : "false";
      btn.dataset.loading = st.loading ? "true" : "false";
    }
    this.dropzone.classList.toggle("is-dragover", vm.isDragOver);
    this.clearBtn.hidden = !vm.hasLocalBank();
    this.metaEl.textContent = vm.localMetaText();
    this.metaEl.title = vm.localMetaText();
    const attrs = vm.statusAttributes();
    this.statusEl.dataset.engine = attrs.engine;
    this.statusEl.dataset.phase = attrs.phase;
    if (attrs.fallbackReason) this.statusEl.dataset.fallbackReason = attrs.fallbackReason; else delete this.statusEl.dataset.fallbackReason;
    if (attrs.savedEngine) this.statusEl.dataset.savedEngine = attrs.savedEngine; else delete this.statusEl.dataset.savedEngine;
    this.statusEl.textContent = vm.statusText;
    this.syncEnabledState();
  }
}
