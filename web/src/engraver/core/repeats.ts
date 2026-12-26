import type { MeasureMetaDTO, VoltaMetaDTO } from "../../contracts/score";

export type LeftBarlineStyle = "repeat-start" | "double";
export type RightBarlineStyle = "double" | "final" | "repeat-end" | "repeat-both";

const LEFT_BARLINE_STYLES: ReadonlySet<string> = new Set(["repeat-start", "double"]);
const RIGHT_BARLINE_STYLES: ReadonlySet<string> = new Set(["double", "final", "repeat-end", "repeat-both"]);
const RIGHT_REPEAT_STYLES: ReadonlySet<string> = new Set(["repeat-end", "repeat-both"]);

const MIN_REPEAT_TIMES = 2;
const MAX_REPEAT_TIMES = 16;
const MIN_VOLTA_NUMBER = 1;
const MAX_VOLTA_NUMBER = 16;

function numbersEqual(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((n, i) => n === b[i]);
}

function validateVoltaMeta(measureId: string, index: number, rawVolta: unknown, reasons: string[]): boolean {
  if (typeof rawVolta !== "object" || rawVolta === null || Array.isArray(rawVolta)) {
    reasons.push(`Invalid volta metadata on measure[${index}] (${measureId}): must be an object`);
    return false;
  }
  const volta = rawVolta as { groupId?: unknown; numbers?: unknown; text?: unknown; openRight?: unknown };
  const validGroup = typeof volta.groupId === "string" && volta.groupId.trim().length > 0;
  if (!validGroup) reasons.push(`Invalid volta groupId on measure[${index}] (${measureId}): must be non-empty`);

  if (!Array.isArray(volta.numbers) || volta.numbers.length === 0) {
    reasons.push(`Invalid volta numbers on measure[${index}] (${measureId}): must be a non-empty array`);
  } else {
    let prev = 0;
    for (const num of volta.numbers) {
      if (typeof num !== "number" || !Number.isInteger(num) || num < MIN_VOLTA_NUMBER || num > MAX_VOLTA_NUMBER) {
        reasons.push(`Invalid volta numbers entry on measure[${index}] (${measureId}): ${String(num)}`);
        break;
      }
      if (num <= prev) {
        reasons.push(`Invalid volta numbers order on measure[${index}] (${measureId}): must be strictly ascending`);
        break;
      }
      prev = num;
    }
  }
  if (volta.text !== undefined && typeof volta.text !== "string") {
    reasons.push(`Invalid volta text on measure[${index}] (${measureId}): must be a string`);
  }
  if (volta.openRight !== undefined && typeof volta.openRight !== "boolean") {
    reasons.push(`Invalid volta openRight on measure[${index}] (${measureId}): must be a boolean`);
  }
  return validGroup;
}

function validateVoltaConsistency(
  measureId: string,
  index: number,
  groupId: string,
  expected: VoltaMetaDTO,
  actual: VoltaMetaDTO,
  reasons: string[]
): void {
  if (Array.isArray(expected.numbers) && Array.isArray(actual.numbers) && !numbersEqual(expected.numbers, actual.numbers)) {
    reasons.push(`Mismatched volta numbers in groupId ${groupId} on measure[${index}] (${measureId})`);
  }
  if ((expected.text ?? "") !== (actual.text ?? "")) {
    reasons.push(`Mismatched volta text in groupId ${groupId} on measure[${index}] (${measureId})`);
  }
  if (Boolean(expected.openRight) !== Boolean(actual.openRight)) {
    reasons.push(`Mismatched volta openRight in groupId ${groupId} on measure[${index}] (${measureId})`);
  }
}

/** Immutable value object owning Go-core parity validation and accessors for barlines, repeats, and voltas. */
export class RepeatVoltaSpec {
  private constructor(
    private readonly left: LeftBarlineStyle | null,
    private readonly right: RightBarlineStyle | null,
    private readonly repeatTimes: number | undefined,
    private readonly groupId: string | null
  ) {}

  static validateMeasure(meta: MeasureMetaDTO, index: number, reasons: string[]): void {
    const raw = meta as { barlineLeft?: unknown; barlineRight?: unknown; repeatTimes?: unknown; volta?: unknown };
    const mLabel = `measure[${index}] (${meta.measureId})`;

    if (raw.barlineLeft !== undefined && raw.barlineLeft !== "") {
      if (typeof raw.barlineLeft !== "string" || !LEFT_BARLINE_STYLES.has(raw.barlineLeft)) {
        reasons.push(`Invalid barlineLeft on ${mLabel}: ${String(raw.barlineLeft)}`);
      }
    }
    if (raw.barlineRight !== undefined && raw.barlineRight !== "") {
      if (typeof raw.barlineRight !== "string" || !RIGHT_BARLINE_STYLES.has(raw.barlineRight)) {
        reasons.push(`Invalid barlineRight on ${mLabel}: ${String(raw.barlineRight)}`);
      }
    }
    if (raw.repeatTimes !== undefined && raw.repeatTimes !== 0) {
      const validTimes =
        typeof raw.repeatTimes === "number" &&
        Number.isInteger(raw.repeatTimes) &&
        raw.repeatTimes >= MIN_REPEAT_TIMES &&
        raw.repeatTimes <= MAX_REPEAT_TIMES;
      if (!validTimes) {
        reasons.push(`Invalid repeatTimes on ${mLabel}: ${String(raw.repeatTimes)} must be in ${MIN_REPEAT_TIMES}..${MAX_REPEAT_TIMES}`);
      }
      if (typeof raw.barlineRight !== "string" || !RIGHT_REPEAT_STYLES.has(raw.barlineRight)) {
        reasons.push(`Invalid repeatTimes coupling on ${mLabel}: requires repeat-end or repeat-both`);
      }
    }
    if (raw.volta !== undefined) validateVoltaMeta(meta.measureId, index, raw.volta, reasons);
  }

