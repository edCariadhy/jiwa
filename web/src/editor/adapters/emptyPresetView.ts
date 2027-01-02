import type { EditorAction, EditorSnapshot } from "../domain/actions";
import type { HeroAudioSpectrumFrame } from "./heroAuditionController";
import { HeroAudioVisualizer } from "./heroAudioVisualizer";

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
  sampleAudioFrame?(
    freqOut?: Uint8Array,
    waveOut?: Uint8Array,
  ): HeroAudioSpectrumFrame | null;
}

interface VoiceFlowLane {
  readonly role: HeroVoiceRole;
  readonly short: string;
  readonly label: string;
  readonly colorVar: string;
  readonly topY: number;
  readonly centerY: number;
  readonly pulseDelay: string;
  readonly noteOffsets: readonly number[];
}

const VOICE_FLOW_LANES: readonly VoiceFlowLane[] = [
  // F#4, F#4, G4, A4 | A4, G4, F#4, E4 (treble)
  { role: "soprano", short: "S", label: "Soprano", colorVar: "var(--v-soprano)", topY: 26, centerY: 36, pulseDelay: "0s", noteOffsets: [17.5, 17.5, 15, 12.5, 12.5, 15, 17.5, 20] },
  // D4, D4, D4, D4 | D4, D4, D4, C#4 (treble)
  { role: "alto", short: "A", label: "Alto", colorVar: "var(--v-alto)", topY: 86, centerY: 96, pulseDelay: "0.55s", noteOffsets: [22.5, 22.5, 22.5, 22.5, 22.5, 22.5, 22.5, 25] },
  // A3, A3, B3, A3 | A3, B3, A3, A3 (treble-8vb)
  { role: "tenor", short: "T", label: "Tenor", colorVar: "var(--v-tenor)", topY: 146, centerY: 156, pulseDelay: "1.1s", noteOffsets: [12.5, 12.5, 10, 12.5, 12.5, 10, 12.5, 12.5] },
  // D3, D3, B2, F#2 | F#2, G2, A2, A2 (bass)
  { role: "bass", short: "B", label: "Bass", colorVar: "var(--v-bass)", topY: 206, centerY: 216, pulseDelay: "1.65s", noteOffsets: [10, 10, 15, 22.5, 22.5, 20, 17.5, 17.5] },
];

const NOTE_XS: readonly number[] = [250, 290, 330, 370, 422, 462, 502, 542];
const BARLINE_XS: readonly number[] = [226, 396, 574];
const STAFF_LINE_SPACING = 5;

const TEMPLATE_ITEMS: readonly { readonly label: string; readonly action: EditorAction }[] = [
  { label: "SATB Choir", action: { type: "SelectPreset", preset: "satb-choir" } },
  { label: "SSAATTBB 8-Part", action: { type: "SelectPreset", preset: "ssaattbb-choir" } },
  { label: "SATB + Piano", action: { type: "SelectPreset", preset: "satb-piano" } },
  { label: "Single Melody", action: { type: "SelectPreset", preset: "single-melody" } },
  { label: "String Quartet", action: { type: "SelectPreset", preset: "string-quartet" } },
  { label: "Clarinet + Piano", action: { type: "SelectPreset", preset: "clarinet-piano" } },
];

const SVG_NS = "http://www.w3.org/2000/svg";

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    node.setAttribute(key, value);
  }
  return node;
}

