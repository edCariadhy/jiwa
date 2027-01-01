import type { EditorAction, EditorSnapshot } from "../domain/actions";

export type HeroVoiceRole = "soprano" | "alto" | "tenor" | "bass";

export interface HeroAuditionState {
  readonly playing: boolean;
  readonly loading: boolean;
  readonly spotlight: HeroVoiceRole | null;
}

export interface HeroAuditionCallbacks {
  togglePlay(): void;
  toggleVoice(role: HeroVoiceRole): void;
  stop(): void;
  subscribe(listener: (state: HeroAuditionState) => void): () => void;
}

const VOICE_META: readonly {
  readonly role: HeroVoiceRole;
  readonly short: string;
  readonly label: string;
  readonly colorVar: string;
}[] = [
  { role: "soprano", short: "S", label: "Soprano", colorVar: "var(--v-soprano)" },
  { role: "alto", short: "A", label: "Alto", colorVar: "var(--v-alto)" },
  { role: "tenor", short: "T", label: "Tenor", colorVar: "var(--v-tenor)" },
  { role: "bass", short: "B", label: "Bass", colorVar: "var(--v-bass)" },
];

const TEMPLATE_ITEMS: readonly { readonly label: string; readonly action: EditorAction }[] = [
  { label: "SATB Choir", action: { type: "SelectPreset", preset: "satb-choir" } },
  { label: "SSAATTBB 8-Part", action: { type: "SelectPreset", preset: "ssaattbb-choir" } },
  { label: "SATB + Piano", action: { type: "SelectPreset", preset: "satb-piano" } },
  { label: "Single Melody", action: { type: "SelectPreset", preset: "single-melody" } },
  { label: "String Quartet", action: { type: "SelectPreset", preset: "string-quartet" } },
  { label: "Clarinet + Piano", action: { type: "SelectPreset", preset: "clarinet-piano" } },
];

const SVG_NS = "http://www.w3.org/2000/svg";

function buildPreviewSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "jiwa-hero-preview-svg");
  svg.setAttribute("viewBox", "0 0 420 220");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Miniature four-staff SATB preview of Ode to Joy");

  const staffYs = [24, 72, 120, 168];
  const voiceColors = ["var(--v-soprano)", "var(--v-alto)", "var(--v-tenor)", "var(--v-bass)"];
  const noteXs = [64, 124, 184, 244, 304, 364];
  const noteOffsets = [
    [6, 12, 6, 0, 6, 12],
    [12, 18, 12, 12, 18, 12],
    [18, 12, 18, 12, 6, 12],
    [24, 18, 12, 18, 24, 18],
  ];

  const glow = document.createElementNS(SVG_NS, "rect");
  glow.setAttribute("x", "104");
  glow.setAttribute("y", "14");
  glow.setAttribute("width", "44");
  glow.setAttribute("height", "190");
  glow.setAttribute("rx", "4");
  glow.setAttribute("fill", "var(--accent-spark)");
  glow.setAttribute("fill-opacity", "0.11");
  svg.appendChild(glow);

  const caret = document.createElementNS(SVG_NS, "line");
  caret.setAttribute("x1", "124");
  caret.setAttribute("y1", "14");
  caret.setAttribute("x2", "124");
  caret.setAttribute("y2", "204");
  caret.setAttribute("stroke", "var(--accent-cta)");
  caret.setAttribute("stroke-width", "2");
  svg.appendChild(caret);

  for (let s = 0; s < staffYs.length; s++) {
    const baseY = staffYs[s] ?? 24;
    const offsets = noteOffsets[s] ?? [];
    const fillColor = voiceColors[s] ?? "var(--v-soprano)";
    for (let l = 0; l < 5; l++) {
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", "20");
      line.setAttribute("y1", String(baseY + l * 6));
      line.setAttribute("x2", "400");
      line.setAttribute("y2", String(baseY + l * 6));
      line.setAttribute("stroke", "#94A3B8");
      line.setAttribute("stroke-width", "1");
      svg.appendChild(line);
    }

    const barMid = document.createElementNS(SVG_NS, "line");
    barMid.setAttribute("x1", "214");
    barMid.setAttribute("y1", String(baseY));
    barMid.setAttribute("x2", "214");
    barMid.setAttribute("y2", String(baseY + 24));
    barMid.setAttribute("stroke", "#64748B");
    barMid.setAttribute("stroke-width", "1");
    svg.appendChild(barMid);

    for (let n = 0; n < noteXs.length; n++) {
      const head = document.createElementNS(SVG_NS, "ellipse");
      head.setAttribute("cx", String(noteXs[n] ?? 64));
      head.setAttribute("cy", String(baseY + (offsets[n] ?? 6)));
      head.setAttribute("rx", "5.5");
      head.setAttribute("ry", "4");
      head.setAttribute("fill", fillColor);
      svg.appendChild(head);
    }
  }

  return svg;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, testId?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (testId) node.dataset.testid = testId;
  return node;
}

