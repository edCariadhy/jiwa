import type { Alter, KeySignature, PitchStep } from "../../contracts/score";
import { EngraverError } from "./errors";

const SHARP_ORDER: readonly PitchStep[] = ["F", "C", "G", "D", "A", "E", "B"];
const FLAT_ORDER: readonly PitchStep[] = ["B", "E", "A", "D", "G", "C", "F"];

/** Encapsulates key signature fifths (-7..+7), diatonic default alters, and MEI @keysig. */
export class KeySignatureSpec {
  readonly fifths: number;
  readonly mode: "major" | "minor";

  private constructor(fifths: number, mode: "major" | "minor") {
    this.fifths = fifths;
    this.mode = mode;
  }

  static fromDTO(keySig: KeySignature): KeySignatureSpec {
    if (
      !keySig ||
      !Number.isInteger(keySig.fifths) ||
      keySig.fifths < -7 ||
      keySig.fifths > 7 ||
      (keySig.mode !== "major" && keySig.mode !== "minor")
    ) {
      throw new EngraverError("ErrInvalidScoreInput", "Invalid key signature", {
        keySignature: keySig,
      });
    }
    return new KeySignatureSpec(keySig.fifths, keySig.mode);
  }

  defaultAlter(step: PitchStep): Alter {
    if (this.fifths > 0) {
      return SHARP_ORDER.slice(0, this.fifths).includes(step) ? 1 : 0;
    }
    if (this.fifths < 0) {
      return FLAT_ORDER.slice(0, -this.fifths).includes(step) ? -1 : 0;
    }
    return 0;
  }

  toMeiKeySig(): string {
    if (this.fifths === 0) return "0";
    return this.fifths > 0 ? `${this.fifths}s` : `${-this.fifths}f`;
  }
}
