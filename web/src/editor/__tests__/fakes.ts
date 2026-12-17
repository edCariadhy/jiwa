import type {
  AudioBackendMode,
  Command,
  DispatchResult,
  EngraverOptions,
  EngraverPort,
  EventDTO,
  EventHitBox,
  HistoryMeta,
  MeasureDTO,
  MeasureHitBox,
  MeasureMetaDTO,
  Pitch,
  PitchStep,
  PlaybackPlan,
  PlaybackPort,
  PlayheadFrame,
  RenderedScore,
  ScoreCorePort,
  ScoreDTO,
  TimedEvent,
  TransportState,
} from "../../contracts";
import { RationalOffset } from "../domain/rational";

const STEP_INDEX: Record<PitchStep, number> = {
  C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6,
};
const STEP_SEMITONE: Record<PitchStep, number> = {
  C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11,
};

function pitchToMidi(p: Pitch): number {
  return (p.octave + 1) * 12 + STEP_SEMITONE[p.step] + p.alter;
}

function defaultAlterForKey(step: PitchStep, fifths: number): -1 | 0 | 1 {
  const sharps: PitchStep[] = ["F", "C", "G", "D", "A", "E", "B"];
  const flats: PitchStep[] = ["B", "E", "A", "D", "G", "C", "F"];
  if (fifths > 0 && sharps.slice(0, fifths).includes(step)) return 1;
  if (fifths < 0 && flats.slice(0, -fifths).includes(step)) return -1;
  return 0;
}

function cloneScore(s: ScoreDTO): ScoreDTO {
  return JSON.parse(JSON.stringify(s)) as ScoreDTO;
}

/**
 * Deterministic in-memory ScoreCorePort fake for EditorShell integration tests.
 */
export class FakeScoreCore implements ScoreCorePort {
  public callCount = 0;
  private score: ScoreDTO;
  private undoStack: ScoreDTO[] = [];
  private redoStack: ScoreDTO[] = [];
  private revision = 0;
  private cleanRevision = 0;
  private revSeq = 0;
  private undoRevs: number[] = [];
  private redoRevs: number[] = [];

  public constructor() {
    this.score = this.createInitialScore();
  }

  public async init(): Promise<void> {}

  public getScore(): ScoreDTO {
    return this.score;
  }

  public getHistoryMeta(): HistoryMeta {
    return {
      revision: this.revision,
      cleanRevision: this.cleanRevision,
      isDirty: this.revision !== this.cleanRevision,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
    };
  }

