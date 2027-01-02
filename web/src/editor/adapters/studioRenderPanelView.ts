import {
  STUDIO_RENDER_PROVIDERS, STUDIO_RENDER_STORAGE_MODES, StudioRenderConfigVO,
  type ScoreDTO, type StemExportResult, type StudioRenderConfig, type StudioRenderProvider, type StudioRenderStorageMode,
} from "../../contracts";
import type { EditorSnapshot } from "../domain/actions";
import type { StudioRenderPort } from "../domain/ports";
import { ScoreRevisionFingerprint, StudioRenderPolicy, scrubStudioRenderSecret, type StudioRenderEffect, type StudioRenderState } from "../domain/studioRenderPolicy";

export const STUDIO_RENDER_STORAGE_KEY = "jiwa.studioRender.config.v1";

export interface StudioRenderVaultPort {
  readConfig(): StudioRenderConfig;
  updateConfig(patch: Partial<StudioRenderConfig>): StudioRenderConfig;
  clearKey(): void;
}
export interface StudioRenderAudioElementLike {
  src: string; currentTime: number;
  play(): Promise<void> | void; pause(): void;
  addEventListener(type: "ended", listener: () => void): void;
  removeEventListener(type: "ended", listener: () => void): void;
}
export interface StudioRenderPanelDeps {
  readonly renderPort: StudioRenderPort;
  readonly exportFullScoreWav: () => Promise<StemExportResult>;
  readonly stopScorePlayback: () => void;
  readonly startScorePlayback?: () => void;
  readonly downloadAudioFile: (filename: string, bytes: Uint8Array, mimeType: string) => void;
  readonly getViewportWidth?: () => number;
  readonly createAudioElement?: () => StudioRenderAudioElementLike;
  readonly createObjectUrl?: (blob: Blob) => string;
  readonly revokeObjectUrl?: (url: string) => void;
}

const PROVIDER_LABELS: Readonly<Record<StudioRenderProvider, string>> = { replicate: "Replicate", fal: "Fal.ai", custom: "Custom" };
const STORAGE_LABELS: Readonly<Record<StudioRenderStorageMode, string>> = { memory: "Memory only", session: "This tab (session)", local: "Remember locally" };
const PROVIDER_PLACEHOLDERS: Readonly<Record<StudioRenderProvider, string>> = {
  replicate: "https://your-endpoint.example/v1/predictions",
  fal: "https://your-endpoint.example/v1/audio-render",
  custom: "http://127.0.0.1:8787/render",
};
const SCORE_IDS = new WeakMap<ScoreDTO, number>();
let nextScoreIdentity = 1;

function scoreIdentity(score: ScoreDTO): number {
  const existing = SCORE_IDS.get(score);
  if (existing !== undefined) return existing;
  const id = nextScoreIdentity++;
  SCORE_IDS.set(score, id);
  return id;
}
function getStorage(mode: "session" | "local"): Storage | null {
  try { return typeof window === "undefined" ? null : mode === "session" ? window.sessionStorage : window.localStorage; }
  catch { return null; }
}
function safeRemove(mode: "session" | "local"): void {
  try { getStorage(mode)?.removeItem(STUDIO_RENDER_STORAGE_KEY); } catch { /* ignore */ }
}
function safeReadStored(mode: "session" | "local"): StudioRenderConfig | null {
  try {
    const raw = getStorage(mode)?.getItem(STUDIO_RENDER_STORAGE_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<StudioRenderConfig>;
    return StudioRenderConfigVO.fromConfig({
      provider: StudioRenderConfigVO.isSupportedProvider(p.provider) ? p.provider : "replicate",
      endpointUrl: typeof p.endpointUrl === "string" ? p.endpointUrl : "",
      apiKey: typeof p.apiKey === "string" ? p.apiKey : "",
      storageMode: mode, model: typeof p.model === "string" ? p.model : "",
    }).config;
  } catch { return null; }
}
function safeWriteStored(mode: "session" | "local", cfg: StudioRenderConfig): void {
  try { getStorage(mode)?.setItem(STUDIO_RENDER_STORAGE_KEY, JSON.stringify({ ...cfg, storageMode: mode })); }
  catch { /* ignore quota/private-mode errors */ }
}
function extForMime(mimeType: string | null): string {
  const m = (mimeType ?? "").toLowerCase();
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("flac")) return "flac";
  if (m.includes("webm")) return "webm";
  return m.includes("mp4") || m.includes("aac") ? "m4a" : "wav";
}
function buildDownloadFilename(score: ScoreDTO | null, mimeType: string | null, hint: string | null): string {
  if (hint?.trim()) {
    const clean = hint.trim().replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
    if (clean) return clean;
  }
  const slug = (score?.metadata.title ?? "score").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "score";
  return `${slug}-studio-render.${extForMime(mimeType)}`;
}
function statusLabelForPhase(phase: StudioRenderState["phase"]): string {
  if (phase === "exporting-wav") return "Exporting Score WAV...";
  if (phase === "rendering") return "Rendering Studio Audio...";
  if (phase === "ready") return "Studio Audio Ready";
  if (phase === "cancelled") return "Render Cancelled";
  return phase === "error" ? "Render Failed" : "Idle — ready to render";
}

