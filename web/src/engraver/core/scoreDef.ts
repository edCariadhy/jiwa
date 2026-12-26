import type {
  MeasureMetaDTO,
  PartDTO,
  PartRole,
  PartTranspositionDTO,
  StaffDTO,
  TimeSignature,
} from "../../contracts/score";
import type { BarAccidentalState } from "./accidentals";
import { ClefSpec } from "./clef";
import { EngraverError } from "./errors";
import { KeySignatureSpec } from "./keySignature";

export interface StaffRenderEntry {
  readonly part: PartDTO;
  readonly staff: StaffDTO;
  readonly staffN: number;
  readonly transposition: TranspositionSpec;
}

const VALID_PART_ROLES: ReadonlySet<string> = new Set([
  "soprano", "alto", "tenor", "bass", "piano", "melody",
  "violin", "viola", "cello", "clarinet", "horn", "organ",
]);
const VOCAL_ROLES: ReadonlySet<PartRole> = new Set(["soprano", "alto", "tenor", "bass"]);
const ORCHESTRAL_FAMILY: Partial<Readonly<Record<PartRole, "strings" | "woodwind" | "brass">>> = {
  violin: "strings", viola: "strings", cello: "strings",
  clarinet: "woodwind", horn: "brass",
};
const CHROMATIC_FIFTHS: readonly number[] = [0, -5, 2, -3, 4, -1, -6, 1, -4, 3, -2, 5];

export function isValidPartRole(role: unknown): role is PartRole {
  return typeof role === "string" && VALID_PART_ROLES.has(role);
}

function isBracedKeyboard(part: PartDTO): boolean {
  return (part.role === "piano" || part.role === "organ") && part.staves.length >= 2;
}

function wrapFifths(fifths: number): number {
  let w = fifths;
  while (w > 7) w -= 12;
  while (w < -7) w += 12;
  return w;
}

/** Immutable value object for exact integer part transposition and MEI trans.* projection. */
export class TranspositionSpec {
  static readonly CONCERT = new TranspositionSpec(0, 0, 0);
  readonly diatonic: number;
  readonly chromatic: number;
  readonly octaveChange: number;

  private constructor(diatonic: number, chromatic: number, octaveChange: number) {
    this.diatonic = diatonic;
    this.chromatic = chromatic;
    this.octaveChange = octaveChange;
  }

