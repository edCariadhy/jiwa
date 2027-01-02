import { Rational } from "../../contracts/rational";
import type { LayerN, Rect } from "../../contracts/engraver";
import type { BarlineStyle, SyllabicKind, VoltaMetaDTO } from "../../contracts/score";
import type {
  ProjectedDigit, ProjectedEvent, ProjectedMeasure, ProjectedNotasiScore,
  ProjectedOverbarGroup, ProjectedSlot, ProjectedSpans,
} from "./notasiAngkaProjection";
import type { RenderConfig } from "./renderConfig";

export interface NotasiLayoutOptions { readonly pageHeightPx?: number; }
export interface MeasuredBarWidth { readonly measureIndex: number; readonly naturalWidth: number; }
export interface SystemPackingStrategy {
  pack(measures: readonly MeasuredBarWidth[], usableSystemWidthPx: number, pageWidthPx: number): readonly (readonly number[])[];
}
export interface LaidOutSlot {
  readonly slotKey: string; readonly ownerEventId: string; readonly kind: ProjectedSlot["kind"];
  readonly x: number; readonly y: number; readonly width: number; readonly height: number;
  readonly digits: readonly ProjectedDigit[]; readonly overbarLevel: 0 | 1 | 2 | 3; readonly isPrimary: boolean;
}
export interface LaidOutLyric { readonly verse: 1 | 2 | 3 | 4; readonly text: string; readonly syllabic: SyllabicKind; readonly x: number; readonly y: number; }
export interface LaidOutEvent {
  readonly event: ProjectedEvent; readonly staffN: number; readonly layerN: LayerN;
  readonly measureId: string; readonly systemIndex: number; readonly bbox: Rect;
  readonly anchorX: number; readonly noteheadCenterY: number; readonly staffTop: number; readonly staffBottom: number;
  readonly primarySlot: LaidOutSlot; readonly sustainSlots: readonly LaidOutSlot[]; readonly lyricPositions: readonly LaidOutLyric[];
}
export interface LaidOutOverbar { readonly level: 1 | 2 | 3; readonly x1: number; readonly x2: number; readonly y: number; }
export interface LaidOutStaffMeasure {
  readonly staffN: number; readonly staffId: string; readonly partId: string;
  readonly staffTop: number; readonly staffBottom: number;
  readonly events: readonly LaidOutEvent[]; readonly overbars: readonly LaidOutOverbar[];
}
export interface LaidOutMeasure {
  readonly measureId: string; readonly measureIndex: number; readonly measureNumber: number;
  readonly isPickup: boolean; readonly systemIndex: number; readonly bbox: Rect;
  readonly contentStartX: number; readonly contentEndX: number; readonly mNumBBox: Rect | null;
  readonly staffTop: number; readonly staffBottom: number; readonly keyChangeLabel: string | null;
  readonly barlineLeft?: BarlineStyle; readonly barlineRight?: BarlineStyle;
  readonly repeatTimes?: number; readonly volta?: VoltaMetaDTO; readonly staves: readonly LaidOutStaffMeasure[];
}
export interface LaidOutSystemStaff {
  readonly staffN: number; readonly staffId: string; readonly partId: string; readonly shortName: string;
  readonly staffTop: number; readonly staffBottom: number;
  readonly leftX: number; readonly rightX: number; readonly labelX: number; readonly labelY: number;
}
export interface LaidOutSystem {
  readonly systemIndex: number; readonly pageIndex: number; readonly bbox: Rect;
  readonly firstMeasureId: string; readonly lastMeasureId: string;
  readonly staves: readonly LaidOutSystemStaff[]; readonly measures: readonly LaidOutMeasure[];
}
export interface LaidOutHeaderStrip {
  readonly keyLabel: string; readonly metaLabel: string;
  readonly y: number; readonly leftX: number; readonly rightX: number;
}
export interface LaidOutPage {
  readonly pageIndex: number; readonly width: number; readonly height: number;
  readonly headerStrip: LaidOutHeaderStrip | null; readonly systems: readonly LaidOutSystem[];
}
export interface NotasiLayoutDocument {
  readonly title: string; readonly composer: string;
  readonly fontScale: number; readonly digitFontPx: number; readonly lyricFontPx: number;
  readonly pages: readonly LaidOutPage[]; readonly spans: ProjectedSpans;
}

