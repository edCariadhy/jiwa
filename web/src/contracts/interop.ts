import type { DomainError } from "./errors";
import type { Fraction, PartRole, ScoreDTO } from "./score";

export interface DslStripRequest {
  readonly input: string;
  readonly mode: "auto" | "note" | "lyric";
  readonly staffId: string;
  readonly measureId: string;
  readonly voiceId: string;
  readonly offset: Fraction;
}

export interface DslSyntaxError {
  readonly column: number;
  readonly token: string;
  readonly message: string;
}

export type MusicXMLWarningCode =
  | "WarnUnsupportedElement"
  | "WarnDynamicCoerced"
  | "WarnChordTruncated"
  | "WarnExtraVoiceDropped"
  | "WarnUnclosedSpan"
  | "WarnLyricOnTiedNote"
  | "WarnBarPaddedOrTrimmed"
  | "WarnTranspositionApplied";

export interface MusicXMLWarning {
  readonly code: MusicXMLWarningCode;
  readonly measureNumber?: number;
  readonly partName?: string;
  readonly element?: string;
  readonly message: string;
}

export interface MusicXMLImportResult {
  readonly ok: true;
  readonly score: ScoreDTO;
  readonly warnings: readonly MusicXMLWarning[];
}

export type DivisiFocusToken = "s1" | "s2" | "a1" | "a2" | "t1" | "t2" | "b1" | "b2";

export type RehearsalFocus =
  | "s"
  | "a"
  | "t"
  | "b"
  | "pno"
  | "all"
  | DivisiFocusToken
  | PartRole
  | `part:${string}`;

export interface RehearsalLinkParams {
  readonly mode: "rehearse";
  readonly focus: RehearsalFocus;
  readonly loop?: { readonly startBar: number; readonly endBar: number };
  readonly rate?: number;
}

export type RehearsalLinkEncodeResult =
  | { readonly ok: true; readonly hash: string; readonly charLength: number }
  | { readonly ok: false; readonly error: DomainError; readonly charLength: number };

export type RehearsalLinkDecodeResult =
  | { readonly ok: true; readonly score: ScoreDTO; readonly params: RehearsalLinkParams }
  | { readonly ok: false; readonly error: DomainError };