  static validate(raw: unknown, partId: string, reasons: string[]): void {
    if (raw === undefined) return;
    if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
      reasons.push(`Part ${partId} transpose must be an object when provided`);
      return;
    }
    const dto = raw as Record<string, unknown>;
    const dRaw = dto.diatonic === undefined ? 0 : dto.diatonic;
    const cRaw = dto.chromatic === undefined ? 0 : dto.chromatic;
    const oRaw = dto.octaveChange === undefined ? 0 : dto.octaveChange;
    if (!Number.isInteger(dRaw) || !Number.isInteger(cRaw) || !Number.isInteger(oRaw)) {
      reasons.push(`Part ${partId} transpose fields must be integers`);
      return;
    }
    const [d, c, o] = [dRaw as number, cRaw as number, oRaw as number];
    if (d === 0 && c === 0 && o === 0) {
      reasons.push(`Part ${partId} transpose must not be a non-nil zero struct (0, 0, 0)`);
      return;
    }
    if (d < -14 || d > 14) reasons.push(`Part ${partId} transpose.diatonic out of [-14..14]: ${d}`);
    if (c < -24 || c > 24) reasons.push(`Part ${partId} transpose.chromatic out of [-24..24]: ${c}`);
    if (o < -2 || o > 2) reasons.push(`Part ${partId} transpose.octaveChange out of [-2..2]: ${o}`);
    const semi = c + 12 * o;
    if (semi < -36 || semi > 36) {
      reasons.push(`Part ${partId} transpose total semitones out of [-36..36]: ${semi}`);
    }
    if (d !== 0 && Math.abs(7 * c - 12 * d) > 7) {
      reasons.push(`Part ${partId} transpose interval (${d}, ${c}) exceeds diatonic fifths tolerance`);
    }
  }

  static fromDTO(dto: PartTranspositionDTO | undefined): TranspositionSpec {
    if (dto === undefined) return TranspositionSpec.CONCERT;
    const reasons: string[] = [];
    TranspositionSpec.validate(dto, "part", reasons);
    if (reasons.length > 0) {
      throw new EngraverError("ErrInvalidScoreInput", reasons.join("; "), { transpose: dto, reasons });
    }
    return new TranspositionSpec(dto.diatonic ?? 0, dto.chromatic ?? 0, dto.octaveChange ?? 0);
  }

  isConcert(): boolean {
    return this.diatonic === 0 && this.chromatic === 0 && this.octaveChange === 0;
  }

  transDiat(): number {
    return this.diatonic + 7 * this.octaveChange;
  }

  transSemi(): number {
    return this.chromatic + 12 * this.octaveChange;
  }

  fifthsDelta(): number {
    if (this.diatonic === 0 && this.chromatic === 0) return 0;
    if (this.diatonic !== 0) return 7 * this.chromatic - 12 * this.diatonic;
    return CHROMATIC_FIFTHS[((this.chromatic % 12) + 12) % 12]!;
  }

  writtenDeltaFifths(): number {
    return -this.fifthsDelta();
  }

  resolveWrittenKey(concert: KeySignatureSpec): KeySignatureSpec {
    const delta = this.fifthsDelta();
    if (delta === 0) return concert;
    return KeySignatureSpec.fromDTO({ fifths: wrapFifths(concert.fifths - delta), mode: concert.mode });
  }

  toMeiTransAttrs(): string {
    return this.isConcert() ? "" : ` trans.diat="${this.transDiat()}" trans.semi="${this.transSemi()}"`;
  }
}

export function hasMixedKeySignatures(parts: readonly PartDTO[]): boolean {
  return parts.some((p) => TranspositionSpec.fromDTO(p.transpose).writtenDeltaFifths() !== 0);
}

function staffDefAttrs(
  staffN: number,
  staff: StaffDTO,
  transposition: TranspositionSpec,
  rootKeySpec: KeySignatureSpec,
  mixedKeysig: boolean
): string {
  const clefAttrs = ClefSpec.fromKind(staff.clef).toMeiAttrs();
  const keyAttr = mixedKeysig ? ` keysig="${transposition.resolveWrittenKey(rootKeySpec).toMeiKeySig()}"` : "";
  return `n="${staffN}" lines="5" ${clefAttrs}${keyAttr}${transposition.toMeiTransAttrs()}`;
}

