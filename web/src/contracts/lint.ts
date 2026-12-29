import type { DomainError } from "./errors";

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
  readonly rulePackId?: string;
}

export interface RulePackSummary {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly builtIn: boolean;
}

export type SetRulePackRequest =
  | { readonly packId: string }
  | { readonly customJson: string };

export type SetRulePackResult =
  | {
      readonly ok: true;
      readonly activePack: RulePackSummary;
      readonly diagnostics: readonly LintDiagnostic[];
    }
  | {
      readonly ok: false;
      readonly activePack: RulePackSummary;
      readonly diagnostics: readonly LintDiagnostic[];
      readonly error: DomainError;
    };