function buildHubAndFeeder(): SVGGElement {
  const hub = svgEl("g", { class: "jiwa-flow-hub", "aria-hidden": "true" });
  hub.appendChild(svgEl("path", { class: "jiwa-flow-feeder", d: "M 44 228 C 28 200, 32 172, 46 150", "stroke-dasharray": "2 4", "vector-effect": "non-scaling-stroke", fill: "none" }));
  hub.appendChild(svgEl("circle", { class: "jiwa-flow-feeder-dot", cx: "44", cy: "228", r: "3.5" }));
  const mcpLabel = svgEl("text", { class: "jiwa-flow-hub-label", x: "44", y: "244", "text-anchor": "middle" });
  mcpLabel.textContent = "MCP";
  hub.appendChild(mcpLabel);
  hub.appendChild(svgEl("circle", { class: "jiwa-flow-hub-ring", cx: "52", cy: "128", r: "22", "vector-effect": "non-scaling-stroke" }));
  hub.appendChild(svgEl("path", { class: "jiwa-flow-hub-glyph", d: "M 48 114 L 48 123 A 4 4 0 0 0 56 123 L 56 114 M 52 127 L 52 132", fill: "none", "stroke-linecap": "round", "vector-effect": "non-scaling-stroke" }));
  const astLabel = svgEl("text", { class: "jiwa-flow-hub-label", x: "52", y: "143", "text-anchor": "middle" });
  astLabel.textContent = "AST";
  hub.appendChild(astLabel);
  return hub;
}

function buildConduitPair(
  lane: VoiceFlowLane,
  onSelectVoice: (role: HeroVoiceRole) => void,
): [SVGPathElement, SVGPathElement] {
  const d = `M 74 128 C 134 128, 148 ${lane.centerY}, 212 ${lane.centerY}`;
  const conduit = svgEl("path", {
    class: "jiwa-flow-conduit",
    "data-voice": lane.role,
    d,
    "vector-effect": "non-scaling-stroke",
    fill: "none",
    stroke: lane.colorVar,
  });
  conduit.addEventListener("click", () => onSelectVoice(lane.role));

  const pulse = svgEl("path", {
    class: `jiwa-flow-pulse jiwa-flow-pulse--${lane.role}`,
    "data-voice": lane.role,
    d,
    pathLength: "100",
    "vector-effect": "non-scaling-stroke",
    fill: "none",
    stroke: lane.colorVar,
  });
  pulse.style.setProperty("--pulse-delay", lane.pulseDelay);
  return [conduit, pulse];
}

function buildVoiceStaff(
  lane: VoiceFlowLane,
  onSelectVoice: (role: HeroVoiceRole) => void,
): SVGGElement {
  const group = svgEl("g", {
    class: "jiwa-flow-staff",
    "data-voice": lane.role,
    role: "button",
    tabindex: "0",
    "aria-label": `Spotlight ${lane.label} voice`,
    "aria-pressed": "false",
  });

  group.appendChild(svgEl("rect", {
    class: "jiwa-flow-staff-hit",
    x: "208",
    y: String(lane.topY - 8),
    width: "376",
    height: "44",
    fill: "transparent",
  }));

  const monogram = svgEl("text", {
    class: "jiwa-flow-voice-tag",
    x: "217",
    y: String(lane.centerY + 3.5),
    "text-anchor": "end",
    fill: lane.colorVar,
  });
  monogram.textContent = lane.short;
  group.appendChild(monogram);

  for (let i = 0; i < 5; i++) {
    const y = String(lane.topY + i * STAFF_LINE_SPACING);
    group.appendChild(svgEl("line", {
      class: "jiwa-flow-staff-line",
      x1: "226",
      y1: y,
      x2: "574",
      y2: y,
      "vector-effect": "non-scaling-stroke",
    }));
  }

  for (const bx of BARLINE_XS) {
    group.appendChild(svgEl("line", {
      class: "jiwa-flow-barline",
      x1: String(bx),
      y1: String(lane.topY),
      x2: String(bx),
      y2: String(lane.topY + 4 * STAFF_LINE_SPACING),
      "vector-effect": "non-scaling-stroke",
    }));
  }

  NOTE_XS.forEach((nx, idx) => {
    const ny = lane.topY + (lane.noteOffsets[idx] ?? 10);
    const ripple = svgEl("circle", {
      class: "jiwa-flow-ripple",
      cx: String(nx),
      cy: String(ny),
      r: "5.5",
      stroke: lane.colorVar,
    });
    ripple.style.setProperty("--beat-delay", `${(idx * 0.5).toFixed(2)}s`);
    group.appendChild(ripple);
    group.appendChild(svgEl("ellipse", {
      class: "jiwa-flow-note",
      cx: String(nx),
      cy: String(ny),
      rx: "4.6",
      ry: "3.3",
      fill: lane.colorVar,
    }));
  });

  group.addEventListener("click", () => onSelectVoice(lane.role));
  group.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectVoice(lane.role);
    }
  });
  return group;
}