export function buildRootScoreDefLines(params: {
  readonly parts: readonly PartDTO[];
  readonly staffNByStaffId: ReadonlyMap<string, number>;
  readonly rootKeySpec: KeySignatureSpec;
  readonly rootTs: TimeSignature;
  readonly escapeXml: (value: string) => string;
}): readonly string[] {
  const { parts, staffNByStaffId, rootKeySpec, rootTs, escapeXml } = params;
  const mixedKeysig = hasMixedKeySignatures(parts);
  const meter = `meter.count="${rootTs.beats}" meter.unit="${rootTs.beatType}"`;
  const openTag = mixedKeysig
    ? `          <scoreDef ${meter}>`
    : `          <scoreDef keysig="${rootKeySpec.toMeiKeySig()}" ${meter}>`;
  const lines: string[] = [openTag, "            <staffGrp>"];
  const pushLabeled = (part: PartDTO, indent: string): void => {
    const tr = TranspositionSpec.fromDTO(part.transpose);
    for (const staff of part.staves) {
      const attrs = staffDefAttrs(staffNByStaffId.get(staff.staffId)!, staff, tr, rootKeySpec, mixedKeysig);
      lines.push(`${indent}<staffDef ${attrs}><label>${escapeXml(part.name)}</label><labelAbbr>${escapeXml(part.shortName)}</labelAbbr></staffDef>`);
    }
  };

  let idx = 0;
  while (idx < parts.length) {
    const part = parts[idx]!;
    if (VOCAL_ROLES.has(part.role)) {
      lines.push('              <staffGrp symbol="bracket" bar.thru="false">');
      while (idx < parts.length && VOCAL_ROLES.has(parts[idx]!.role)) pushLabeled(parts[idx++]!, "                ");
      lines.push("              </staffGrp>");
      continue;
    }
    if (isBracedKeyboard(part)) {
      const tr = TranspositionSpec.fromDTO(part.transpose);
      lines.push('              <staffGrp symbol="brace" bar.thru="true">');
      lines.push(`                <label>${escapeXml(part.name)}</label><labelAbbr>${escapeXml(part.shortName)}</labelAbbr>`);
      for (const staff of part.staves) {
        const attrs = staffDefAttrs(staffNByStaffId.get(staff.staffId)!, staff, tr, rootKeySpec, mixedKeysig);
        lines.push(`                <staffDef ${attrs}/>`);
      }
      lines.push("              </staffGrp>");
      idx += 1;
      continue;
    }
    const family = ORCHESTRAL_FAMILY[part.role];
    if (family !== undefined) {
      let end = idx + 1;
      while (end < parts.length && ORCHESTRAL_FAMILY[parts[end]!.role] === family && !isBracedKeyboard(parts[end]!)) end += 1;
      if (end - idx >= 2) {
        lines.push('              <staffGrp symbol="bracket" bar.thru="true">');
        for (let k = idx; k < end; k++) pushLabeled(parts[k]!, "                ");
        lines.push("              </staffGrp>");
        idx = end;
        continue;
      }
    }
    pushLabeled(part, "              ");
    idx += 1;
  }
  lines.push("            </staffGrp>", "          </scoreDef>");
  return lines;
}

export function buildMidScoreDefLines(params: {
  readonly index: number;
  readonly meta: MeasureMetaDTO;
  readonly activeTs: TimeSignature;
  readonly staffEntries: readonly StaffRenderEntry[];
  readonly accStates: BarAccidentalState[];
  readonly mixedKeysig: boolean;
  readonly baseIndent?: string;
}): { readonly xml: string | null; readonly nextTs: TimeSignature } {
  const { index, meta, activeTs, staffEntries, accStates, mixedKeysig } = params;
  if (index === 0 || (meta.timeSignature === undefined && meta.keySignature === undefined)) {
    return { xml: null, nextTs: activeTs };
  }
  let nextTs = activeTs;
  let nextConcertKey: KeySignatureSpec | null = null;
  if (meta.keySignature !== undefined) {
    nextConcertKey = KeySignatureSpec.fromDTO(meta.keySignature);
    for (let s = 0; s < accStates.length; s++) {
      accStates[s] = accStates[s]!.resetKeySignature(staffEntries[s]!.transposition.resolveWrittenKey(nextConcertKey));
    }
  }
  if (meta.timeSignature !== undefined) nextTs = meta.timeSignature;
  const indent = params.baseIndent ?? "          ";
  if (!mixedKeysig || nextConcertKey === null) {
    const attrs: string[] = [];
    if (nextConcertKey !== null) attrs.push(`keysig="${nextConcertKey.toMeiKeySig()}"`);
    if (meta.timeSignature !== undefined) attrs.push(`meter.count="${nextTs.beats}" meter.unit="${nextTs.beatType}"`);
    return { xml: `${indent}<scoreDef ${attrs.join(" ")}/>`, nextTs };
  }
  const meter = meta.timeSignature !== undefined ? ` meter.count="${nextTs.beats}" meter.unit="${nextTs.beatType}"` : "";
  const staffDefs = staffEntries.map((entry) => {
    const written = entry.transposition.resolveWrittenKey(nextConcertKey!);
    return `${indent}    <staffDef n="${entry.staffN}" keysig="${written.toMeiKeySig()}"/>`;
  });
  return {
    xml: [`${indent}<scoreDef${meter}>`, `${indent}  <staffGrp>`, ...staffDefs, `${indent}  </staffGrp>`, `${indent}</scoreDef>`].join("\n"),
    nextTs,
  };
}
