import type { EditorAction, EditorSnapshot } from "../domain/actions";

export type HeroVoiceRole = "soprano" | "alto" | "tenor" | "bass";

export interface HeroCadenceStep {
  readonly pitches: readonly number[];
  readonly delayMs: number;
}

export interface HeroAuditionCallbacks {
  readonly playProgression: (onEnded: () => void) => void;
  readonly stop: () => void;
  readonly playVoice: (role: HeroVoiceRole) => void;
}

const HERO_VOICE_PITCHES: Readonly<Record<HeroVoiceRole, readonly number[]>> = {
  soprano: [67], // G4
  alto: [63], // Eb4
  tenor: [58], // Bb3
  bass: [51], // Eb3
};

const HERO_CADENCE_STEPS: readonly HeroCadenceStep[] = [
  { pitches: [51, 58, 63, 67], delayMs: 0 }, // I (Eb)
  { pitches: [50, 58, 65, 67], delayMs: 520 }, // V6 (Bb/D)
  { pitches: [48, 55, 63, 67], delayMs: 1040 }, // vi (Cm)
  { pitches: [46, 58, 62, 65], delayMs: 1560 }, // V/IV -> cadence
];

const HERO_CADENCE_TOTAL_MS = 2150;

/**
 * Pure immutable value object encapsulating the offline Eb-major SATB hero audition cadence.
 */
export class HeroAuditionCadence {
  public static voicePreview(role: HeroVoiceRole): readonly number[] {
    return HERO_VOICE_PITCHES[role];
  }

  public static steps(): readonly HeroCadenceStep[] {
    return HERO_CADENCE_STEPS;
  }

  public static totalDurationMs(): number {
    return HERO_CADENCE_TOTAL_MS;
  }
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

const SVG_NS = "http://www.w3.org/2000/svg";

function buildPreviewSvg(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "jiwa-hero-preview-svg");
  svg.setAttribute("viewBox", "0 0 420 220");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Miniature four-staff SATB choral score preview");

  const staffYs = [24, 72, 120, 168];
  const voiceColors = ["var(--v-soprano)", "var(--v-alto)", "var(--v-tenor)", "var(--v-bass)"];
  const noteXs = [64, 124, 184, 244, 304, 364];
  const noteOffsets = [
    [6, 12, 6, 0, 6, 12],
    [12, 18, 12, 12, 18, 12],
    [18, 12, 18, 12, 6, 12],
    [24, 18, 12, 18, 24, 18],
  ];

  // Active beat glow behind beat 2
  const glow = document.createElementNS(SVG_NS, "rect");
  glow.setAttribute("x", "104");
  glow.setAttribute("y", "14");
  glow.setAttribute("width", "44");
  glow.setAttribute("height", "190");
  glow.setAttribute("rx", "4");
  glow.setAttribute("fill", "var(--accent-spark)");
  glow.setAttribute("fill-opacity", "0.11");
  svg.appendChild(glow);

  // Beat-click playhead caret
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

/**
 * Asymmetric 60/40 First-Run Hero with offline SATB audition card and archival SVG preview.
 * Preserves .jiwa-empty-picker class, 1-arg constructor compatibility, and contiguous preset button order.
 */
export class EmptyPresetView {
  public readonly root: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private readonly waveBars: HTMLSpanElement[] = [];
  private readonly audition?: HeroAuditionCallbacks;
  private playing = false;