const DEFAULT_PAGE_HEIGHT_PX = 1200;
const MIN_SYSTEM_GAP_PX = 28;
const MIN_MNUM_CLEARANCE_PX = 6;
const HEADER_HEIGHT_PX = 30;
const HEADER_GAP_PX = 10;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const round2 = (n: number): number => Math.round(n * 100) / 100;
const offsetKey = (r: Rational): string => `${r.num}/${r.den}`;

/** Immutable Value Object encapsulating responsive typography, margins, and spacing metrics. */
export class NotasiLayoutMetrics {
  readonly pageWidth: number; readonly isCompact: boolean; readonly fontScale: number;
  readonly marginX: number; readonly marginTop = 14; readonly marginBottom = 20;
  readonly labelGutterW: number; readonly headerHeight = HEADER_HEIGHT_PX; readonly headerGap = HEADER_GAP_PX;
  readonly digitFontPx: number; readonly digitCellW: number; readonly digitHeight: number;
  readonly chordStepY: number; readonly voiceSubRowH: number;
  readonly lyricFontPx: number; readonly lyricRowH: number;
  readonly overbarLaneH = 5; readonly octaveDotH = 5; readonly dynamicsLaneH = 15; readonly slurLaneH = 11;
  readonly mNumBandH = 14; readonly mNumClearance = MIN_MNUM_CLEARANCE_PX;
  readonly barPadL: number; readonly barPadR: number; readonly staffGap: number; readonly systemGap = MIN_SYSTEM_GAP_PX;

  private constructor(pageWidth: number, fontScale: number) {
    this.pageWidth = pageWidth;
    this.isCompact = pageWidth < 560;
    this.fontScale = fontScale;
    this.marginX = this.isCompact ? 8 : 20;
    this.labelGutterW = this.isCompact ? 22 : 34;
    this.digitFontPx = Math.round((this.isCompact ? 13 : 15) * fontScale);
    this.digitCellW = Math.round((this.isCompact ? 13 : 20) * fontScale);
    this.digitHeight = Math.round(this.digitFontPx * 1.15);
    this.chordStepY = this.digitFontPx * 1.15;
    this.voiceSubRowH = Math.round(this.digitHeight + 10);
    this.lyricFontPx = round2(11.5 * fontScale);
    this.lyricRowH = Math.round(15 * fontScale);
    this.barPadL = this.isCompact ? 5 : 10;
    this.barPadR = this.isCompact ? 5 : 10;
    this.staffGap = this.isCompact ? 8 : 10;
  }

  static forConfig(config: RenderConfig): NotasiLayoutMetrics {
    return new NotasiLayoutMetrics(Math.max(1, Math.floor(config.pageWidthPx)), clamp(config.scale / 40, 0.72, 1.35));
  }
  estimateTextWidth(text: string, fontPx: number): number { return text.length * fontPx * 0.54; }
  maxBarsPerSystem(): number { return this.pageWidth >= 840 ? 4 : this.pageWidth >= 560 ? 3 : 2; }
  usableSystemWidth(): number { return Math.max(1, this.pageWidth - 2 * this.marginX - this.labelGutterW); }
}

/** Responsive measure-packing strategy with viewport caps and trailing orphan rebalancing. */
export class ResponsiveSystemPackingPolicy implements SystemPackingStrategy {
  pack(measures: readonly MeasuredBarWidth[], usableSystemWidthPx: number, pageWidthPx: number): readonly (readonly number[])[] {
    if (measures.length === 0) return [];
    const maxBars = pageWidthPx >= 840 ? 4 : pageWidthPx >= 560 ? 3 : 2;
    const rows: number[][] = [];
    let current: number[] = [];
    let accWidth = 0;
    for (const m of measures) {
      if (current.length >= maxBars || (current.length > 0 && accWidth + m.naturalWidth > usableSystemWidthPx)) {
        rows.push(current); current = []; accWidth = 0;
      }
      current.push(m.measureIndex); accWidth += m.naturalWidth;
    }
    if (current.length > 0) rows.push(current);
    if (rows.length >= 2) {
      const last = rows[rows.length - 1]!; const prev = rows[rows.length - 2]!;
      if (last.length === 1 && prev.length >= 3) last.unshift(prev.pop()!);
    }
    return rows;
  }
}