  public dispatch(cmd: Command): DispatchResult {
    this.callCount++;
    const before = cloneScore(this.score);
    const next = cloneScore(this.score);
    let nextId = next.nextId;
    const mint = (prefix: string) => `${prefix}_${nextId++}`;
    const map = [...next.measureMap];
    const measures = [...next.parts[0]!.staves[0]!.measures];
    const rootTs = map[0]!.timeSignature ?? { beats: 4, beatType: 4 };
    const fifths = map[0]!.keySignature?.fifths ?? 0;

    const findLastNote = (): Pitch | null => {
      for (let i = measures.length - 1; i >= 0; i--) {
        const evs = measures[i]!.voices[0]!.events;
        for (let j = evs.length - 1; j >= 0; j--) {
          const e = evs[j]!;
          if (e.kind === "note") return e.pitch;
        }
      }
      return null;
    };

    const resolvePitch = (step: PitchStep): Pitch => {
      const prev = findLastNote();
      if (!prev) return { step, alter: defaultAlterForKey(step, fifths), octave: 4 };
      const prevPos = prev.octave * 7 + STEP_INDEX[prev.step];
      let bestOctave = prev.octave;
      let bestDist = Infinity;
      for (const oct of [prev.octave - 1, prev.octave, prev.octave + 1]) {
        const cand = { step, alter: defaultAlterForKey(step, fifths), octave: oct };
        const midi = pitchToMidi(cand);
        if (midi < 48 || midi > 96) continue;
        const dist = Math.abs(oct * 7 + STEP_INDEX[step] - prevPos);
        if (dist < bestDist) {
          bestDist = dist;
          bestOctave = oct;
        }
      }
      return { step, alter: defaultAlterForKey(step, fifths), octave: bestOctave };
    };

    const setMeasures = (newMap: MeasureMetaDTO[], newMeasures: MeasureDTO[], createdEventId?: string, affected: string[] = []): DispatchResult => {
      this.undoStack.push(before);
      this.undoRevs.push(this.revision);
      this.redoStack = [];
      this.redoRevs = [];
      this.revision = ++this.revSeq;
      this.score = {
        ...next,
        nextId,
        measureMap: newMap,
        parts: [{ ...next.parts[0]!, staves: [{ ...next.parts[0]!.staves[0]!, measures: newMeasures }] }],
      };
      return { ok: true, history: this.getHistoryMeta(), affectedMeasureIds: affected, createdEventId, fullScore: this.score };
    };

    if (cmd.type === "PutEvent") {
      const mIdx = map.findIndex((m) => m.measureId === cmd.measureId);
      if (mIdx < 0) return { ok: false, error: { code: "ErrInvalidTarget", message: "Measure not found" }, history: this.getHistoryMeta() };
      const cap = RationalOffset.effectiveCapacity(map[mIdx]!, rootTs);
      const off = RationalOffset.fromFraction(cmd.offset);
      const dur = RationalOffset.fromFraction(cmd.duration);
      if (off.add(dur).gt(cap)) {
        return {
          ok: false,
          history: this.getHistoryMeta(),
          error: {
            code: "ErrBarOverflow",
            message: "Bar overflow",
            overflow: {
              measureId: cmd.measureId,
              voiceId: cmd.voiceId,
              offset: cmd.offset,
              attemptedDuration: cmd.duration,
              remainingCapacity: cap.sub(off).toFractionDTO(),
            },
          },
        };
      }
      const evId = mint("e");
      const newEv: EventDTO = cmd.kind === "note"
        ? { eventId: evId, kind: "note", duration: cmd.duration, pitch: cmd.pitch ?? resolvePitch(cmd.pitchInput!.step) }
        : { eventId: evId, kind: "rest", duration: cmd.duration };

      const oldEvents = measures[mIdx]!.voices[0]!.events;
      const newEvents: EventDTO[] = [];
      let cur = RationalOffset.ZERO;
      let inserted = false;
      const endTarget = off.add(dur);
      for (const e of oldEvents) {
        const ed = RationalOffset.fromFraction(e.duration);
        const eEnd = cur.add(ed);
        if (eEnd.lte(off) || cur.gte(endTarget)) {
          newEvents.push(e);
        } else {
          if (cur.lt(off)) {
            newEvents.push({ eventId: mint("e"), kind: "rest", duration: off.sub(cur).toFractionDTO() });
          }
          if (!inserted) {
            newEvents.push(newEv);
            inserted = true;
          }
          if (eEnd.gt(endTarget)) {
            newEvents.push({ eventId: mint("e"), kind: "rest", duration: eEnd.sub(endTarget).toFractionDTO() });
          }
        }
        cur = eEnd;
      }
      measures[mIdx] = { ...measures[mIdx]!, voices: [{ voiceId: cmd.voiceId, events: newEvents }] };
      return setMeasures(map, measures, evId, [cmd.measureId]);
    }

    if (cmd.type === "AppendMeasureAndPutEvent") {
      const mId = mint("m");
      const vId = mint("v");
      const evId = mint("e");
      const cap = RationalOffset.of(rootTs.beats, rootTs.beatType);
      const dur = RationalOffset.fromFraction(cmd.duration);
      if (dur.gt(cap)) {
        return {
          ok: false,
          history: this.getHistoryMeta(),
          error: {
            code: "ErrBarOverflow",
            message: "Bar overflow",
            overflow: { measureId: mId, voiceId: vId, offset: { num: 0, den: 1 }, attemptedDuration: cmd.duration, remainingCapacity: cap.toFractionDTO() },
          },
        };
      }
      const ev: EventDTO = cmd.kind === "note"
        ? { eventId: evId, kind: "note", duration: cmd.duration, pitch: cmd.pitch ?? resolvePitch(cmd.pitchInput!.step) }
        : { eventId: evId, kind: "rest", duration: cmd.duration };
      const rem = cap.sub(dur);
      const evs: EventDTO[] = rem.isPositive() ? [ev, { eventId: mint("e"), kind: "rest", duration: rem.toFractionDTO() }] : [ev];
      map.push({ measureId: mId, index: map.length });
      measures.push({ measureId: mId, voices: [{ voiceId: vId, events: evs }] });
      return setMeasures(map, measures, evId, [mId]);
    }

    if (cmd.type === "TransposeEvent") {
      const mIdx = map.findIndex((m) => m.measureId === cmd.measureId);
      if (mIdx < 0) return { ok: false, error: { code: "ErrInvalidTarget", message: "Missing" }, history: this.getHistoryMeta() };
      const evs = measures[mIdx]!.voices[0]!.events.map((e) => {
        if (e.eventId !== cmd.eventId || e.kind !== "note") return e;
        return { ...e, pitch: { ...e.pitch, octave: Math.max(3, Math.min(7, e.pitch.octave + (cmd.octaves ?? 0))) } };
      });
      measures[mIdx] = { ...measures[mIdx]!, voices: [{ voiceId: cmd.voiceId, events: evs }] };
      return setMeasures(map, measures, undefined, [cmd.measureId]);
    }

    if (cmd.type === "DeleteEvent") {
      const mIdx = map.findIndex((m) => m.measureId === cmd.measureId);
      if (mIdx < 0) return { ok: false, error: { code: "ErrInvalidTarget", message: "Missing" }, history: this.getHistoryMeta() };
      const evs = measures[mIdx]!.voices[0]!.events.map((e) =>
        e.eventId === cmd.eventId ? { eventId: mint("e"), kind: "rest" as const, duration: e.duration } : e,
      );
      measures[mIdx] = { ...measures[mIdx]!, voices: [{ voiceId: cmd.voiceId, events: evs }] };
      return setMeasures(map, measures, undefined, [cmd.measureId]);
    }

    if (cmd.type === "AppendMeasure") {
      const mId = mint("m");
      const vId = mint("v");
      const cap = RationalOffset.of(rootTs.beats, rootTs.beatType);
      map.push({ measureId: mId, index: map.length });
      measures.push({ measureId: mId, voices: [{ voiceId: vId, events: [{ eventId: mint("e"), kind: "rest", duration: cap.toFractionDTO() }] }] });
      return setMeasures(map, measures, undefined, [mId]);
    }

    if (cmd.type === "SetTimeSignature") {
      const newTs = { beats: cmd.beats, beatType: cmd.beatType };
      map[0] = { ...map[0]!, timeSignature: newTs };
      const newCap = RationalOffset.of(cmd.beats, cmd.beatType);
      for (let i = 0; i < measures.length; i++) {
        const cap = map[i]!.capacityOverride ? RationalOffset.fromFraction(map[i]!.capacityOverride!) : newCap;
        measures[i] = { ...measures[i]!, voices: [{ voiceId: measures[i]!.voices[0]!.voiceId, events: [{ eventId: mint("e"), kind: "rest", duration: cap.toFractionDTO() }] }] };
      }
      return setMeasures(map, measures);
    }

    if (cmd.type === "SetPickupDuration") {
      map[0] = { ...map[0]!, capacityOverride: cmd.capacityOverride ?? undefined };
      const cap = RationalOffset.effectiveCapacity(map[0]!, rootTs);
      measures[0] = { ...measures[0]!, voices: [{ voiceId: measures[0]!.voices[0]!.voiceId, events: [{ eventId: mint("e"), kind: "rest", duration: cap.toFractionDTO() }] }] };
      return setMeasures(map, measures);
    }

    if (cmd.type === "SetMetadata") {
      this.undoStack.push(before);
      this.undoRevs.push(this.revision);
      this.redoStack = [];
      this.redoRevs = [];
      this.revision = ++this.revSeq;
      this.score = { ...next, metadata: { title: cmd.title ?? next.metadata.title, composer: cmd.composer ?? next.metadata.composer } };
      return { ok: true, history: this.getHistoryMeta(), affectedMeasureIds: [], fullScore: this.score };
    }

    return setMeasures(map, measures);
  }

