import type { ClefKind } from "../../contracts/score";
import { EngraverError } from "./errors";

export type MeiClefShape = "G" | "C" | "F";

interface ClefDefinition {
  readonly shape: MeiClefShape;
  readonly line: 2 | 3 | 4;
  readonly dis: 8 | null;
  readonly disPlace: "below" | null;
}

const CLEF_TABLE: Readonly<Record<ClefKind, ClefDefinition>> = {
  treble: { shape: "G", line: 2, dis: null, disPlace: null },
  "treble-8vb": { shape: "G", line: 2, dis: 8, disPlace: "below" },
  alto: { shape: "C", line: 3, dis: null, disPlace: null },
  tenor: { shape: "C", line: 4, dis: null, disPlace: null },
  bass: { shape: "F", line: 4, dis: null, disPlace: null },
};

/** Immutable value object mapping ClefKind to exact MEI 5.0 clef attributes. */
export class ClefSpec {
  readonly kind: ClefKind;
  readonly shape: MeiClefShape;
  readonly line: 2 | 3 | 4;
  readonly dis: 8 | null;
  readonly disPlace: "below" | null;

  private constructor(kind: ClefKind, def: ClefDefinition) {
    this.kind = kind;
    this.shape = def.shape;
    this.line = def.line;
    this.dis = def.dis;
    this.disPlace = def.disPlace;
  }

  static fromKind(clef: ClefKind): ClefSpec {
    const def = CLEF_TABLE[clef];
    if (!def) {
      throw new EngraverError("ErrInvalidScoreInput", `Unsupported clef kind: ${String(clef)}`, {
        clef,
      });
    }
    return new ClefSpec(clef, def);
  }

  toMeiAttrs(): string {
    const base = `clef.shape="${this.shape}" clef.line="${this.line}"`;
    if (this.dis !== null && this.disPlace !== null) {
      return `${base} clef.dis="${this.dis}" clef.dis.place="${this.disPlace}"`;
    }
    return base;
  }
}
