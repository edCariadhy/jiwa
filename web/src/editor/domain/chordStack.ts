import type { ScoreDTO } from "../../contracts";
import type { Rational } from "../../contracts";
import { CursorPosition } from "./cursor";

const VOCAL_ROLES = new Set(["soprano", "alto", "tenor", "bass"]);

/**
 * Immutable Value Object managing Vertical Chord-Stack (X) S->A->T->B progression.
 */
export class ChordStackSession {
  public readonly measureId: string;
  public readonly offset: Rational;
  public readonly staffOrder: readonly string[];
  public readonly currentIndex: number;
  public readonly accumulatedMidi: readonly number[];

  private constructor(
    measureId: string,
    offset: Rational,
    staffOrder: readonly string[],
    currentIndex: number,
    accumulatedMidi: readonly number[],
  ) {
    this.measureId = measureId;
    this.offset = offset;
    this.staffOrder = staffOrder;
    this.currentIndex = currentIndex;
    this.accumulatedMidi = accumulatedMidi;
  }

  public static startAt(
    score: ScoreDTO,
    measureId: string,
    offset: Rational,
    startStaffId?: string,
  ): ChordStackSession | null {
    const vocalStaves = CursorPosition.listStaves(score)
      .filter((s) => VOCAL_ROLES.has(s.partRole))
      .map((s) => s.staffId);
    if (vocalStaves.length < 2) return null;
    const startIdx = startStaffId ? Math.max(0, vocalStaves.indexOf(startStaffId)) : 0;
    return new ChordStackSession(measureId, offset, vocalStaves, startIdx, []);
  }

  public activeStaffId(): string | null {
    return this.staffOrder[this.currentIndex] ?? null;
  }

  public advanceWithPitch(enteredMidi: number): {
    readonly next: ChordStackSession;
    readonly completedColumn: boolean;
    readonly pitches: readonly number[];
  } {
    const pitches = [...this.accumulatedMidi, enteredMidi];
    const nextIdx = this.currentIndex + 1;
    if (nextIdx >= this.staffOrder.length) {
      return {
        next: new ChordStackSession(this.measureId, this.offset, this.staffOrder, 0, []),
        completedColumn: true,
        pitches,
      };
    }
    return {
      next: new ChordStackSession(this.measureId, this.offset, this.staffOrder, nextIdx, pitches),
      completedColumn: false,
      pitches,
    };
  }
}