function buildVoiceFlowSvg(onSelectVoice: (role: HeroVoiceRole) => void): {
  svg: SVGSVGElement;
  staves: Map<HeroVoiceRole, SVGGElement>;
} {
  const svg = svgEl("svg", {
    class: "jiwa-hero-preview-svg jiwa-hero-voice-flow",
    "data-testid": "hero-voice-flow-svg",
    "data-playing": "false",
    viewBox: "0 0 600 264",
    role: "img",
    "aria-label": "Interactive 1-to-4 SATB harmonic voice-flow stage for Ode to Joy",
  });

  svg.appendChild(svgEl("rect", {
    class: "jiwa-flow-playhead",
    x: "242",
    y: "16",
    width: "16",
    height: "224",
    rx: "4",
    "aria-hidden": "true",
  }));

  svg.appendChild(buildHubAndFeeder());

  const staves = new Map<HeroVoiceRole, SVGGElement>();
  for (const lane of VOICE_FLOW_LANES) {
    const [conduit, pulse] = buildConduitPair(lane, onSelectVoice);
    svg.append(conduit, pulse);
    const staff = buildVoiceStaff(lane, onSelectVoice);
    staves.set(lane.role, staff);
    svg.appendChild(staff);
  }

  return { svg, staves };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, testId?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (testId) node.dataset.testid = testId;
  return node;
}

/**
 * Product-first archival Studio Home landing screen with equal-height Get Started and
 * Try Ode to Joy CTAs, live AnalyserNode-backed HeroAudioVisualizer canvas behind the
 * 1->4 SATB harmonic voice-flow SVG stage, and 3 below-the-fold start cards.
 */
export class EmptyPresetView {
  public readonly root: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly flowSvg: SVGSVGElement;
  private readonly visualizer: HeroAudioVisualizer;
  private readonly waveBars: HTMLSpanElement[] = [];
  private readonly voiceButtons = new Map<HeroVoiceRole, HTMLButtonElement>();
  private readonly voiceStaves: Map<HeroVoiceRole, SVGGElement>;
  private readonly audition?: HeroAuditionCallbacks;