interface StaffLaneProfile {
  readonly aboveDynPx: number; readonly slurPx: number; readonly overbarPx: number;
  readonly upperDotPx: number; readonly corePx: number; readonly lowerDotPx: number;
  readonly lyricVerses: readonly (1 | 2 | 3 | 4)[]; readonly totalPx: number;
}

function measureColumnNaturalWeights(m: ProjectedMeasure, metrics: NotasiLayoutMetrics): number[] {
  const weights = new Map<string, number>();
  for (const r of m.unifiedOffsets) weights.set(offsetKey(r), metrics.digitCellW);
  for (const st of m.staves) {
    for (const v of st.voices) {
      for (const ev of v.events) {
        const key = offsetKey(ev.onset);
        let needed = ev.isGrace ? Math.max(metrics.digitCellW, metrics.digitCellW * 0.9) : metrics.digitCellW;
        if (ev.primarySlot.digits.some((d) => d.slash !== "none")) needed += 4;
        for (const lyr of ev.lyrics) needed = Math.max(needed, metrics.estimateTextWidth(lyr.text, metrics.lyricFontPx) + 6);
        weights.set(key, Math.max(weights.get(key) ?? metrics.digitCellW, needed));
        for (const sus of ev.sustainSlots) {
          const sk = offsetKey(sus.onset);
          if (!weights.has(sk)) weights.set(sk, metrics.digitCellW);
        }
      }
    }
  }
  return m.unifiedOffsets.map((r) => weights.get(offsetKey(r)) ?? metrics.digitCellW);
}

function computeStaffLaneProfile(
  staffN: number, measures: readonly ProjectedMeasure[], spans: ProjectedSpans, metrics: NotasiLayoutMetrics
): StaffLaneProfile {
  let maxOverbar = 0; let maxPosOct = 0; let maxNegOct = 0; let maxVoices = 1; let maxChord = 1;
  const eventIds = new Set<string>();
  const verses = new Set<1 | 2 | 3 | 4>();
  for (const m of measures) {
    const sm = m.staves.find((s) => s.staffN === staffN);
    if (!sm) continue;
    maxVoices = Math.max(maxVoices, sm.voices.length);
    for (const v of sm.voices) {
      for (const g of v.overbarGroups) maxOverbar = Math.max(maxOverbar, g.level);
      for (const ev of v.events) {
        eventIds.add(ev.eventId);
        maxChord = Math.max(maxChord, ev.primarySlot.digits.length);
        for (const d of ev.primarySlot.digits) {
          if (d.octaveOffset > maxPosOct) maxPosOct = d.octaveOffset;
          if (d.octaveOffset < 0 && -d.octaveOffset > maxNegOct) maxNegOct = -d.octaveOffset;
        }
        for (const lyr of ev.lyrics) verses.add(lyr.verse);
      }
    }
  }
  const hasDynAbove =
    spans.dynamics.some((s) => s.staffN === staffN && eventIds.has(s.startEventId)) ||
    spans.hairpins.some((s) => s.staffN === staffN && (eventIds.has(s.startEventId) || eventIds.has(s.endEventId))) ||
    spans.directions.some((s) => s.staffN === staffN && s.placement === "above" && eventIds.has(s.startEventId));
  const hasSlur = spans.slurs.some((s) => s.staffN === staffN && (eventIds.has(s.startEventId) || eventIds.has(s.endEventId)));
  const hasDirBelow = spans.directions.some((s) => s.staffN === staffN && s.placement === "below" && eventIds.has(s.startEventId));
  const aboveDynPx = hasDynAbove ? metrics.dynamicsLaneH : 0;
  const slurPx = hasSlur ? metrics.slurLaneH : 0;
  const overbarPx = maxOverbar * metrics.overbarLaneH;
  const upperDotPx = Math.min(2, maxPosOct) * metrics.octaveDotH;
  const chordExtra = maxChord > 1 ? (maxChord - 1) * metrics.chordStepY : 0;
  const corePx = (maxVoices > 1 ? maxVoices * metrics.voiceSubRowH : metrics.digitHeight) + chordExtra;
  const lowerDotPx = Math.min(2, maxNegOct) * metrics.octaveDotH;
  const lyricVerses = [...verses].sort((a, b) => a - b);
  const totalPx = aboveDynPx + slurPx + overbarPx + upperDotPx + corePx + lowerDotPx + lyricVerses.length * metrics.lyricRowH + (hasDirBelow ? 14 : 0);
  return { aboveDynPx, slurPx, overbarPx, upperDotPx, corePx, lowerDotPx, lyricVerses, totalPx };
}