export class StudioRenderVault implements StudioRenderVaultPort {
  private config: StudioRenderConfig;
  public constructor() {
    this.config = safeReadStored("session") ?? safeReadStored("local") ?? StudioRenderConfigVO.empty("replicate").config;
  }
  public readConfig(): StudioRenderConfig { return { ...this.config }; }
  public updateConfig(patch: Partial<StudioRenderConfig>): StudioRenderConfig {
    const prevMode = this.config.storageMode;
    const next = StudioRenderConfigVO.fromConfig({ ...this.config, ...patch }).config;
    if (prevMode !== next.storageMode) {
      if (prevMode === "session" || prevMode === "local") safeRemove(prevMode);
      if (next.storageMode === "memory") { safeRemove("session"); safeRemove("local"); }
    }
    this.config = next;
    if (next.storageMode === "session") { safeRemove("local"); safeWriteStored("session", next); }
    else if (next.storageMode === "local") { safeRemove("session"); safeWriteStored("local", next); }
    return { ...this.config };
  }
  public clearKey(): void {
    this.config = StudioRenderConfigVO.fromConfig(this.config).withClearedKey().config;
    safeRemove("session"); safeRemove("local");
  }
}

export class StudioRenderPanelViewModel {
  public readonly visible: boolean; public readonly scoreRevisionKey: string;
  public readonly statusText: string; public readonly errorText: string;
  public readonly isBusy: boolean; public readonly canRender: boolean;
  public readonly canAuditionStudio: boolean; public readonly isStale: boolean;
  public readonly downloadFilename: string;

  private constructor(snap: EditorSnapshot, state: StudioRenderState, viewportWidth: number, hasAudio: boolean, promptText: string) {
    this.visible = snap.posture === "arrange" && snap.score !== null && viewportWidth >= 1024;
    this.scoreRevisionKey = snap.score ? `${snap.history.revision}:${scoreIdentity(snap.score)}` : "";
    this.isBusy = state.phase === "exporting-wav" || state.phase === "rendering";
    this.canRender = this.visible && !this.isBusy && promptText.length >= 0;
    this.canAuditionStudio = hasAudio && state.phase === "ready";
    this.isStale = this.canAuditionStudio && state.isStale;
    this.statusText = statusLabelForPhase(state.phase);
    this.errorText = state.error ? state.error.message : "";
    this.downloadFilename = buildDownloadFilename(snap.score, state.renderedMimeType, state.renderedFilenameHint);
    Object.freeze(this);
  }
  public static from(snap: EditorSnapshot, state: StudioRenderState, viewportWidth: number, hasAudio: boolean, promptText: string): StudioRenderPanelViewModel {
    return new StudioRenderPanelViewModel(snap, state, viewportWidth, hasAudio, promptText);
  }
}

export class StudioRenderAuditionController {
  private readonly createAudio: () => StudioRenderAudioElementLike;
  private readonly createUrl: (blob: Blob) => string;
  private readonly revokeUrl: (url: string) => void;
  private readonly onEnded: () => void;
  private audioEl: StudioRenderAudioElementLike | null = null;
  private objectUrl: string | null = null;
  private audioBytes: Uint8Array | null = null;
  private mimeType = "audio/wav";
  private playing = false;
  private readonly handleEnded = () => { this.playing = false; this.onEnded(); };

