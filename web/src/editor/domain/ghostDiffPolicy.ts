import type {
  AgentProposal,
  ClefKind,
  EventDTO,
  GhostDiffEventChange,
  GhostDiffModel,
  GhostDiffStatus,
  GhostDiffSummary,
  LintDiagnostic,
  MeasureHitBox,
  Pitch,
  RenderedScore,
  ScoreDTO,
} from "../../contracts";
import { Rational } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "./actions";
import type { EditorEffect } from "./effects";

export interface GhostDiffLedgerLine { readonly x1: number; readonly x2: number; readonly y: number; }
export interface GhostDiffNoteMarker {
  readonly key: string;
  readonly status: GhostDiffStatus;
  readonly measureId: string;
  readonly staffId: string;
  readonly cx: number;
  readonly cy: number;
  readonly rx: number;
  readonly ry: number;
  readonly ledgerLines: readonly GhostDiffLedgerLine[];
}
export interface GhostDiffRemovedMeasure {
  readonly measureId: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
export interface GhostDiffMeasureStub {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly count: number;
  readonly label: string;
}
export interface GhostDiffPageOverlay {
  readonly markers: readonly GhostDiffNoteMarker[];
  readonly removedMeasures: readonly GhostDiffRemovedMeasure[];
  readonly appendedStub: GhostDiffMeasureStub | null;
}

export type GhostDiffAction = Extract<
  EditorAction,
  { type: "ToggleGhostAudition" } | { type: "AcceptGhostDiff" } | { type: "CancelGhostDiff" }
>;
export interface GhostDiffTransition { readonly state: EditorSnapshot; readonly effects: readonly EditorEffect[]; }

export const EMPTY_GHOST_DIFF_PAGE_OVERLAY: GhostDiffPageOverlay = Object.freeze({
  markers: Object.freeze([]), removedMeasures: Object.freeze([]), appendedStub: null,
});

const DIATONIC_STEP: Readonly<Record<Pitch["step"], number>> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const CLEF_BOTTOM_LINE: Readonly<Record<ClefKind, number>> = {
  treble: 30, "treble-8vb": 23, alto: 24, tenor: 22, bass: 16,
};

interface IndexedPitchedEvent {
  readonly key: BeatDiffKey;
  readonly event: Exclude<EventDTO, { readonly kind: "rest" }>;
}

/** Immutable Value Object representing exact rational beat identity for score diffing (never eventId or float beats). */
export class BeatDiffKey {
  private constructor(
    public readonly partId: string,
    public readonly staffId: string,
    public readonly measureId: string,
    public readonly voiceSlot: number,
    public readonly offset: Rational,
    public readonly graceOrdinal: number,
  ) {
    Object.freeze(this);
  }

  public static create(p: {
    readonly partId: string;
    readonly staffId: string;
    readonly measureId: string;
    readonly voiceSlot: number;
    readonly offset: Rational;
    readonly graceOrdinal: number;
  }): BeatDiffKey {
    return new BeatDiffKey(p.partId, p.staffId, p.measureId, p.voiceSlot, p.offset, p.graceOrdinal);
  }

  public toKey(): string {
    return `${this.partId}|${this.staffId}|${this.measureId}|${this.voiceSlot}|${this.offset.num}/${this.offset.den}|${this.graceOrdinal}`;
  }

  public toSlotKey(): string {
    return `${this.staffId}|${this.measureId}|${this.voiceSlot}|${this.offset.num}/${this.offset.den}`;
  }