function buildBeatGridX(m: ProjectedMeasure, colWeights: readonly number[], startX: number, endX: number): Map<string, number> {
  const map = new Map<string, number>();
  const n = m.unifiedOffsets.length;
  if (n === 0) return map;
  const span = Math.max(0.1, endX - startX);
  if (n === 1) { map.set(offsetKey(m.unifiedOffsets[0]!), startX + span * 0.5); return map; }
  const totalW = colWeights.reduce((acc, w) => acc + Math.max(1, w), 0);
  let cursor = startX;
  for (let i = 0; i < n; i++) {
    const w = (Math.max(1, colWeights[i]!) / totalW) * span;
    map.set(offsetKey(m.unifiedOffsets[i]!), cursor + w * 0.5);
    cursor += w;
  }
  return map;
}

interface VoicePlacementCtx {
  readonly staffN: number; readonly layerN: LayerN; readonly measureId: string; readonly systemIndex: number;
  readonly staffTop: number; readonly staffBottom: number; readonly baseMidY: number; readonly lyricBaseY: number;
  readonly contentStartX: number; readonly contentEndX: number; readonly digitW: number;
  readonly gridX: ReadonlyMap<string, number>; readonly profile: StaffLaneProfile; readonly metrics: NotasiLayoutMetrics;
  readonly slotXByKey: Map<string, number>;
}

function placeEvent(ev: ProjectedEvent, anchorX: number, width: number, ctx: VoicePlacementCtx): LaidOutEvent {
  const { metrics } = ctx;
  const digitCount = Math.max(1, ev.primarySlot.digits.length);
  const stackH = ev.isGrace ? metrics.digitHeight * 0.8 : metrics.digitHeight + (digitCount - 1) * metrics.chordStepY;
  const topY = ctx.baseMidY - metrics.digitHeight * 0.5;
  const halfW = Math.max(1, width * 0.5);
  const primarySlot: LaidOutSlot = {
    slotKey: ev.primarySlot.slotKey, ownerEventId: ev.eventId, kind: ev.primarySlot.kind,
    x: anchorX, y: ctx.baseMidY, width, height: stackH,
    digits: ev.primarySlot.digits, overbarLevel: ev.primarySlot.overbarLevel, isPrimary: true,
  };
  ctx.slotXByKey.set(primarySlot.slotKey, anchorX);
  const sustainSlots: LaidOutSlot[] = ev.sustainSlots.map((sus) => {
    const sx = ctx.gridX.get(offsetKey(sus.onset)) ?? anchorX;
    ctx.slotXByKey.set(sus.slotKey, sx);
    return { slotKey: sus.slotKey, ownerEventId: ev.eventId, kind: sus.kind, x: sx, y: ctx.baseMidY, width, height: metrics.digitHeight, digits: sus.digits, overbarLevel: sus.overbarLevel, isPrimary: false };
  });
  const lyricPositions: LaidOutLyric[] = ev.lyrics.map((lyr) => ({
    verse: lyr.verse, text: lyr.text, syllabic: lyr.syllabic,
    x: anchorX, y: ctx.lyricBaseY + Math.max(0, ctx.profile.lyricVerses.indexOf(lyr.verse)) * metrics.lyricRowH,
  }));
  return {
    event: ev, staffN: ctx.staffN, layerN: ctx.layerN, measureId: ctx.measureId, systemIndex: ctx.systemIndex,
    bbox: { x: anchorX - halfW, y: topY, width: halfW * 2, height: Math.max(1, stackH) },
    anchorX, noteheadCenterY: topY + stackH * 0.5, staffTop: ctx.staffTop, staffBottom: ctx.staffBottom,
    primarySlot, sustainSlots, lyricPositions,
  };
}

function buildOverbars(groups: readonly ProjectedOverbarGroup[], ctx: VoicePlacementCtx): LaidOutOverbar[] {
  const half = Math.max(2, ctx.digitW * 0.42);
  const out: LaidOutOverbar[] = [];
  for (const g of groups) {
    const sx = ctx.slotXByKey.get(g.startSlotKey); const ex = ctx.slotXByKey.get(g.endSlotKey);
    if (sx === undefined || ex === undefined) continue;
    const y = ctx.staffTop - ctx.profile.upperDotPx - (g.level - 0.5) * ctx.metrics.overbarLaneH - 1;
    out.push({ level: g.level, x1: Math.min(sx, ex) - half, x2: Math.max(sx, ex) + half, y });
  }
  return out;
}