  public constructor(dispatch: (action: EditorAction) => void, audition?: HeroAuditionCallbacks) {
    this.audition = audition;
    this.root = document.createElement("div");
    this.root.className = "jiwa-empty-picker jiwa-hero";
    this.root.dataset.testid = "hero-screen";
    this.root.hidden = true;

    // Left column (copy, audition card, actions)
    const left = document.createElement("div");
    left.className = "jiwa-hero-left";

    const eyebrow = document.createElement("span");
    eyebrow.className = "jiwa-hero-eyebrow";
    eyebrow.textContent = "Offline Choral Studio";

    const title = document.createElement("h1");
    title.className = "jiwa-hero-title";
    title.textContent = "Rehearse every voice in crisp focus";

    const subtitle = document.createElement("p");
    subtitle.className = "jiwa-hero-subtitle";
    subtitle.textContent = "Instant spotlight playback, 8-part divisi scores, and zero cloud sign-in.";

    // Audition Card
    const auditionCard = document.createElement("div");
    auditionCard.className = "jiwa-hero-audition-card";

    this.playBtn = document.createElement("button");
    this.playBtn.type = "button";
    this.playBtn.className = "jiwa-btn jiwa-hero-play-btn";
    this.playBtn.dataset.testid = "hero-play-btn";
    this.playBtn.setAttribute("aria-pressed", "false");
    this.playBtn.textContent = "▶ Audition SATB";
    this.playBtn.addEventListener("click", () => this.toggleAudition());

    const waveform = document.createElement("div");
    waveform.className = "jiwa-hero-waveform";
    waveform.dataset.testid = "hero-waveform";
    waveform.setAttribute("aria-hidden", "true");
    const waveColors = ["var(--v-soprano)", "var(--v-alto)", "var(--v-tenor)", "var(--v-bass)"];
    for (let i = 0; i < 12; i++) {
      const bar = document.createElement("span");
      bar.className = "jiwa-hero-wave-bar";
      bar.style.background = waveColors[i % waveColors.length] ?? "var(--v-soprano)";
      bar.style.animationDelay = `${(i % 4) * 90}ms`;
      this.waveBars.push(bar);
      waveform.appendChild(bar);
    }

    const voiceRow = document.createElement("div");
    voiceRow.className = "jiwa-hero-voice-row";
    for (const v of VOICE_META) {
      const vb = document.createElement("button");
      vb.type = "button";
      vb.className = "jiwa-btn jiwa-hero-voice-btn";
      vb.dataset.testid = `hero-audition-${v.role}`;
      vb.setAttribute("aria-label", `Audition ${v.label}`);
      vb.textContent = v.short;
      vb.style.borderColor = v.colorVar;
      vb.addEventListener("click", () => this.audition?.playVoice(v.role));
      voiceRow.appendChild(vb);
    }

    auditionCard.append(this.playBtn, waveform, voiceRow);

    // Primary Actions
    const primaryRow = document.createElement("div");
    primaryRow.className = "jiwa-hero-primary-actions";
    const primaryButtons: readonly { label: string; action: EditorAction; testid?: string; cta?: boolean }[] = [
      { label: "Abide With Me (Demo)", action: { type: "LoadDemoRequested" }, testid: "hero-open-score-btn", cta: true },
      { label: "New SATB Choir", action: { type: "SelectPreset", preset: "satb-choir" } },
      { label: "New SSAATTBB (8-Part)", action: { type: "SelectPreset", preset: "ssaattbb-choir" } },
      { label: "Import .musicxml / .mxl", action: { type: "ImportMusicXmlRequested" }, testid: "empty-import-musicxml-btn" },
    ];
    for (const item of primaryButtons) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = item.cta ? "jiwa-btn jiwa-hero-cta" : "jiwa-btn";
      b.textContent = item.label;
      if (item.testid) b.dataset.testid = item.testid;
      b.addEventListener("click", () => dispatch(item.action));
      primaryRow.appendChild(b);
    }

    // Secondary Presets (keep "Single Melody", "New: String Quartet", "New: Clarinet + Piano" contiguous)
    const secondaryRow = document.createElement("div");
    secondaryRow.className = "jiwa-hero-secondary-actions";
    const secondaryButtons: readonly [string, EditorAction][] = [
      ["New SATB + Piano", { type: "SelectPreset", preset: "satb-piano" }],
      ["Single Melody", { type: "SelectPreset", preset: "single-melody" }],
      ["New: String Quartet", { type: "SelectPreset", preset: "string-quartet" }],
      ["New: Clarinet + Piano", { type: "SelectPreset", preset: "clarinet-piano" }],
      ["Import .jiwa.json", { type: "OpenJsonRequested" }],
    ];
    for (const [label, act] of secondaryButtons) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "jiwa-btn";
      b.textContent = label;
      b.addEventListener("click", () => dispatch(act));
      secondaryRow.appendChild(b);
    }

    left.append(eyebrow, title, subtitle, auditionCard, primaryRow, secondaryRow);

    // Right column (archival paper preview card)
    const previewCard = document.createElement("div");
    previewCard.className = "jiwa-hero-preview-card";
    previewCard.dataset.testid = "hero-preview-card";

    const previewHeader = document.createElement("div");
    previewHeader.className = "jiwa-hero-preview-header";
    const previewTitle = document.createElement("span");
    previewTitle.className = "jiwa-hero-preview-title";
    previewTitle.textContent = "Abide With Me";
    const previewMeta = document.createElement("span");
    previewMeta.className = "jiwa-hero-preview-meta";
    previewMeta.textContent = "SATB · E♭ Major";
    previewHeader.append(previewTitle, previewMeta);

    const legend = document.createElement("div");
    legend.className = "jiwa-hero-legend";
    for (const v of VOICE_META) {
      const item = document.createElement("span");
      item.className = "jiwa-hero-legend-item";
      const swatch = document.createElement("span");
      swatch.className = "jiwa-hero-legend-swatch";
      swatch.style.background = v.colorVar;
      const text = document.createElement("span");
      text.textContent = v.label;
      item.append(swatch, text);
      legend.appendChild(item);
    }

    previewCard.append(previewHeader, buildPreviewSvg(), legend);
    this.root.append(left, previewCard);
  }

  public render(snap: EditorSnapshot): void {
    const visible = snap.substate === "EmptyPresetPicker";
    this.root.hidden = !visible;
    if (!visible) {
      this.stopAudition();
    }
  }

  private toggleAudition(): void {
    if (this.playing) {
      this.stopAudition();
      return;
    }
    this.setPlaying(true);
    if (this.audition) {
      this.audition.playProgression(() => this.setPlaying(false));
    }
  }

  private stopAudition(): void {
    if (!this.playing) return;
    this.setPlaying(false);
    this.audition?.stop();
  }

  private setPlaying(playing: boolean): void {
    this.playing = playing;
    this.playBtn.setAttribute("aria-pressed", String(playing));
    this.playBtn.textContent = playing ? "■ Stop" : "▶ Audition SATB";
    for (const bar of this.waveBars) {
      bar.classList.toggle("is-playing", playing);
    }
  }
}