  public constructor(deps: StudioRenderPanelDeps, onEnded: () => void) {
    this.createAudio = deps.createAudioElement ?? (() => new Audio());
    this.createUrl = deps.createObjectUrl ?? ((blob) => URL.createObjectURL(blob));
    this.revokeUrl = deps.revokeObjectUrl ?? ((url) => URL.revokeObjectURL(url));
    this.onEnded = onEnded;
  }
  public hasAudio(): boolean { return this.audioBytes !== null && this.objectUrl !== null; }
  public isPlaying(): boolean { return this.playing; }
  public getPayload(): { readonly bytes: Uint8Array; readonly mimeType: string } | null {
    return this.audioBytes ? { bytes: this.audioBytes, mimeType: this.mimeType } : null;
  }
  public setAudio(bytes: Uint8Array, mimeType: string): void {
    this.pauseAudio();
    this.revokeCurrentUrl();
    const copy = new Uint8Array(bytes);
    const url = this.createUrl(new Blob([copy], { type: mimeType }));
    if (!this.audioEl) { this.audioEl = this.createAudio(); this.audioEl.addEventListener("ended", this.handleEnded); }
    this.objectUrl = url; this.audioBytes = copy; this.mimeType = mimeType;
    this.audioEl.src = url; this.audioEl.currentTime = 0;
  }
  public play(stopScorePlayback: () => void): void {
    if (!this.audioEl || !this.objectUrl) return;
    stopScorePlayback();
    this.playing = true;
    try {
      const res = this.audioEl.play();
      if (res && typeof res.catch === "function") res.catch(() => { this.playing = false; });
    } catch { this.playing = false; }
  }
  public pauseAudio(): void {
    if (this.audioEl && this.playing) this.audioEl.pause();
    this.playing = false;
  }
  public dispose(): void {
    this.pauseAudio(); this.revokeCurrentUrl();
    if (this.audioEl) { this.audioEl.removeEventListener("ended", this.handleEnded); this.audioEl.src = ""; this.audioEl = null; }
    this.audioBytes = null;
  }
  private revokeCurrentUrl(): void {
    if (this.objectUrl === null) return;
    const url = this.objectUrl; this.objectUrl = null; this.revokeUrl(url);
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, testId?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (testId) node.dataset.testid = testId;
  if (text !== undefined) node.textContent = text;
  return node;
}
function fillSelect<T extends string>(sel: HTMLSelectElement, items: readonly T[], labels: Readonly<Record<T, string>>, value: T): void {
  for (const item of items) { const opt = document.createElement("option"); opt.value = item; opt.textContent = labels[item]; sel.appendChild(opt); }
  sel.value = value;
}
function labeledField(labelText: string, control: HTMLElement): HTMLLabelElement {
  const wrap = el("label", "jiwa-studio-render-field");
  wrap.append(el("span", "jiwa-studio-render-label", undefined, labelText), control);
  return wrap;
}
function mkBtn(cls: string, testId: string, text: string, onClick: () => void): HTMLButtonElement {
  const btn = el("button", cls, testId, text); btn.type = "button"; btn.addEventListener("click", onClick); return btn;
}

export class StudioRenderPanelView {
  public readonly root: HTMLElement;
  private readonly deps: StudioRenderPanelDeps;
  private readonly vault: StudioRenderVaultPort;
  private readonly audition: StudioRenderAuditionController;
  private readonly bodyEl: HTMLDivElement;
  private readonly providerSel: HTMLSelectElement;
  private readonly endpointInput: HTMLInputElement;
  private readonly keyInput: HTMLInputElement;
  private readonly storageSel: HTMLSelectElement;
  private readonly promptInput: HTMLTextAreaElement;
  private readonly renderBtn: HTMLButtonElement;
  private readonly cancelBtn: HTMLButtonElement;
  private readonly statusEl: HTMLParagraphElement;
  private readonly errorEl: HTMLParagraphElement;
  private readonly staleBadge: HTMLSpanElement;
  private readonly trackScoreBtn: HTMLButtonElement;
  private readonly trackStudioBtn: HTMLButtonElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly downloadBtn: HTMLButtonElement;
  private state: StudioRenderState = StudioRenderPolicy.initialState();
  private lastSnap: EditorSnapshot | null = null;
  private pendingScoreRev: ScoreRevisionFingerprint | null = null;
  private activeAbort: AbortController | null = null;
  private disposed = false;

