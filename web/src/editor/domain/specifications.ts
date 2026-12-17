import type { HistoryMeta } from "../../contracts";
import type { CursorPosition } from "./cursor";

export type EditorMode = "Booting" | "NoteEntry" | "Navigate" | "Playing" | "Paused";

export interface Specification<T> {
  isSatisfiedBy(candidate: T): boolean;
  and(other: Specification<T>): Specification<T>;
  not(): Specification<T>;
}

export abstract class BaseSpecification<T> implements Specification<T> {
  public abstract isSatisfiedBy(candidate: T): boolean;

  public and(other: Specification<T>): Specification<T> {
    return new AndSpecification(this, other);
  }

  public not(): Specification<T> {
    return new NotSpecification(this);
  }
}

class AndSpecification<T> extends BaseSpecification<T> {
  public constructor(
    private readonly left: Specification<T>,
    private readonly right: Specification<T>,
  ) {
    super();
  }

  public isSatisfiedBy(candidate: T): boolean {
    return this.left.isSatisfiedBy(candidate) && this.right.isSatisfiedBy(candidate);
  }
}

class NotSpecification<T> extends BaseSpecification<T> {
  public constructor(private readonly inner: Specification<T>) {
    super();
  }

  public isSatisfiedBy(candidate: T): boolean {
    return !this.inner.isSatisfiedBy(candidate);
  }
}

export class CanMutateScoreSpec extends BaseSpecification<EditorMode> {
  public isSatisfiedBy(mode: EditorMode): boolean {
    return mode === "NoteEntry" || mode === "Navigate";
  }
}

export class RequiresStopBeforeEditSpec extends BaseSpecification<EditorMode> {
  public isSatisfiedBy(mode: EditorMode): boolean {
    return mode === "Paused";
  }
}

export class IsGhostEndAppendSpec extends BaseSpecification<{
  readonly mode: EditorMode;
  readonly cursor: CursorPosition;
}> {
  public isSatisfiedBy(candidate: {
    readonly mode: EditorMode;
    readonly cursor: CursorPosition;
  }): boolean {
    return candidate.mode === "NoteEntry" && candidate.cursor.isGhostEnd();
  }
}

export class IsValidCustomMeterSpec extends BaseSpecification<{
  readonly beats: number;
  readonly beatType: number;
}> {
  public isSatisfiedBy(candidate: {
    readonly beats: number;
    readonly beatType: number;
  }): boolean {
    return (
      Number.isInteger(candidate.beats) &&
      candidate.beats >= 1 &&
      Number.isInteger(candidate.beatType) &&
      candidate.beatType >= 1
    );
  }
}

export class RequiresDirtyDiscardConfirmSpec extends BaseSpecification<HistoryMeta> {
  public isSatisfiedBy(history: HistoryMeta): boolean {
    return history.revision !== history.cleanRevision;
  }
}
