import type { BarlineStyle, Command, MeasureMetaDTO, ScoreDTO } from "../../contracts";
import type { CursorPosition } from "./cursor";
import type { Selection2D } from "./selection2d";

export type RepeatVoltaAction =
  | { readonly type: "ToggleRepeat"; readonly side: "start" | "end"; readonly times?: number }
  | { readonly type: "CycleVolta" }
  | { readonly type: "SetVolta"; readonly numbers: readonly number[]; readonly openRight?: boolean }
  | { readonly type: "CycleBarline" }
  | {
      readonly type: "SetBarline";
      readonly barlineLeft?: BarlineStyle | "";
      readonly barlineRight?: BarlineStyle | "";
    }
  | { readonly type: "ClearVolta"; readonly wholeGroup?: boolean };

/**
 * Immutable Value Object encapsulating Micro-HUD badge formatting for repeats,
 * structural barlines, and volta endings on the active measure.
 */
export class RepeatVoltaBadgeSpec {
  private readonly items: readonly string[];

  private constructor(items: readonly string[]) {
    this.items = items;
  }

  public static fromMeasureMeta(meta: MeasureMetaDTO | null): RepeatVoltaBadgeSpec {
    if (!meta) return new RepeatVoltaBadgeSpec([]);
    const tokens: string[] = [];

    if (meta.barlineLeft === "repeat-start") {
      tokens.push("|:");
    } else if (meta.barlineLeft === "double") {
      tokens.push("||");
    }

    if (meta.barlineRight === "repeat-end") {
      tokens.push(meta.repeatTimes && meta.repeatTimes > 2 ? `:| ×${meta.repeatTimes}` : ":|");
    } else if (meta.barlineRight === "repeat-both") {
      tokens.push(meta.repeatTimes && meta.repeatTimes > 2 ? `:|: ×${meta.repeatTimes}` : ":|:");
    } else if (meta.barlineRight === "double") {
      if (meta.barlineLeft !== "double") tokens.push("||");
    } else if (meta.barlineRight === "final") {
      tokens.push("|]");
    }

    if (meta.volta) {
      const label = meta.volta.text?.trim() || meta.volta.numbers.map((n) => `${n}.`).join(", ");
      if (label.length > 0) tokens.push(label);
    }

    return new RepeatVoltaBadgeSpec(tokens);
  }

  public isEmpty(): boolean {
    return this.items.length === 0;
  }

  public tokens(): readonly string[] {
    return this.items;
  }

  public format(): string {
    return this.items.join(" ");
  }
}

/**
 * Pure Strategy resolving active measure targets, contiguous volta ranges,
 * side-preserving barline cycles, and idempotent ClearVolta guards.
 */
export class RepeatVoltaPolicy {
  public static resolveActiveMeasureId(
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
  ): string | null {
    if (selection !== null) {
      return score.measureMap[selection.startMeasureIdx]?.measureId ?? null;
    }
    if (cursor.measureId !== null && score.measureMap.some((m) => m.measureId === cursor.measureId)) {
      return cursor.measureId;
    }
    if (cursor.isGhostEnd() && score.measureMap.length > 0) {
      return score.measureMap[score.measureMap.length - 1]!.measureId;
    }
    return score.measureMap[0]?.measureId ?? null;
  }

  public static resolveActiveMeasureMeta(
    score: ScoreDTO | null,
    cursor: CursorPosition,
    selection: Selection2D | null,
  ): MeasureMetaDTO | null {
    if (!score) return null;
    const measureId = RepeatVoltaPolicy.resolveActiveMeasureId(score, cursor, selection);
    if (!measureId) return null;
    return score.measureMap.find((m) => m.measureId === measureId) ?? null;
  }