  public equals(other: BeatDiffKey): boolean { return this.toKey() === other.toKey(); }
}

function extractPitches(ev: Exclude<EventDTO, { readonly kind: "rest" }>): readonly Pitch[] {
  return ev.kind === "note" ? [ev.pitch] : ev.pitches;
}

function sortedPitchSig(ev: Exclude<EventDTO, { readonly kind: "rest" }>): string {
  return extractPitches(ev).map((p) => `${p.octave}:${DIATONIC_STEP[p.step]}:${p.alter}`).sort().join(",");
}

function isPitchedEquivalent(
  orig: Exclude<EventDTO, { readonly kind: "rest" }>,
  prop: Exclude<EventDTO, { readonly kind: "rest" }>,
): boolean {
  if (!Rational.fromFraction(orig.duration).equals(Rational.fromFraction(prop.duration))) return false;
  if ((orig.grace?.kind ?? "") !== (prop.grace?.kind ?? "")) return false;
  return sortedPitchSig(orig) === sortedPitchSig(prop);
}

function indexPitchedEvents(score: ScoreDTO): Map<string, IndexedPitchedEvent> {
  const map = new Map<string, IndexedPitchedEvent>();
  for (const part of score.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        measure.voices.forEach((voice, voiceSlot) => {
          let offset = Rational.ZERO;
          let graceRun = 0;
          for (const ev of voice.events) {
            if (ev.kind !== "rest" && ev.grace !== undefined) {
              graceRun += 1;
              const key = BeatDiffKey.create({ partId: part.partId, staffId: staff.staffId, measureId: measure.measureId, voiceSlot, offset, graceOrdinal: graceRun });
              map.set(key.toKey(), { key, event: ev });
              continue;
            }
            graceRun = 0;
            if (ev.kind !== "rest") {
              const key = BeatDiffKey.create({ partId: part.partId, staffId: staff.staffId, measureId: measure.measureId, voiceSlot, offset, graceOrdinal: 0 });
              map.set(key.toKey(), { key, event: ev });
            }
            offset = offset.add(Rational.fromFraction(ev.duration));
          }
        });
      }
    }
  }
  return map;
}

function getActiveTempoBpm(score: ScoreDTO): number | null {
  for (const m of score.measureMap) { if (m.tempo) return m.tempo.bpm; }
  return null;
}

function buildChange(
  status: GhostDiffStatus, key: BeatDiffKey, pitches: readonly Pitch[],
  ids: { readonly originalEventId?: string; readonly proposedEventId?: string },
): GhostDiffEventChange {
  return {
    key: key.toKey(), status, partId: key.partId, staffId: key.staffId, measureId: key.measureId,
    voiceSlot: key.voiceSlot, offsetNum: key.offset.num, offsetDen: key.offset.den, graceOrdinal: key.graceOrdinal,
    ...(ids.originalEventId ? { originalEventId: ids.originalEventId } : {}),
    ...(ids.proposedEventId ? { proposedEventId: ids.proposedEventId } : {}),
    pitches,
  };
}

function buildClefMap(orig: ScoreDTO, prop: ScoreDTO): Map<string, ClefKind> {
  const map = new Map<string, ClefKind>();
  for (const p of orig.parts) { for (const s of p.staves) map.set(s.staffId, s.clef); }
  for (const p of prop.parts) { for (const s of p.staves) map.set(s.staffId, s.clef); }
  return map;
}

function buildOffsetAnchors(orig: ScoreDTO, rendered: RenderedScore, pageIndex: number): Map<string, number> {
  const anchors = new Map<string, number>();
  for (const part of orig.parts) {
    for (const staff of part.staves) {
      for (const measure of staff.measures) {
        measure.voices.forEach((voice, voiceSlot) => {
          let offset = Rational.ZERO;
          for (const ev of voice.events) {
            if (ev.kind !== "rest" && ev.grace !== undefined) continue;
            const hit = rendered.events.get(ev.eventId);
            if (hit && hit.pageIndex === pageIndex) {
              const slotKey = `${staff.staffId}|${measure.measureId}|${voiceSlot}|${offset.num}/${offset.den}`;
              if (!anchors.has(slotKey)) anchors.set(slotKey, hit.anchorX);
            }
            offset = offset.add(Rational.fromFraction(ev.duration));
          }
        });
      }
    }
  }
  return anchors;
}

function resolveMarkerX(
  change: GhostDiffEventChange, mHit: MeasureHitBox, orig: ScoreDTO,
  rendered: RenderedScore, pageIndex: number, anchors: ReadonlyMap<string, number>,
): number {
  if (change.originalEventId) {
    const evHit = rendered.events.get(change.originalEventId);
    if (evHit && evHit.pageIndex === pageIndex) return evHit.anchorX;
  }
  const slotKey = `${change.staffId}|${change.measureId}|${change.voiceSlot}|${change.offsetNum}/${change.offsetDen}`;
  const slotAnchor = anchors.get(slotKey);
  const graceShift = change.graceOrdinal > 0 ? 8 * change.graceOrdinal : 0;
  if (slotAnchor !== undefined) return slotAnchor - graceShift;

  const mIdx = orig.measureMap.findIndex((m) => m.measureId === change.measureId);
  const rootTs = orig.measureMap[0]?.timeSignature ?? { beats: 4, beatType: 4 };
  const cap = mIdx >= 0 ? Rational.effectiveCapacity(orig.measureMap[mIdx]!, rootTs) : Rational.ONE;
  const ratio = cap.isPositive() ? Rational.of(change.offsetNum, change.offsetDen).div(cap) : Rational.ZERO;
  const frac = Math.min(0.94, Math.max(0.06, ratio.num / ratio.den));
  return mHit.contentStartX + Math.max(1, mHit.contentEndX - mHit.contentStartX) * frac - graceShift;
}