/**
 * Figma/MuseScore Studio Home landing screen featuring Beethoven's 16-bar Ode to Joy
 * hero audition card and 3 grouped start cards (Templates, Import, AI & MCP).
 * Preserves .jiwa-empty-picker class and 1-arg constructor compatibility.
 */
export class EmptyPresetView {
  public readonly root: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly waveBars: HTMLSpanElement[] = [];
  private readonly voiceButtons = new Map<HeroVoiceRole, HTMLButtonElement>();
  private readonly audition?: HeroAuditionCallbacks;

  public constructor(dispatch: (action: EditorAction) => void, audition?: HeroAuditionCallbacks) {
    this.audition = audition;
    this.root = el("div", "jiwa-empty-picker jiwa-studio-home", "studio-home");
    this.root.hidden = true;

    const hero = el("section", "jiwa-hero");
    const left = el("div", "jiwa-hero-left");

    const eyebrow = el("span", "jiwa-hero-eyebrow");
    eyebrow.textContent = "Offline Choral Studio";

    const title = el("h1", "jiwa-hero-title");
    title.textContent = "Ode to Joy";

    const subtitle = el("p", "jiwa-hero-subtitle");
    subtitle.textContent = "Ludwig van Beethoven · 16 bars · SATB · D Major";

    const auditionCard = el("div", "jiwa-hero-audition-card");

    this.playBtn = el("button", "jiwa-btn jiwa-hero-play-btn", "hero-play-btn");
    this.playBtn.type = "button";
    this.playBtn.setAttribute("aria-pressed", "false");
    this.playBtn.textContent = "▶ Audition";
    this.playBtn.addEventListener("click", () => this.audition?.togglePlay());

    const waveform = el("div", "jiwa-hero-waveform", "hero-waveform");
    waveform.setAttribute("aria-hidden", "true");
    const waveColors = ["var(--v-soprano)", "var(--v-alto)", "var(--v-tenor)", "var(--v-bass)"];
    for (let i = 0; i < 12; i++) {
      const bar = el("span", "jiwa-hero-wave-bar");
      bar.style.background = waveColors[i % waveColors.length] ?? "var(--v-soprano)";
      bar.style.animationDelay = `${(i % 4) * 90}ms`;
      this.waveBars.push(bar);
      waveform.appendChild(bar);
    }

    const voiceRow = el("div", "jiwa-hero-voice-row");
    for (const v of VOICE_META) {
      const vb = el("button", "jiwa-btn jiwa-hero-voice-btn", `hero-audition-${v.role}`);
      vb.type = "button";
      vb.setAttribute("aria-label", `Spotlight ${v.label}`);
      vb.setAttribute("aria-pressed", "false");
      vb.textContent = v.short;
      vb.style.borderColor = v.colorVar;
      vb.addEventListener("click", () => this.audition?.toggleVoice(v.role));
      this.voiceButtons.set(v.role, vb);
      voiceRow.appendChild(vb);
    }
    auditionCard.append(this.playBtn, waveform, voiceRow);

    const ctaRow = el("div", "jiwa-hero-primary-actions");
    const openDemoBtn = el("button", "jiwa-btn jiwa-hero-cta", "hero-open-score-btn");
    openDemoBtn.type = "button";
    openDemoBtn.textContent = "Open Demo: Ode to Joy";
    openDemoBtn.addEventListener("click", () => dispatch({ type: "LoadDemoRequested" }));
    ctaRow.appendChild(openDemoBtn);

    left.append(eyebrow, title, subtitle, auditionCard, ctaRow);

    const previewCard = el("div", "jiwa-hero-preview-card", "hero-preview-card");
    const previewHeader = el("div", "jiwa-hero-preview-header");
    const previewTitle = el("span", "jiwa-hero-preview-title");
    previewTitle.textContent = "Ode to Joy";
    const previewMeta = el("span", "jiwa-hero-preview-meta");
    previewMeta.textContent = "16 bars · SATB · D Major";
    previewHeader.append(previewTitle, previewMeta);

    const legend = el("div", "jiwa-hero-legend");
    for (const v of VOICE_META) {
      const item = el("span", "jiwa-hero-legend-item");
      const swatch = el("span", "jiwa-hero-legend-swatch");
      swatch.style.background = v.colorVar;
      const text = el("span", "");
      text.textContent = v.label;
      item.append(swatch, text);
      legend.appendChild(item);
    }
    previewCard.append(previewHeader, buildPreviewSvg(), legend);
    hero.append(left, previewCard);

    const grid = el("div", "jiwa-studio-home-grid");

    // Card 1: New Templates (6 contiguous presets)
    const templatesCard = el("section", "jiwa-studio-home-card", "studio-home-templates");
    const templatesHeading = el("h2", "jiwa-studio-home-card-title");
    templatesHeading.textContent = "New Templates";
    const templatesList = el("div", "jiwa-studio-home-templates-grid");
    for (const item of TEMPLATE_ITEMS) {
      const b = el("button", "jiwa-btn jiwa-studio-home-action-btn");
      b.type = "button";
      b.textContent = item.label;
      b.addEventListener("click", () => dispatch(item.action));
      templatesList.appendChild(b);
    }
    templatesCard.append(templatesHeading, templatesList);

    // Card 2: Import Score
    const importCard = el("section", "jiwa-studio-home-card", "studio-home-import");
    const importHeading = el("h2", "jiwa-studio-home-card-title");
    importHeading.textContent = "Import Score";
    const importDesc = el("p", "jiwa-studio-home-card-desc");
    importDesc.textContent = "Open local MusicXML, compressed MXL, or Jiwa JSON scores offline.";
    const importActions = el("div", "jiwa-studio-home-card-actions");
    const importXmlBtn = el("button", "jiwa-btn jiwa-studio-home-action-btn", "empty-import-musicxml-btn");
    importXmlBtn.type = "button";
    importXmlBtn.textContent = "Import .musicxml / .mxl";
    importXmlBtn.addEventListener("click", () => dispatch({ type: "ImportMusicXmlRequested" }));
    const importJsonBtn = el("button", "jiwa-btn jiwa-studio-home-action-btn", "empty-import-json-btn");
    importJsonBtn.type = "button";
    importJsonBtn.textContent = "Import .jiwa.json";
    importJsonBtn.addEventListener("click", () => dispatch({ type: "OpenJsonRequested" }));
    importActions.append(importXmlBtn, importJsonBtn);
    importCard.append(importHeading, importDesc, importActions);

    // Card 3: AI & MCP Agents
    const agentCard = el("section", "jiwa-studio-home-card", "studio-home-agent");
    const agentHeading = el("h2", "jiwa-studio-home-card-title");
    agentHeading.textContent = "AI & MCP Agents";
    const agentDesc = el("p", "jiwa-studio-home-card-desc");
    agentDesc.textContent = "Connect Antigravity, Claude, or Cursor to compose and lint scores locally over MCP.";
    const agentActions = el("div", "jiwa-studio-home-card-actions");
    const connectAgentBtn = el("button", "jiwa-btn jiwa-studio-home-action-btn", "hero-connect-agent-btn");
    connectAgentBtn.type = "button";
    connectAgentBtn.textContent = "Connect Agent (MCP)";
    connectAgentBtn.addEventListener("click", () => dispatch({ type: "OpenAgentBridge", initialTab: "mcp" }));
    agentActions.append(connectAgentBtn);
    agentCard.append(agentHeading, agentDesc, agentActions);

    grid.append(templatesCard, importCard, agentCard);
    this.root.append(hero, grid);

    if (this.audition) {
      this.audition.subscribe((state) => this.syncAuditionUi(state));
    }
  }

  public render(snap: EditorSnapshot): void {
    const visible = snap.substate === "EmptyPresetPicker";
    this.root.hidden = !visible;
    if (!visible) {
      this.audition?.stop();
    }
  }

  private syncAuditionUi(state: HeroAuditionState): void {
    const active = state.playing;
    this.playBtn.setAttribute("aria-pressed", String(active));
    this.playBtn.textContent = state.loading ? "Loading…" : active ? "■ Stop" : "▶ Audition";
    for (const bar of this.waveBars) {
      bar.classList.toggle("is-playing", active);
    }
    for (const [role, btn] of this.voiceButtons.entries()) {
      btn.setAttribute("aria-pressed", String(state.spotlight === role));
    }
  }
}