function layoutVoiceEvents(
  voice: ProjectedMeasure["staves"][number]["voices"][number], ctxBase: Omit<VoicePlacementCtx, "layerN" | "baseMidY" | "digitW" | "slotXByKey">
): { events: LaidOutEvent[]; overbars: LaidOutOverbar[] } {
  const digitW = Math.min(ctxBase.metrics.digitCellW * 0.72, Math.max(4, ((ctxBase.contentEndX - ctxBase.contentStartX) / Math.max(1, voice.events.length)) * 0.85));
  const ctx: VoicePlacementCtx = {
    ...ctxBase, layerN: voice.layerN, digitW, slotXByKey: new Map<string, number>(),
    baseMidY: ctxBase.staffTop + ctxBase.metrics.digitHeight * 0.5 + (voice.layerN - 1) * ctxBase.metrics.voiceSubRowH,
  };
  const events: LaidOutEvent[] = [];
  let prevX = -Infinity;
  let i = 0;
  while (i < voice.events.length) {
    let j = i;
    while (j < voice.events.length && voice.events[j]!.isGrace) j += 1;
    const principal = j < voice.events.length ? voice.events[j]! : null;
    if (j > i) {
      const targetX = principal ? (ctx.gridX.get(offsetKey(principal.onset)) ?? ctx.contentStartX) : ctx.contentEndX;
      const leftBound = Number.isFinite(prevX) ? prevX + 0.05 : ctx.contentStartX;
      const step = Math.max(0.05 * (j - i + 1), targetX - leftBound) / (j - i + 1);
      for (let g = 0; g < j - i; g++) {
        let gx = leftBound + step * (g + 1);
        if (!(gx > prevX)) gx = prevX + 0.01;
        prevX = gx;
        events.push(placeEvent(voice.events[i + g]!, gx, digitW * 0.8, ctx));
      }
    }
    if (principal) {
      let px = ctx.gridX.get(offsetKey(principal.onset)) ?? ctx.contentStartX;
      if (!(px > prevX)) px = Math.min(ctx.contentEndX - 0.01, prevX + 0.01);
      if (!(px > prevX)) px = prevX + 0.01;
      prevX = px;
      events.push(placeEvent(principal, px, digitW, ctx));
    }
    i = principal ? j + 1 : j;
  }
  return { events, overbars: buildOverbars(voice.overbarGroups, ctx) };
}

interface SystemDraft {
  readonly systemIndex: number; readonly height: number; readonly measures: LaidOutMeasure[];
  readonly staves: LaidOutSystemStaff[]; readonly firstMeasureId: string; readonly lastMeasureId: string;
}