function computeLedgers(x: number, diatonic: number, bottomLine: number, staffBottom: number, halfSpace: number): readonly GhostDiffLedgerLine[] {
  const lines: GhostDiffLedgerLine[] = [];
  for (let step = bottomLine - 2; step >= diatonic; step -= 2) lines.push({ x1: x - 9, x2: x + 9, y: staffBottom - (step - bottomLine) * halfSpace });
  for (let step = bottomLine + 10; step <= diatonic; step += 2) lines.push({ x1: x - 9, x2: x + 9, y: staffBottom - (step - bottomLine) * halfSpace });
  return lines;
}

/** Pure domain policy for exact rational beat-keyed diffing, multi-system geometry projection, and ghost-diff reducer. */
export class GhostDiffPolicy {
  public static computeDiff(
    originalScore: ScoreDTO, proposedScore: ScoreDTO, proposal: AgentProposal,
    proposedDiagnostics: readonly LintDiagnostic[], hadPriorUndo: boolean,
  ): GhostDiffModel {
    const origMap = indexPitchedEvents(originalScore);
    const propMap = indexPitchedEvents(proposedScore);
    const changes: GhostDiffEventChange[] = [];
    let addedCount = 0; let modifiedCount = 0; let removedCount = 0;

    for (const [keyStr, p] of propMap.entries()) {
      const o = origMap.get(keyStr);
      if (!o) { addedCount += 1; changes.push(buildChange("added", p.key, extractPitches(p.event), { proposedEventId: p.event.eventId })); continue; }
      if (!isPitchedEquivalent(o.event, p.event)) {
        modifiedCount += 1;
        changes.push(buildChange("modified", p.key, extractPitches(p.event), { originalEventId: o.event.eventId, proposedEventId: p.event.eventId }));
      }
    }
    for (const [keyStr, o] of origMap.entries()) {
      if (propMap.has(keyStr)) continue;
      removedCount += 1;
      changes.push(buildChange("removed", o.key, extractPitches(o.event), { originalEventId: o.event.eventId }));
    }

    const origM = new Set(originalScore.measureMap.map((m) => m.measureId));
    const propM = new Set(proposedScore.measureMap.map((m) => m.measureId));
    const origP = new Set(originalScore.parts.map((p) => p.partId));
    const fromBpm = getActiveTempoBpm(originalScore);
    const toBpm = getActiveTempoBpm(proposedScore);
    const summary: GhostDiffSummary = {
      addedCount, modifiedCount, removedCount,
      appendedMeasureCount: proposedScore.measureMap.filter((m) => !origM.has(m.measureId)).length,
      removedMeasureIds: originalScore.measureMap.filter((m) => !propM.has(m.measureId)).map((m) => m.measureId),
      addedPartNames: proposedScore.parts.filter((p) => !origP.has(p.partId)).map((p) => p.name),
      tempoChange: fromBpm !== null && toBpm !== null && fromBpm !== toBpm ? { fromBpm, toBpm } : null,
      metadataChanged: originalScore.metadata.title !== proposedScore.metadata.title || originalScore.metadata.composer !== proposedScore.metadata.composer,
    };
    return {
      proposal, originalScore, proposedScore, proposedDiagnostics, changes, summary,
      auditionTrack: "original", replacesUndoHistoryHint: proposal.kind === "full-score" && hadPriorUndo,
    };
  }

