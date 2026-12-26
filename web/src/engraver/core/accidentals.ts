import { Rational } from "../../contracts/rational";
import type {
  Alter,
  ChordEventDTO,
  NoteEventDTO,
  Pitch,
  PitchStep,
  VoiceDTO,
} from "../../contracts/score";
import { EngraverError } from "./errors";
import type { KeySignatureSpec } from "./keySignature";

export type MeiAccid = "ff" | "f" | "n" | "s" | "ss";

const ALTER_TO_MEI: Readonly<Record<Alter, MeiAccid>> = {
  [-2]: "ff",
  [-1]: "f",
  [0]: "n",
  [1]: "s",
  [2]: "ss",
};

export interface ResolvedAccidental {
  readonly nextState: BarAccidentalState;
  readonly accid: MeiAccid | null;
  readonly accidGes: MeiAccid | null;
  readonly isCautionary: boolean;
}

export interface MeasureVoiceAccidentalResult {
  readonly resolvedByEventId: ReadonlyMap<string, ResolvedAccidental>;
  readonly resolvedChordByEventId: ReadonlyMap<string, readonly ResolvedAccidental[]>;
  readonly nextState: BarAccidentalState;
}

interface ChronologicalPitchedEntry {
  readonly onset: Rational;
  readonly graceRank: -1 | 1;
  readonly layerIdx: number;
  readonly seqIdx: number;
  readonly event: NoteEventDTO | ChordEventDTO;
}

/** Pure immutable per-staff (step, octave) accidental state machine across layers and barlines (EI-5). */
export class BarAccidentalState {
  private readonly keySig: KeySignatureSpec;
  private readonly barAlters: ReadonlyMap<string, Alter>;
  private readonly cautionarySlots: ReadonlySet<string>;

  private constructor(
    keySig: KeySignatureSpec,
    barAlters: ReadonlyMap<string, Alter>,
    cautionarySlots: ReadonlySet<string>
  ) {
    this.keySig = keySig;
    this.barAlters = barAlters;
    this.cautionarySlots = cautionarySlots;
  }

  static initial(keySig: KeySignatureSpec): BarAccidentalState {
    return new BarAccidentalState(keySig, new Map(), new Set());
  }

  resolveNote(pitch: Pitch): ResolvedAccidental {
    const meiAccid = ALTER_TO_MEI[pitch.alter];
    if (!meiAccid) {
      throw new EngraverError("ErrInvalidScoreInput", "Unsupported pitch alter", { pitch });
    }

    const slot = `${pitch.step}:${pitch.octave}`;
    const defaultAlter = this.keySig.defaultAlter(pitch.step);
    const activeAlter = this.barAlters.get(slot) ?? defaultAlter;

    if (pitch.alter !== activeAlter) {
      const nextAlters = new Map(this.barAlters);
      nextAlters.set(slot, pitch.alter);
      const nextCautionary = new Set(this.cautionarySlots);
      nextCautionary.delete(slot);
      return {
        nextState: new BarAccidentalState(this.keySig, nextAlters, nextCautionary),
        accid: meiAccid,
        accidGes: null,
        isCautionary: false,
      };
    }

    if (this.cautionarySlots.has(slot)) {
      const nextCautionary = new Set(this.cautionarySlots);
      nextCautionary.delete(slot);
      return {
        nextState: new BarAccidentalState(this.keySig, this.barAlters, nextCautionary),
        accid: meiAccid,
        accidGes: null,
        isCautionary: true,
      };
    }

    const accidGes = pitch.alter !== 0 || pitch.alter !== defaultAlter ? meiAccid : null;
    return {
      nextState: this,
      accid: null,
      accidGes,
      isCautionary: false,
    };
  }

  /** Resolves all tones of a chord in ascending pitch order with same-octave split-alter protection. */
  resolveChord(pitches: readonly Pitch[]): {
    readonly tones: readonly ResolvedAccidental[];
    readonly nextState: BarAccidentalState;
  } {
    const slotCounts = new Map<string, number>();
    for (const p of pitches) {
      const slot = `${p.step}:${p.octave}`;
      slotCounts.set(slot, (slotCounts.get(slot) ?? 0) + 1);
    }

    const tones: ResolvedAccidental[] = [];
    let state: BarAccidentalState = this;
    for (const p of pitches) {
      const slot = `${p.step}:${p.octave}`;
      const res = state.resolveNote(p);
      if ((slotCounts.get(slot) ?? 0) > 1 && res.accid === null) {
        tones.push({
          nextState: res.nextState,
          accid: ALTER_TO_MEI[p.alter],
          accidGes: null,
          isCautionary: false,
        });
      } else {
        tones.push(res);
      }
      state = res.nextState;
    }

    return { tones, nextState: state };
  }

  /** Resolves all notes and chords across 1-4 voices on a staff in chronological exact rational onset order. */
  resolveMeasureVoices(voices: readonly VoiceDTO[]): MeasureVoiceAccidentalResult {
    const entries: ChronologicalPitchedEntry[] = [];

    for (let layerIdx = 0; layerIdx < voices.length; layerIdx++) {
      const voice = voices[layerIdx];
      if (!voice) continue;
      let onset = Rational.ZERO;
      for (let seqIdx = 0; seqIdx < voice.events.length; seqIdx++) {
        const ev = voice.events[seqIdx]!;
        if (ev.kind === "note" || ev.kind === "chord") {
          entries.push({
            onset,
            graceRank: ev.grace !== undefined ? -1 : 1,
            layerIdx,
            seqIdx,
            event: ev,
          });
        }
        onset = onset.add(Rational.fromFraction(ev.duration));
      }
    }

    entries.sort(
      (a, b) =>
        a.onset.compare(b.onset) ||
        a.graceRank - b.graceRank ||
        a.layerIdx - b.layerIdx ||
        a.seqIdx - b.seqIdx
    );

    const resolvedByEventId = new Map<string, ResolvedAccidental>();
    const resolvedChordByEventId = new Map<string, readonly ResolvedAccidental[]>();
    let state: BarAccidentalState = this;
    for (const entry of entries) {
      if (entry.event.kind === "chord") {
        const resolved = state.resolveChord(entry.event.pitches);
        resolvedChordByEventId.set(entry.event.eventId, resolved.tones);
        state = resolved.nextState;
      } else {
        const resolved = state.resolveNote(entry.event.pitch);
        resolvedByEventId.set(entry.event.eventId, resolved);
        state = resolved.nextState;
      }
    }

    return { resolvedByEventId, resolvedChordByEventId, nextState: state };
  }

  /** Resets per-bar alterations and promotes non-key-default final alters to 1-bar cautionary. */
  advanceBar(): BarAccidentalState {
    const nextCautionary = new Set<string>();
    for (const [slot, finalAlter] of this.barAlters.entries()) {
      const step = slot.split(":")[0] as PitchStep;
      if (finalAlter !== this.keySig.defaultAlter(step)) {
        nextCautionary.add(slot);
      }
    }
    return new BarAccidentalState(this.keySig, new Map(), nextCautionary);
  }

  /** Adopts a mid-score key signature change and clears stale bar/cautionary slots. */
  resetKeySignature(nextKeySig: KeySignatureSpec): BarAccidentalState {
    return new BarAccidentalState(nextKeySig, new Map(), new Set());
  }
}