  public undo(): DispatchResult {
    this.callCount++;
    const prev = this.undoStack.pop();
    const prevRev = this.undoRevs.pop();
    if (!prev || prevRev === undefined) return { ok: true, history: this.getHistoryMeta(), affectedMeasureIds: [] };
    this.redoStack.push(this.score);
    this.redoRevs.push(this.revision);
    this.score = prev;
    this.revision = prevRev;
    return { ok: true, history: this.getHistoryMeta(), affectedMeasureIds: [], fullScore: this.score };
  }

  public redo(): DispatchResult {
    this.callCount++;
    const next = this.redoStack.pop();
    const nextRev = this.redoRevs.pop();
    if (!next || nextRev === undefined) return { ok: true, history: this.getHistoryMeta(), affectedMeasureIds: [] };
    this.undoStack.push(this.score);
    this.undoRevs.push(this.revision);
    this.score = next;
    this.revision = nextRev;
    return { ok: true, history: this.getHistoryMeta(), affectedMeasureIds: [], fullScore: this.score };
  }

  public compilePlayback(): PlaybackPlan {
    this.callCount++;
    const bpm = this.score.measureMap[0]?.tempo?.bpm ?? 120;
    const secPerWhole = (60 / bpm) * 4;
    const events: TimedEvent[] = [];
    let cursorBeat = RationalOffset.ZERO;
    let cursorSec = 0;

    for (const m of this.score.parts[0]!.staves[0]!.measures) {
      for (const ev of m.voices[0]!.events) {
        const dur = RationalOffset.fromFraction(ev.duration);
        const durSec = (dur.num / dur.den) * secPerWhole;
        events.push({
          eventId: ev.eventId,
          measureId: m.measureId,
          startBeat: cursorBeat.toFractionDTO(),
          durationBeat: ev.duration,
          startSec: cursorSec,
          durationSec: durSec,
          isRest: ev.kind === "rest",
          midiPitch: ev.kind === "note" ? pitchToMidi(ev.pitch) : -1,
          velocity: ev.kind === "note" ? 90 : 0,
        });
        cursorBeat = cursorBeat.add(dur);
        cursorSec += durSec;
      }
    }
    return {
      scoreRevision: this.revision,
      tempoBpm: bpm,
      totalDurationBeat: cursorBeat.toFractionDTO(),
      totalDurationSec: cursorSec,
      events,
    };
  }