function buildSystemDraft(
  systemIndex: number, rowIndices: readonly number[], projected: ProjectedNotasiScore,
  colWeightsByBar: readonly (readonly number[])[], naturalWidths: readonly number[], metrics: NotasiLayoutMetrics
): SystemDraft {
  const rowMeasures = rowIndices.map((idx) => projected.measures[idx]!);
  const profiles = projected.staves.map((st) => computeStaffLaneProfile(st.staffN, rowMeasures, projected.spans, metrics));
  const mNumBandTotal = metrics.mNumBandH + metrics.mNumClearance;
  const sysLeftX = metrics.marginX + metrics.labelGutterW;
  const usableW = metrics.usableSystemWidth();
  const sysRightX = sysLeftX + usableW;

  const staffLayout: LaidOutSystemStaff[] = [];
  let cursorY = mNumBandTotal;
  for (let sIdx = 0; sIdx < projected.staves.length; sIdx++) {
    const st = projected.staves[sIdx]!; const p = profiles[sIdx]!;
    const staffTop = cursorY + p.aboveDynPx + p.slurPx + p.overbarPx + p.upperDotPx;
    staffLayout.push({
      staffN: st.staffN, staffId: st.staffId, partId: st.partId, shortName: st.shortName,
      staffTop, staffBottom: staffTop + p.corePx, leftX: sysLeftX, rightX: sysRightX,
      labelX: metrics.marginX + metrics.labelGutterW - 6, labelY: staffTop + metrics.digitFontPx * 0.85,
    });
    cursorY += p.totalPx + (sIdx < projected.staves.length - 1 ? metrics.staffGap : 0);
  }
  const sysHeight = cursorY;
  const rowNatSum = rowIndices.reduce((acc, idx) => acc + Math.max(1, naturalWidths[idx]!), 0);
  const laidMeasures: LaidOutMeasure[] = [];
  let barX = sysLeftX;
  for (let rIdx = 0; rIdx < rowIndices.length; rIdx++) {
    const mIdx = rowIndices[rIdx]!; const m = projected.measures[mIdx]!;
    const barW = rIdx === rowIndices.length - 1 ? sysRightX - barX : (Math.max(1, naturalWidths[mIdx]!) / rowNatSum) * usableW;
    const contentStartX = barX + Math.min(metrics.barPadL, barW * 0.12);
    const contentEndX = Math.max(contentStartX + 1, barX + barW - Math.min(metrics.barPadR, barW * 0.12));
    const gridX = buildBeatGridX(m, colWeightsByBar[mIdx]!, contentStartX, contentEndX);
    const mNumBBox: Rect | null = m.isPickup ? null : { x: barX + 2, y: 0, width: Math.max(12, metrics.estimateTextWidth(String(m.measureNumber), 11) + 4), height: metrics.mNumBandH };
    const stavesOut: LaidOutStaffMeasure[] = m.staves.map((sm, sIdx) => {
      const stMeta = staffLayout[sIdx]!; const p = profiles[sIdx]!;
      const evs: LaidOutEvent[] = []; const obs: LaidOutOverbar[] = [];
      for (const v of sm.voices) {
        const res = layoutVoiceEvents(v, {
          staffN: sm.staffN, measureId: m.measureId, systemIndex,
          staffTop: stMeta.staffTop, staffBottom: stMeta.staffBottom,
          lyricBaseY: stMeta.staffBottom + p.lowerDotPx + metrics.lyricFontPx,
          contentStartX, contentEndX, gridX, profile: p, metrics,
        });
        evs.push(...res.events); obs.push(...res.overbars);
      }
      return { staffN: sm.staffN, staffId: sm.staffId, partId: sm.partId, staffTop: stMeta.staffTop, staffBottom: stMeta.staffBottom, events: evs, overbars: obs };
    });
    laidMeasures.push({
      measureId: m.measureId, measureIndex: m.measureIndex, measureNumber: m.measureNumber, isPickup: m.isPickup, systemIndex,
      bbox: { x: barX, y: 0, width: Math.max(1, barW), height: sysHeight }, contentStartX, contentEndX, mNumBBox,
      staffTop: staffLayout[0]?.staffTop ?? mNumBandTotal, staffBottom: staffLayout[staffLayout.length - 1]?.staffBottom ?? sysHeight,
      keyChangeLabel: m.keyChangeLabel,
      ...(m.barlineLeft !== undefined ? { barlineLeft: m.barlineLeft } : {}),
      ...(m.barlineRight !== undefined ? { barlineRight: m.barlineRight } : {}),
      ...(m.repeatTimes !== undefined ? { repeatTimes: m.repeatTimes } : {}),
      ...(m.volta !== undefined ? { volta: m.volta } : {}),
      staves: stavesOut,
    });
    barX += barW;
  }
  return { systemIndex, height: sysHeight, measures: laidMeasures, staves: staffLayout, firstMeasureId: rowMeasures[0]!.measureId, lastMeasureId: rowMeasures[rowMeasures.length - 1]!.measureId };
}