  public constructor(deps: StudioRenderPanelDeps, vault?: StudioRenderVaultPort) {
    this.deps = deps;
    this.vault = vault ?? new StudioRenderVault();
    this.audition = new StudioRenderAuditionController(deps, () => { this.applyTransition({ type: "StudioAudioEnded" }); this.syncUi(); });
    const cfg = this.vault.readConfig();
    this.root = el("section", "jiwa-studio-render-panel", "studio-render-panel");
    this.root.setAttribute("aria-label", "Studio Audio Render"); this.root.hidden = true;
    this.bodyEl = el("div", "jiwa-studio-render-body");

    this.providerSel = el("select", "jiwa-studio-render-control", "studio-render-provider");
    fillSelect(this.providerSel, STUDIO_RENDER_PROVIDERS, PROVIDER_LABELS, cfg.provider);
    this.providerSel.addEventListener("change", () => {
      const next = this.vault.updateConfig({ provider: this.providerSel.value as StudioRenderProvider });
      this.endpointInput.placeholder = PROVIDER_PLACEHOLDERS[next.provider];
    });

    this.endpointInput = el("input", "jiwa-studio-render-control", "studio-render-endpoint");
    this.endpointInput.type = "url"; this.endpointInput.autocomplete = "off";
    this.endpointInput.placeholder = PROVIDER_PLACEHOLDERS[cfg.provider]; this.endpointInput.value = cfg.endpointUrl;
    this.endpointInput.addEventListener("input", () => this.vault.updateConfig({ endpointUrl: this.endpointInput.value }));

    this.keyInput = el("input", "jiwa-studio-render-control", "studio-render-key");
    this.keyInput.type = "password"; this.keyInput.autocomplete = "off";
    this.keyInput.placeholder = "BYOK API key"; this.keyInput.value = cfg.apiKey;
    this.keyInput.addEventListener("input", () => this.vault.updateConfig({ apiKey: this.keyInput.value }));

    this.storageSel = el("select", "jiwa-studio-render-control", "studio-render-storage");
    fillSelect(this.storageSel, STUDIO_RENDER_STORAGE_MODES, STORAGE_LABELS, cfg.storageMode);
    this.storageSel.addEventListener("change", () => this.vault.updateConfig({ storageMode: this.storageSel.value as StudioRenderStorageMode }));

    const clearKeyBtn = mkBtn("jiwa-btn jiwa-studio-render-secondary", "studio-render-clear-key-btn", "Clear Key", () => { this.vault.clearKey(); this.keyInput.value = ""; });
    const keyRow = el("div", "jiwa-studio-render-row"); keyRow.append(this.storageSel, clearKeyBtn);

    this.promptInput = el("textarea", "jiwa-studio-render-control jiwa-studio-render-prompt", "studio-render-prompt");
    this.promptInput.rows = 3; this.promptInput.placeholder = "Describe acoustic timbre, hall reverb, and phrasing...";

    this.renderBtn = mkBtn("jiwa-btn jiwa-studio-render-primary", "studio-render-btn", "Render Studio Audio", () => this.handleRenderClick());
    this.cancelBtn = mkBtn("jiwa-btn jiwa-studio-render-secondary", "studio-render-cancel-btn", "Cancel", () => { this.applyTransition({ type: "CancelRender" }); this.syncUi(); });
    this.cancelBtn.hidden = true;
    const actionRow = el("div", "jiwa-studio-render-row"); actionRow.append(this.renderBtn, this.cancelBtn);

    this.statusEl = el("p", "jiwa-studio-render-status", "studio-render-status", "Idle — ready to render");
    this.statusEl.setAttribute("role", "status"); this.statusEl.setAttribute("aria-live", "polite");
    this.errorEl = el("p", "jiwa-studio-render-error", "studio-render-error", "");
    this.errorEl.setAttribute("role", "alert"); this.errorEl.setAttribute("aria-live", "assertive"); this.errorEl.hidden = true;
    this.staleBadge = el("span", "jiwa-studio-render-stale", "studio-render-stale-badge", "Score changed"); this.staleBadge.hidden = true;

    this.trackScoreBtn = mkBtn("jiwa-btn jiwa-studio-render-seg", "studio-render-track-score", "Score Samples", () => { this.applyTransition({ type: "SelectAuditionTrack", track: "score-samples" }); this.syncUi(); });
    this.trackStudioBtn = mkBtn("jiwa-btn jiwa-studio-render-seg", "studio-render-track-studio", "Studio Render", () => { this.applyTransition({ type: "SelectAuditionTrack", track: "studio-render" }); this.syncUi(); });
    this.trackStudioBtn.disabled = true;
    const trackRow = el("div", "jiwa-studio-render-seg-row"); trackRow.append(this.trackScoreBtn, this.trackStudioBtn);

    this.playBtn = mkBtn("jiwa-btn jiwa-studio-render-secondary", "studio-render-play-btn", "Play", () => this.handlePlayClick());
    this.downloadBtn = mkBtn("jiwa-btn jiwa-studio-render-secondary", "studio-render-download-btn", "Download Audio", () => this.handleDownloadClick());
    this.downloadBtn.disabled = true;
    const transportRow = el("div", "jiwa-studio-render-row"); transportRow.append(this.playBtn, this.downloadBtn);

    this.bodyEl.append(
      labeledField("Provider", this.providerSel), labeledField("Endpoint URL", this.endpointInput),
      labeledField("API Key", this.keyInput), keyRow, labeledField("Style Prompt", this.promptInput),
      actionRow, this.statusEl, this.staleBadge, this.errorEl, trackRow, transportRow,
    );
  }