  public exportJson(): string {
    return JSON.stringify(this.score, null, 2);
  }

  public loadJson(rawJson: string): DispatchResult {
    try {
      const parsed = JSON.parse(rawJson) as ScoreDTO;
      if (parsed.schemaVersion !== "1.0") {
        return { ok: false, error: { code: "ErrSchemaVersion", message: "Invalid schemaVersion" }, history: this.getHistoryMeta() };
      }
      this.score = parsed;
      this.undoStack = [];
      this.redoStack = [];
      this.revision = 0;
      this.cleanRevision = 0;
      return { ok: true, history: this.getHistoryMeta(), affectedMeasureIds: [], fullScore: this.score };
    } catch {
      return { ok: false, error: { code: "ErrInvalidScore", message: "Malformed JSON" }, history: this.getHistoryMeta() };
    }
  }

  public markClean(): HistoryMeta {
    this.cleanRevision = this.revision;
    return this.getHistoryMeta();
  }

  public dispose(): void {}

  private createInitialScore(): ScoreDTO {
    return {
      schemaVersion: "1.0",
      nextId: 15,
      metadata: { title: "Untitled", composer: "" },
      measureMap: [
        { measureId: "m_1", index: 0, timeSignature: { beats: 4, beatType: 4 }, keySignature: { fifths: 0, mode: "major" }, tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 } },
        { measureId: "m_2", index: 1 },
        { measureId: "m_3", index: 2 },
        { measureId: "m_4", index: 3 },
      ],
      parts: [{
        partId: "p_1",
        name: "Melody",
        staves: [{
          staffId: "s_1",
          clef: "treble",
          measures: [
            { measureId: "m_1", voices: [{ voiceId: "v_1", events: [{ eventId: "e_1", kind: "rest", duration: { num: 1, den: 1 } }] }] },
            { measureId: "m_2", voices: [{ voiceId: "v_2", events: [{ eventId: "e_2", kind: "rest", duration: { num: 1, den: 1 } }] }] },
            { measureId: "m_3", voices: [{ voiceId: "v_3", events: [{ eventId: "e_3", kind: "rest", duration: { num: 1, den: 1 } }] }] },
            { measureId: "m_4", voices: [{ voiceId: "v_4", events: [{ eventId: "e_4", kind: "rest", duration: { num: 1, den: 1 } }] }] },
          ],
        }],
      }],
    };
  }
}

