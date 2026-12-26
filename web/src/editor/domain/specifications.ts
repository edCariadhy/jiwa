import type { EventDTO, HistoryMeta, ScoreDTO } from "../../contracts";
import type { CursorPosition } from "./cursor";
import { ImportFileDescriptor, type ImportFileMetadata } from "./importFilePolicy";
import type { Selection2D } from "./selection2d";

export interface Specification<T> {
  isSatisfiedBy(candidate: T): boolean;
  and(other: Specification<T>): Specification<T>;
  or(other: Specification<T>): Specification<T>;
  not(): Specification<T>;
}

export abstract class BaseSpec<T> implements Specification<T> {
  public abstract isSatisfiedBy(candidate: T): boolean;

  public and(other: Specification<T>): Specification<T> {
    return new AndSpec(this, other);
  }

  public or(other: Specification<T>): Specification<T> {
    return new OrSpec(this, other);
  }

  public not(): Specification<T> {
    return new NotSpec(this);
  }
}

class AndSpec<T> extends BaseSpec<T> {
  public constructor(private readonly a: Specification<T>, private readonly b: Specification<T>) {
    super();
  }
  public isSatisfiedBy(candidate: T): boolean {
    return this.a.isSatisfiedBy(candidate) && this.b.isSatisfiedBy(candidate);
  }
}

class OrSpec<T> extends BaseSpec<T> {
  public constructor(private readonly a: Specification<T>, private readonly b: Specification<T>) {
    super();
  }
  public isSatisfiedBy(candidate: T): boolean {
    return this.a.isSatisfiedBy(candidate) || this.b.isSatisfiedBy(candidate);
  }
}

class NotSpec<T> extends BaseSpec<T> {
  public constructor(private readonly a: Specification<T>) {
    super();
  }
  public isSatisfiedBy(candidate: T): boolean {
    return !this.a.isSatisfiedBy(candidate);
  }
}

export interface PostureContext {
  readonly posture: "arrange" | "rehearse";
  readonly readOnlyHashLock: boolean;
}

export class CanMutateInPostureSpec extends BaseSpec<PostureContext> {
  public isSatisfiedBy(ctx: PostureContext): boolean {
    return ctx.posture === "arrange" && !ctx.readOnlyHashLock;
  }
}

export class CanHotEditWhilePlayingSpec extends BaseSpec<{
  readonly posture: "arrange" | "rehearse";
  readonly transport: "Stopped" | "Playing" | "Paused";
}> {
  public isSatisfiedBy(ctx: {
    readonly posture: "arrange" | "rehearse";
    readonly transport: "Stopped" | "Playing" | "Paused";
  }): boolean {
    return ctx.posture === "arrange" && ctx.transport === "Playing";
  }
}

export class RequiresStopBeforeEditSpec extends BaseSpec<"Stopped" | "Playing" | "Paused"> {
  public isSatisfiedBy(transport: "Stopped" | "Playing" | "Paused"): boolean {
    return transport === "Paused";
  }
}

export class IsGhostEndAppendSpec extends BaseSpec<{
  readonly posture: "arrange" | "rehearse";
  readonly arrangeMode: string;
  readonly cursor: CursorPosition;
}> {
  public isSatisfiedBy(ctx: {
    readonly posture: "arrange" | "rehearse";
    readonly arrangeMode: string;
    readonly cursor: CursorPosition;
  }): boolean {
    return ctx.posture === "arrange" && ctx.arrangeMode === "NoteEntry" && ctx.cursor.isGhostEnd();
  }
}

export class CanApplyVoicingTransformSpec extends BaseSpec<{
  readonly posture: "arrange" | "rehearse";
  readonly selection: Selection2D | null;
  readonly score: ScoreDTO;
}> {
  public isSatisfiedBy(ctx: {
    readonly posture: "arrange" | "rehearse";
    readonly selection: Selection2D | null;
    readonly score: ScoreDTO;
  }): boolean {
    if (ctx.posture !== "arrange" || !ctx.selection) return false;
    const info = ctx.selection.resolveVocalSliceInfo(ctx.score);
    return info !== null && info.pitchedVocalCount >= 3;
  }
}

export class IsArrangeOnlyOverlayVisibleSpec extends BaseSpec<"arrange" | "rehearse"> {
  public isSatisfiedBy(posture: "arrange" | "rehearse"): boolean {
    return posture === "arrange";
  }
}

export class IsValidCustomMeterSpec extends BaseSpec<{
  readonly beats: number;
  readonly beatType: number;
}> {
  public isSatisfiedBy(m: { readonly beats: number; readonly beatType: number }): boolean {
    return (
      Number.isInteger(m.beats) &&
      m.beats >= 1 &&
      Number.isInteger(m.beatType) &&
      m.beatType >= 1
    );
  }
}

export class RequiresDirtyDiscardConfirmSpec extends BaseSpec<HistoryMeta> {
  public isSatisfiedBy(history: HistoryMeta): boolean {
    return history.revision !== history.cleanRevision;
  }
}

export class IsValidImportFileSpec extends BaseSpec<ImportFileMetadata> {
  public isSatisfiedBy(meta: ImportFileMetadata): boolean {
    if (!Number.isFinite(meta.size) || meta.size <= 0) return false;
    return meta.size <= ImportFileDescriptor.fromMetadata(meta).maxBytes();
  }
}

export class CanAddVoiceSpec extends BaseSpec<{
  readonly score: ScoreDTO;
  readonly cursor: CursorPosition;
}> {
  public isSatisfiedBy(ctx: { readonly score: ScoreDTO; readonly cursor: CursorPosition }): boolean {
    if (ctx.cursor.kind !== "slot" || !ctx.cursor.staffId || !ctx.cursor.measureId) return false;
    for (const part of ctx.score.parts) {
      for (const staff of part.staves) {
        if (staff.staffId !== ctx.cursor.staffId) continue;
        const m = staff.measures.find((mm) => mm.measureId === ctx.cursor.measureId);
        return m !== undefined && m.voices.length < 4;
      }
    }
    return false;
  }
}

export class CanRemoveVoiceSpec extends BaseSpec<{
  readonly score: ScoreDTO;
  readonly cursor: CursorPosition;
}> {
  public isSatisfiedBy(ctx: { readonly score: ScoreDTO; readonly cursor: CursorPosition }): boolean {
    if (ctx.cursor.kind !== "slot" || ctx.cursor.voiceSlot === 0 || !ctx.cursor.staffId || !ctx.cursor.measureId) {
      return false;
    }
    for (const part of ctx.score.parts) {
      for (const staff of part.staves) {
        if (staff.staffId !== ctx.cursor.staffId) continue;
        const m = staff.measures.find((mm) => mm.measureId === ctx.cursor.measureId);
        return m !== undefined && ctx.cursor.voiceSlot < m.voices.length;
      }
    }
    return false;
  }
}

export class CanPopChordToneSpec extends BaseSpec<EventDTO | null> {
  public isSatisfiedBy(event: EventDTO | null): boolean {
    return event !== null && event.kind === "chord" && event.pitches.length >= 2;
  }
}

export class CanApplyPitchedExpressionSpec extends BaseSpec<EventDTO> {
  public isSatisfiedBy(event: EventDTO): boolean {
    return event.kind === "note" || event.kind === "chord";
  }
}