function shiftSystemY(draft: SystemDraft, pageIndex: number, offsetY: number, leftX: number, usableW: number): LaidOutSystem {
  const shiftRect = (r: Rect): Rect => ({ x: r.x, y: r.y + offsetY, width: r.width, height: r.height });
  return {
    systemIndex: draft.systemIndex, pageIndex, bbox: { x: leftX, y: offsetY, width: usableW, height: draft.height },
    firstMeasureId: draft.firstMeasureId, lastMeasureId: draft.lastMeasureId,
    staves: draft.staves.map((st) => ({ ...st, staffTop: st.staffTop + offsetY, staffBottom: st.staffBottom + offsetY, labelY: st.labelY + offsetY })),
    measures: draft.measures.map((m) => ({
      ...m, bbox: shiftRect(m.bbox), mNumBBox: m.mNumBBox ? shiftRect(m.mNumBBox) : null,
      staffTop: m.staffTop + offsetY, staffBottom: m.staffBottom + offsetY,
      staves: m.staves.map((sm) => ({
        ...sm, staffTop: sm.staffTop + offsetY, staffBottom: sm.staffBottom + offsetY,
        overbars: sm.overbars.map((ob) => ({ ...ob, y: ob.y + offsetY })),
        events: sm.events.map((ev) => ({
          ...ev, bbox: shiftRect(ev.bbox), noteheadCenterY: ev.noteheadCenterY + offsetY,
          staffTop: ev.staffTop + offsetY, staffBottom: ev.staffBottom + offsetY,
          primarySlot: { ...ev.primarySlot, y: ev.primarySlot.y + offsetY },
          sustainSlots: ev.sustainSlots.map((s) => ({ ...s, y: s.y + offsetY })),
          lyricPositions: ev.lyricPositions.map((l) => ({ ...l, y: l.y + offsetY })),
        })),
      })),
    })),
  };
}

/** Pure zero-DOM responsive beat-grid layout transforming ProjectedNotasiScore into NotasiLayoutDocument. */
export function layoutNotasiAngkaScore(
  projected: ProjectedNotasiScore, config: RenderConfig, options?: NotasiLayoutOptions
): NotasiLayoutDocument {
  const metrics = NotasiLayoutMetrics.forConfig(config);
  const colWeightsByBar = projected.measures.map((m) => measureColumnNaturalWeights(m, metrics));
  const naturalWidths = projected.measures.map((_, idx) => colWeightsByBar[idx]!.reduce((acc, w) => acc + w, 0) + metrics.barPadL + metrics.barPadR);
  const measured = naturalWidths.map((naturalWidth, measureIndex) => ({ measureIndex, naturalWidth }));
  const sysLeftX = metrics.marginX + metrics.labelGutterW;
  const usableW = metrics.usableSystemWidth();
  const drafts = new ResponsiveSystemPackingPolicy().pack(measured, usableW, metrics.pageWidth).map((row, sIdx) =>
    buildSystemDraft(sIdx, row, projected, colWeightsByBar, naturalWidths, metrics)
  );
  const metaParts: string[] = [`${projected.rootTimeSignature.beats}/${projected.rootTimeSignature.beatType}`];
  if (projected.rootTempo) metaParts.push(`♩ = ${projected.rootTempo.bpm}`);
  const headerStrip: LaidOutHeaderStrip = {
    keyLabel: projected.doKeyLabel, metaLabel: metaParts.join(" · "),
    y: metrics.marginTop + metrics.headerHeight * 0.68, leftX: metrics.marginX, rightX: metrics.pageWidth - metrics.marginX,
  };
  const isPaginated = config.layoutMode === "paginated";
  const targetPageH = options?.pageHeightPx ?? DEFAULT_PAGE_HEIGHT_PX;
  const pages: LaidOutPage[] = [];
  let currentSystems: LaidOutSystem[] = [];
  let pageIndex = 0;
  let cursorY = metrics.marginTop + metrics.headerHeight + metrics.headerGap;
  const flushPage = (): void => {
    const lastSys = currentSystems[currentSystems.length - 1];
    const height = lastSys ? lastSys.bbox.y + lastSys.bbox.height + metrics.marginBottom : metrics.marginTop + metrics.marginBottom + 1;
    pages.push({ pageIndex, width: metrics.pageWidth, height, headerStrip: pageIndex === 0 ? headerStrip : null, systems: currentSystems });
    pageIndex += 1; currentSystems = []; cursorY = metrics.marginTop;
  };
  for (const draft of drafts) {
    if (isPaginated && currentSystems.length > 0 && cursorY + draft.height + metrics.marginBottom > targetPageH) flushPage();
    currentSystems.push(shiftSystemY(draft, pageIndex, cursorY, sysLeftX, usableW));
    cursorY += draft.height + metrics.systemGap;
  }
  if (currentSystems.length > 0 || pages.length === 0) flushPage();
  return { title: projected.title, composer: projected.composer, fontScale: metrics.fontScale, digitFontPx: metrics.digitFontPx, lyricFontPx: metrics.lyricFontPx, pages, spans: projected.spans };
}