  public constructor(dispatch: (action: EditorAction) => void, audition?: HeroAuditionCallbacks) {
    this.audition = audition;
    this.root = el("div", "jiwa-empty-picker jiwa-studio-home", "studio-home");
    this.root.hidden = true;

    const hero = el("section", "jiwa-hero");
    const copy = el("div", "jiwa-hero-copy");

    const title = el("h1", "jiwa-hero-title");
    title.textContent = "Choral & ensemble notation, alive in your browser.";

    const subtitle = el("p", "jiwa-hero-subtitle");
    subtitle.textContent =
      "Arrange, spotlight SATB voices, and rehearse offline — built for musicians and local AI agents (MCP).";

    const ctaRow = el("div", "jiwa-hero-primary-actions");
    const getStartedBtn = el("button", "jiwa-btn jiwa-hero-cta jiwa-hero-cta--primary", "hero-get-started-btn");
    getStartedBtn.type = "button";
    getStartedBtn.textContent = "Get Started";
    getStartedBtn.addEventListener("click", () => dispatch({ type: "SelectPreset", preset: "satb-choir" }));

    const openDemoBtn = el("button", "jiwa-btn jiwa-hero-cta jiwa-hero-cta--secondary", "hero-open-score-btn");
    openDemoBtn.type = "button";
    openDemoBtn.textContent = "Try Ode to Joy";
    openDemoBtn.addEventListener("click", () => dispatch({ type: "LoadDemoRequested" }));
    ctaRow.append(getStartedBtn, openDemoBtn);

    copy.append(title, subtitle, ctaRow);

    const previewCard = el("div", "jiwa-hero-preview-card", "hero-preview-card");
    const previewHeader = el("div", "jiwa-hero-preview-header");
    const previewIdent = el("div", "jiwa-hero-preview-ident");

    this.playBtn = el("button", "jiwa-btn jiwa-hero-play-btn", "hero-play-btn");
    this.playBtn.type = "button";
    this.playBtn.setAttribute("aria-pressed", "false");
    this.playBtn.textContent = "▶ Audition";
    this.playBtn.addEventListener("click", () => this.audition?.togglePlay());

    const previewText = el("div", "jiwa-hero-preview-text");
    const previewTitle = el("span", "jiwa-hero-preview-title");
    previewTitle.textContent = "Ode to Joy";
    const previewComposer = el("span", "jiwa-hero-preview-composer");
    previewComposer.textContent = "Ludwig van Beethoven";
    const previewMeta = el("span", "jiwa-hero-preview-meta");
    previewMeta.textContent = "16 bars · SATB · D Major";
    previewText.append(previewTitle, previewComposer, previewMeta);
    previewIdent.append(this.playBtn, previewText);

    const previewControls = el("div", "jiwa-hero-preview-controls");
    const waveform = el("div", "jiwa-hero-waveform", "hero-waveform");
    waveform.setAttribute("aria-hidden", "true");
    const waveColors = VOICE_FLOW_LANES.map((lane) => lane.colorVar);
    for (let i = 0; i < 12; i++) {
      const bar = el("span", "jiwa-hero-wave-bar");
      bar.style.background = waveColors[i % waveColors.length] ?? "var(--v-soprano)";
      bar.style.animationDelay = `${(i % 4) * 90}ms`;
      this.waveBars.push(bar);
      waveform.appendChild(bar);
    }

    const voiceRow = el("div", "jiwa-hero-voice-row");
    for (const v of VOICE_FLOW_LANES) {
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
    previewControls.append(waveform, voiceRow);
    previewHeader.append(previewIdent, previewControls);

    this.visualizer = new HeroAudioVisualizer({
      sampleAudioFrame: this.audition?.sampleAudioFrame
        ? (freqOut, waveOut) => this.audition?.sampleAudioFrame?.(freqOut, waveOut) ?? null
        : undefined,
    });
    const { svg, staves } = buildVoiceFlowSvg((role) => this.audition?.toggleVoice(role));
    this.flowSvg = svg;
    this.voiceStaves = staves;

    const stageCanvas = el("div", "jiwa-hero-stage-canvas");
    stageCanvas.append(this.visualizer.canvas, this.flowSvg);

    const legend = el("div", "jiwa-hero-legend");
    for (const v of VOICE_FLOW_LANES) {
      const item = el("span", "jiwa-hero-legend-item");
      const swatch = el("span", "jiwa-hero-legend-swatch");
      swatch.style.background = v.colorVar;
      const text = el("span", "");
      text.textContent = v.label;
      item.append(swatch, text);
      legend.appendChild(item);
    }
    previewCard.append(previewHeader, stageCanvas, legend);
    hero.append(copy, previewCard);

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
    agentActions.appendChild(connectAgentBtn);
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
    this.visualizer.setVisible(visible);
    if (!visible) {
      this.audition?.stop();
    }
  }

  public dispose(): void {
    this.visualizer.dispose();
  }

  private syncAuditionUi(state: HeroAuditionState): void {
    const active = state.playing;
    this.playBtn.setAttribute("aria-pressed", String(active));
    this.playBtn.textContent = state.loading ? "Loading…" : active ? "■ Stop" : "▶ Audition";
    this.flowSvg.setAttribute("data-playing", String(active));
    if (state.spotlight) {
      this.flowSvg.setAttribute("data-spotlight", state.spotlight);
    } else {
      this.flowSvg.removeAttribute("data-spotlight");
    }
    this.visualizer.updateState(active, state.spotlight);
    for (const bar of this.waveBars) {
      bar.classList.toggle("is-playing", active);
    }
    for (const [role, btn] of this.voiceButtons.entries()) {
      const pressed = String(state.spotlight === role);
      btn.setAttribute("aria-pressed", pressed);
      this.voiceStaves.get(role)?.setAttribute("aria-pressed", pressed);
    }
  }
}
