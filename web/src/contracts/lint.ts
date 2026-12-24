export type LintCode =
  | "TESSITURA_HIGH"
  | "TESSITURA_LOW"
  | "TESSITURA_STRAIN"
  | "PARALLEL_FIFTH"
  | "PARALLEL_OCTAVE"
  | "VOICE_CROSSING";

export type LintSeverity = "info" | "warning";

export interface LintDiagnostic {
  readonly id: string;
  readonly code: LintCode;
  readonly severity: LintSeverity;
  readonly message: string;
  readonly eventIds: readonly string[];
  readonly partIds: readonly string[];
  readonly measureId: string;
}