  public render(snap: EditorSnapshot): void {
    if (this.disposed) return;
    this.lastSnap = snap;
    if (snap.posture !== "arrange" || snap.score === null) {
      this.applyTransition({ type: "LeaveArrangeOrUnloadScore" });
      this.root.hidden = true; this.root.replaceChildren(); return;
    }
    if (this.resolveViewportWidth() < 1024) {
      this.pauseAudio(); this.root.hidden = true; this.root.replaceChildren(); return;
    }
    this.applyTransition({ type: "ScoreRevisionChanged", currentRevision: ScoreRevisionFingerprint.of(snap.history.revision, snap.score) });
    this.root.hidden = false;
    if (this.bodyEl.parentElement !== this.root) this.root.appendChild(this.bodyEl);
    this.syncUi();
  }

  public pauseAudio(): void {
    this.applyTransition({ type: "PauseStudioAudio" }); this.audition.pauseAudio(); this.syncUi();
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true; this.applyTransition({ type: "Dispose" });
    this.abortActiveRequest(); this.audition.dispose();
    this.root.hidden = true; this.root.replaceChildren();
  }

  private resolveViewportWidth(): number {
    return this.deps.getViewportWidth?.() ?? (typeof window !== "undefined" ? window.innerWidth : 1200);
  }
  private handleRenderClick(): void {
    if (this.disposed || !this.lastSnap?.score) return;
    const config = this.vault.updateConfig({
      provider: this.providerSel.value as StudioRenderProvider, endpointUrl: this.endpointInput.value,
      apiKey: this.keyInput.value, storageMode: this.storageSel.value as StudioRenderStorageMode,
    });
    this.applyTransition({ type: "StartRender", config, stylePrompt: this.promptInput.value, scoreRevision: ScoreRevisionFingerprint.of(this.lastSnap.history.revision, this.lastSnap.score) });
    this.syncUi();
  }
  private handlePlayClick(): void {
    if (this.disposed) return;
    if (this.state.auditionTrack === "studio-render" && this.audition.hasAudio()) {
      this.applyTransition({ type: this.audition.isPlaying() ? "PauseStudioAudio" : "PlayStudioAudio" });
    } else { this.pauseAudio(); this.deps.startScorePlayback?.(); }
    this.syncUi();
  }
  private handleDownloadClick(): void {
    const payload = this.audition.getPayload();
    if (!payload || !this.lastSnap) return;
    const vm = StudioRenderPanelViewModel.from(this.lastSnap, this.state, this.resolveViewportWidth(), true, this.promptInput.value);
    this.deps.downloadAudioFile(vm.downloadFilename, payload.bytes, payload.mimeType);
  }
  private applyTransition(cmd: Parameters<typeof StudioRenderPolicy.reduce>[1]): void {
    const { state, effects } = StudioRenderPolicy.reduce(this.state, cmd);
    this.state = state;
    for (const eff of effects) this.runEffect(eff);
  }
  private runEffect(eff: StudioRenderEffect): void {
    if (eff.type === "AbortInFlight") { this.abortActiveRequest(); return; }
    if (eff.type === "StopScoreSamples") { this.deps.stopScorePlayback(); return; }
    if (eff.type === "StartStudioAudio") { this.audition.play(this.deps.stopScorePlayback); return; }
    if (eff.type === "PauseStudioAudio") { this.audition.pauseAudio(); return; }
    if (eff.type === "RevokeAudioUrl") { this.audition.dispose(); return; }
    if (eff.type === "ExportScoreWav") { this.pendingScoreRev = eff.scoreRevision; void this.executeExportWav(eff); return; }
    if (eff.type === "InvokeStudioRender") { void this.executeRender(eff); }
  }
  private async executeExportWav(eff: Extract<StudioRenderEffect, { readonly type: "ExportScoreWav" }>): Promise<void> {
    this.abortActiveRequest();
    const ctrl = new AbortController(); this.activeAbort = ctrl;
    try {
      const exp = await this.deps.exportFullScoreWav();
      if (this.disposed || ctrl.signal.aborted || this.state.requestToken !== eff.requestToken) return;
      this.applyTransition({ type: "WavExported", requestToken: eff.requestToken, config: eff.config, stylePrompt: eff.stylePrompt, wavBytes: exp.wavBytes, sampleRate: exp.sampleRate, durationSec: exp.durationSec });
    } catch (err: unknown) {
      if (this.disposed || ctrl.signal.aborted || this.state.requestToken !== eff.requestToken) return;
      const msg = scrubStudioRenderSecret(err instanceof Error && err.message ? err.message : "Failed to export WAV.", eff.config.apiKey);
      this.applyTransition({ type: "WavExportFailed", requestToken: eff.requestToken, error: { stage: "export", code: "ErrWavExportFailed", message: msg } });
    } finally { this.syncUi(); }
  }
  private async executeRender(eff: Extract<StudioRenderEffect, { readonly type: "InvokeStudioRender" }>): Promise<void> {
    const ctrl = this.activeAbort ?? new AbortController(); this.activeAbort = ctrl;
    const revAtStart = this.pendingScoreRev ?? ScoreRevisionFingerprint.of(this.lastSnap?.history.revision ?? 0, this.lastSnap?.score ?? null);
    try {
      const res = await this.deps.renderPort.renderAudio({ ...eff.request, signal: ctrl.signal });
      if (this.disposed || this.state.requestToken !== eff.requestToken) return;
      if (res.ok) {
        this.audition.setAudio(res.audioBytes, res.mimeType);
        const curRev = this.lastSnap?.score ? ScoreRevisionFingerprint.of(this.lastSnap.history.revision, this.lastSnap.score) : revAtStart;
        this.applyTransition({ type: "RenderSucceeded", requestToken: eff.requestToken, provider: res.provider, mimeType: res.mimeType, filenameHint: res.filenameHint, renderedRevision: revAtStart, currentRevision: curRev });
      } else if (res.error.stage === "cancelled") { this.applyTransition({ type: "CancelRender" }); }
      else { this.applyTransition({ type: "RenderFailed", requestToken: eff.requestToken, error: res.error, apiKey: eff.request.config.apiKey }); }
    } catch (err: unknown) {
      if (this.disposed || this.state.requestToken !== eff.requestToken) return;
      const msg = scrubStudioRenderSecret(err instanceof Error && err.message ? err.message : "Studio render failed.", eff.request.config.apiKey);
      this.applyTransition({ type: "RenderFailed", requestToken: eff.requestToken, error: { stage: "network", code: "ErrRenderUnexpected", message: msg }, apiKey: eff.request.config.apiKey });
    } finally { if (this.activeAbort === ctrl) this.activeAbort = null; this.syncUi(); }
  }
  private abortActiveRequest(): void {
    if (this.activeAbort) { const ctrl = this.activeAbort; this.activeAbort = null; ctrl.abort(); }
  }
  private syncUi(): void {
    if (!this.lastSnap) return;
    const vm = StudioRenderPanelViewModel.from(this.lastSnap, this.state, this.resolveViewportWidth(), this.audition.hasAudio(), this.promptInput.value);
    this.renderBtn.disabled = !vm.canRender; this.cancelBtn.hidden = !vm.isBusy;
    this.statusEl.textContent = vm.statusText;
    this.errorEl.textContent = vm.errorText; this.errorEl.hidden = vm.errorText.length === 0;
    this.staleBadge.hidden = !vm.isStale;
    this.trackStudioBtn.disabled = !vm.canAuditionStudio; this.downloadBtn.disabled = !vm.canAuditionStudio;
    const studioActive = this.state.auditionTrack === "studio-render";
    this.trackScoreBtn.setAttribute("aria-pressed", String(!studioActive));
    this.trackStudioBtn.setAttribute("aria-pressed", String(studioActive));
    this.playBtn.textContent = studioActive && this.audition.isPlaying() ? "Pause" : "Play";
  }
}