export class FakeEngraver implements EngraverPort {
  public renderCount = 0;

  public async init(): Promise<void> {}

  public render(score: ScoreDTO, _options: EngraverOptions): RenderedScore {
    this.renderCount++;
    const events = new Map<string, EventHitBox>();
    const measures = new Map<string, MeasureHitBox>();
    const svgParts: string[] = [];

    let x = 60;
    for (const m of score.parts[0]!.staves[0]!.measures) {
      const mStart = x;
      for (const ev of m.voices[0]!.events) {
        events.set(ev.eventId, {
          eventId: ev.eventId,
          measureId: m.measureId,
          pageIndex: 0,
          systemIndex: 0,
          bbox: { x, y: 120, width: 16, height: 14 },
          anchorX: x + 8,
          staffTop: 100,
          staffBottom: 140,
        });
        svgParts.push(`<g id="${ev.eventId}"><rect x="${x}" y="120" width="16" height="14"/></g>`);
        x += 36;
      }
      measures.set(m.measureId, {
        measureId: m.measureId,
        pageIndex: 0,
        systemIndex: 0,
        bbox: { x: mStart, y: 100, width: Math.max(60, x - mStart), height: 40 },
        contentEndX: x,
        staffTop: 100,
        staffBottom: 140,
      });
      x += 20;
    }

    return {
      pages: [{
        pageIndex: 0,
        viewBox: "0 0 920 300",
        width: 920,
        height: 300,
        svgMarkup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 920 300">${svgParts.join("")}</svg>`,
      }],
      events,
      measures,
      renderDurationMs: 2,
    };
  }

  public dispose(): void {}
}

export class FakePlayback implements PlaybackPort {
  public unlockOrder: string[] = [];
  public playCalls: number[] = [];
  public nextPauseReturnSec: number | null = null;
  private backend: AudioBackendMode = "idle";
  private transport: TransportState = "stopped";
  private pausedSec = 0;
  private playheadListeners = new Set<(f: PlayheadFrame) => void>();
  private endedListeners = new Set<() => void>();
  private backendListeners = new Set<(m: AudioBackendMode) => void>();

  public unlock(): void {
    this.unlockOrder.push("unlock");
  }

  public loadPlan(_plan: PlaybackPlan): void {}

  public async play(fromSec = 0): Promise<void> {
    this.unlockOrder.push("play");
    this.playCalls.push(fromSec);
    this.transport = "playing";
    this.pausedSec = fromSec;
    this.backend = "synth-fallback";
    for (const cb of this.backendListeners) cb(this.backend);
  }

  public pause(): number {
    this.transport = "paused";
    if (this.nextPauseReturnSec !== null) {
      this.pausedSec = this.nextPauseReturnSec;
      this.nextPauseReturnSec = null;
    }
    return this.pausedSec;
  }

  public stop(): void {
    this.transport = "stopped";
    this.pausedSec = 0;
  }

  public getBackendMode(): AudioBackendMode {
    return this.backend;
  }

  public getTransportState(): TransportState {
    return this.transport;
  }

  public onPlayhead(cb: (frame: PlayheadFrame) => void): () => void {
    this.playheadListeners.add(cb);
    return () => this.playheadListeners.delete(cb);
  }

  public onEnded(cb: () => void): () => void {
    this.endedListeners.add(cb);
    return () => this.endedListeners.delete(cb);
  }

  public onBackendChange(cb: (mode: AudioBackendMode) => void): () => void {
    this.backendListeners.add(cb);
    return () => this.backendListeners.delete(cb);
  }

  public emitPlayhead(frame: PlayheadFrame): void {
    for (const cb of this.playheadListeners) cb(frame);
  }

  public emitEnded(): void {
    this.transport = "stopped";
    for (const cb of this.endedListeners) cb();
  }

  public dispose(): void {
    this.playheadListeners.clear();
    this.endedListeners.clear();
    this.backendListeners.clear();
  }
}