  static validateMeasureMap(measureMap: readonly MeasureMetaDTO[], reasons: string[]): void {
    const closedGroups = new Set<string>();
    let activeGroupId: string | null = null;
    let activeVolta: VoltaMetaDTO | null = null;

    for (let i = 0; i < measureMap.length; i++) {
      const meta = measureMap[i];
      if (!meta) continue;
      RepeatVoltaSpec.validateMeasure(meta, i, reasons);

      const rawVolta = (meta as { volta?: unknown }).volta;
      const hasValidGroup =
        typeof rawVolta === "object" &&
        rawVolta !== null &&
        !Array.isArray(rawVolta) &&
        typeof (rawVolta as { groupId?: unknown }).groupId === "string" &&
        (rawVolta as { groupId: string }).groupId.trim().length > 0;

      if (!hasValidGroup) {
        if (activeGroupId !== null) {
          closedGroups.add(activeGroupId);
          activeGroupId = null;
          activeVolta = null;
        }
        continue;
      }

      const volta = rawVolta as VoltaMetaDTO;
      if (volta.groupId === activeGroupId && activeVolta !== null) {
        validateVoltaConsistency(meta.measureId, i, volta.groupId, activeVolta, volta, reasons);
        continue;
      }
      if (activeGroupId !== null) closedGroups.add(activeGroupId);
      if (closedGroups.has(volta.groupId)) {
        reasons.push(`Non-contiguous volta groupId ${volta.groupId} on measure[${i}] (${meta.measureId})`);
      }
      activeGroupId = volta.groupId;
      activeVolta = volta;
    }
  }

  static fromMeasureMeta(meta: MeasureMetaDTO): RepeatVoltaSpec {
    const left = meta.barlineLeft && LEFT_BARLINE_STYLES.has(meta.barlineLeft) ? (meta.barlineLeft as LeftBarlineStyle) : null;
    const right = meta.barlineRight && RIGHT_BARLINE_STYLES.has(meta.barlineRight) ? (meta.barlineRight as RightBarlineStyle) : null;
    return new RepeatVoltaSpec(left, right, meta.repeatTimes, meta.volta?.groupId ?? null);
  }

  leftBarlineStyle(): LeftBarlineStyle | null { return this.left; }
  rightBarlineStyle(): RightBarlineStyle | null { return this.right; }
  hasRepeat(): boolean { return this.left === "repeat-start" || this.right === "repeat-end" || this.right === "repeat-both"; }
  repeatCount(): number | null {
    if (this.right !== "repeat-end" && this.right !== "repeat-both") return null;
    return this.repeatTimes !== undefined && this.repeatTimes >= MIN_REPEAT_TIMES ? this.repeatTimes : MIN_REPEAT_TIMES;
  }
  voltaGroupId(): string | null { return this.groupId; }
}

/** Immutable value object encoding MEI 5.0 <ending> labels and bracket hook semantics. */
export class VoltaEndingSpec {
  readonly numbers: readonly number[];

  private constructor(
    readonly groupId: string,
    numbers: readonly number[],
    readonly text: string | null,
    readonly openRight: boolean
  ) {
    this.numbers = Object.freeze([...numbers]);
  }

  static fromVoltaMeta(volta: VoltaMetaDTO): VoltaEndingSpec {
    const trimmed = volta.text !== undefined ? volta.text.trim() : "";
    return new VoltaEndingSpec(volta.groupId, volta.numbers, trimmed.length > 0 ? trimmed : null, Boolean(volta.openRight));
  }

  displayLabel(): string {
    return this.text !== null ? this.text : this.numbers.map((n) => `${n}.`).join(", ");
  }

  leftHookSym(): "angledown" { return "angledown"; }
  rightHookSym(): "angledown" | "none" { return this.openRight ? "none" : "angledown"; }

  toMeiAttrs(escapeAttr: (value: string) => string): string {
    return `n="${escapeAttr(this.displayLabel())}" lendsym="${this.leftHookSym()}" rendsym="${this.rightHookSym()}"`;
  }
}

export type SectionRun =
  | { readonly kind: "measure"; readonly index: number }
  | { readonly kind: "ending"; readonly spec: VoltaEndingSpec; readonly indices: readonly number[] };

/** Groups maximal contiguous MeasureMap runs sharing a volta.groupId into single <ending> containers. */
export function groupSectionRuns(measureMap: readonly MeasureMetaDTO[]): readonly SectionRun[] {
  const runs: SectionRun[] = [];
  let i = 0;
  while (i < measureMap.length) {
    const volta = measureMap[i]?.volta;
    if (!volta) {
      runs.push({ kind: "measure", index: i });
      i += 1;
      continue;
    }
    const indices: number[] = [i];
    let j = i + 1;
    while (j < measureMap.length && measureMap[j]?.volta?.groupId === volta.groupId) {
      indices.push(j);
      j += 1;
    }
    runs.push({ kind: "ending", spec: VoltaEndingSpec.fromVoltaMeta(volta), indices });
    i = j;
  }
  return runs;
}