  public static projectToPage(
    diff: GhostDiffModel | null, originalScore: ScoreDTO, proposedScore: ScoreDTO, rendered: RenderedScore, pageIndex: number,
  ): GhostDiffPageOverlay {
    if (!diff) return EMPTY_GHOST_DIFF_PAGE_OVERLAY;
    const clefByStaff = buildClefMap(originalScore, proposedScore);
    const anchors = buildOffsetAnchors(originalScore, rendered, pageIndex);
    const markers: GhostDiffNoteMarker[] = [];

    for (const change of diff.changes) {
      const mHit = rendered.measures.get(change.measureId);
      if (!mHit || mHit.pageIndex !== pageIndex) continue;
      const staffHit = rendered.staves.find((s) => s.staffId === change.staffId && s.pageIndex === pageIndex && s.systemIndex === mHit.systemIndex);
      if (!staffHit) continue;
      const x = resolveMarkerX(change, mHit, originalScore, rendered, pageIndex, anchors);
      const bottomLine = CLEF_BOTTOM_LINE[clefByStaff.get(change.staffId) ?? "treble"];
      const halfSpace = (staffHit.staffBottom - staffHit.staffTop) / 8;
      change.pitches.forEach((pitch, idx) => {
        const diatonic = pitch.octave * 7 + DIATONIC_STEP[pitch.step];
        markers.push({
          key: change.pitches.length === 1 ? change.key : `${change.key}#${idx}`,
          status: change.status, measureId: change.measureId, staffId: change.staffId,
          cx: x, cy: staffHit.staffBottom - (diatonic - bottomLine) * halfSpace, rx: 5.5, ry: 4,
          ledgerLines: computeLedgers(x, diatonic, bottomLine, staffHit.staffBottom, halfSpace),
        });
      });
    }

    const removedMeasures: GhostDiffRemovedMeasure[] = [];
    for (const mId of diff.summary.removedMeasureIds) {
      const mHit = rendered.measures.get(mId);
      if (!mHit || mHit.pageIndex !== pageIndex) continue;
      removedMeasures.push({ measureId: mId, x: mHit.bbox.x, y: mHit.staffTop, width: mHit.bbox.width, height: Math.max(24, mHit.staffBottom - mHit.staffTop) });
    }

    let appendedStub: GhostDiffMeasureStub | null = null;
    const count = diff.summary.appendedMeasureCount;
    if (count > 0) {
      const lastMeta = originalScore.measureMap[originalScore.measureMap.length - 1];
      const lastHit = lastMeta ? rendered.measures.get(lastMeta.measureId) : undefined;
      if (lastHit && lastHit.pageIndex === pageIndex) {
        appendedStub = { x: lastHit.contentEndX + 10, y: lastHit.staffTop, width: 52, height: Math.max(24, lastHit.staffBottom - lastHit.staffTop), count, label: count === 1 ? "+1 bar" : `+${count} bars` };
      }
    }
    return { markers, removedMeasures, appendedStub };
  }

  public static applyAction(action: GhostDiffAction, snap: EditorSnapshot): GhostDiffTransition {
    const diff = snap.ghostDiff;
    if (!diff) return { state: snap, effects: [] };
    if (action.type === "ToggleGhostAudition") {
      const track = diff.auditionTrack === "original" ? "proposed" : "original";
      return { state: { ...snap, ghostDiff: { ...diff, auditionTrack: track } }, effects: [{ type: "SyncGhostAuditionTrack", track }, { type: "RenderOverlay" }] };
    }
    if (action.type === "CancelGhostDiff") {
      return { state: { ...snap, ghostDiff: null }, effects: [{ type: "TeardownGhostDiffAudio" }, { type: "RenderOverlay" }, { type: "FocusCanvas" }] };
    }
    if (!snap.score) return { state: snap, effects: [] };
    if (diff.proposal.kind === "commands") {
      return {
        state: { ...snap, ghostDiff: null, ghostFullScoreRollback: null },
        effects: [{ type: "TeardownGhostDiffAudio" }, { type: "CommitGhostCommands", commands: diff.proposal.commands, label: "agent-proposal" }],
      };
    }
    return {
      state: { ...snap, ghostDiff: null, ghostFullScoreRollback: { beforeJson: JSON.stringify(snap.score), afterJson: diff.proposal.scoreJson, phase: "applied" } },
      effects: [{ type: "TeardownGhostDiffAudio" }, { type: "CommitGhostFullScore", scoreJson: diff.proposal.scoreJson }],
    };
  }
}