  public static resolveContiguousMeasureIds(
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
  ): readonly string[] {
    if (selection !== null && score.measureMap.length > 0) {
      const maxIdx = score.measureMap.length - 1;
      const lo = Math.max(0, Math.min(maxIdx, Math.min(selection.startMeasureIdx, selection.endMeasureIdx)));
      const hi = Math.max(0, Math.min(maxIdx, Math.max(selection.startMeasureIdx, selection.endMeasureIdx)));
      return score.measureMap.slice(lo, hi + 1).map((m) => m.measureId);
    }
    const activeId = RepeatVoltaPolicy.resolveActiveMeasureId(score, cursor, selection);
    return activeId ? [activeId] : [];
  }

  public static resolveGroupMeasureIds(score: ScoreDTO, groupId: string): readonly string[] {
    return score.measureMap.filter((m) => m.volta?.groupId === groupId).map((m) => m.measureId);
  }

  public static buildCommand(
    action: RepeatVoltaAction,
    score: ScoreDTO,
    cursor: CursorPosition,
    selection: Selection2D | null,
  ): Command | null {
    switch (action.type) {
      case "ToggleRepeat": {
        const measureId = RepeatVoltaPolicy.resolveActiveMeasureId(score, cursor, selection);
        if (!measureId) return null;
        return {
          type: "ToggleRepeat",
          measureId,
          side: action.side,
          ...(action.times !== undefined ? { times: action.times } : {}),
        };
      }
      case "CycleVolta": {
        const measureIds = RepeatVoltaPolicy.resolveContiguousMeasureIds(score, cursor, selection);
        if (measureIds.length === 0) return null;
        const firstMeta = score.measureMap.find((m) => m.measureId === measureIds[0]);
        if (!firstMeta?.volta) {
          return { type: "SetVolta", measureIds, numbers: [1], openRight: false };
        }
        if (firstMeta.volta.numbers.length === 1 && firstMeta.volta.numbers[0] === 1) {
          const targetIds =
            measureIds.length > 1
              ? measureIds
              : RepeatVoltaPolicy.resolveGroupMeasureIds(score, firstMeta.volta.groupId);
          return {
            type: "SetVolta",
            measureIds: targetIds.length > 0 ? targetIds : measureIds,
            numbers: [2],
            openRight: true,
          };
        }
        return { type: "ClearVolta", measureId: measureIds[0]!, wholeGroup: true };
      }
      case "SetVolta": {
        const measureIds = RepeatVoltaPolicy.resolveContiguousMeasureIds(score, cursor, selection);
        if (measureIds.length === 0 || action.numbers.length === 0) return null;
        return {
          type: "SetVolta",
          measureIds,
          numbers: action.numbers,
          ...(action.openRight !== undefined ? { openRight: action.openRight } : {}),
        };
      }
      case "CycleBarline": {
        const meta = RepeatVoltaPolicy.resolveActiveMeasureMeta(score, cursor, selection);
        if (!meta) return null;
        let nextRight: BarlineStyle | "";
        if (meta.barlineRight === "double") {
          nextRight = "final";
        } else if (meta.barlineRight === "final") {
          nextRight = "";
        } else {
          nextRight = "double";
        }
        return { type: "SetBarline", measureId: meta.measureId, barlineRight: nextRight };
      }
      case "SetBarline": {
        const measureId = RepeatVoltaPolicy.resolveActiveMeasureId(score, cursor, selection);
        if (!measureId) return null;
        return {
          type: "SetBarline",
          measureId,
          ...(action.barlineLeft !== undefined ? { barlineLeft: action.barlineLeft } : {}),
          ...(action.barlineRight !== undefined ? { barlineRight: action.barlineRight } : {}),
        };
      }
      case "ClearVolta": {
        const meta = RepeatVoltaPolicy.resolveActiveMeasureMeta(score, cursor, selection);
        if (!meta || !meta.volta) return null;
        return { type: "ClearVolta", measureId: meta.measureId, wholeGroup: action.wholeGroup ?? true };
      }
    }
  }

  public static rejectionMessage(action: RepeatVoltaAction): string {
    if (action.type === "ClearVolta") {
      return "No volta ending on the active measure.";
    }
    return "Select a measure to edit barlines, repeats, or voltas.";
  }
}
