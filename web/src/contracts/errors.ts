import type { Fraction } from "./score";

export type DomainErrorCode =
  | "ErrBarOverflow"
  | "ErrMinMeasures"
  | "ErrInvalidDuration"
  | "ErrInvalidTimeSignature"
  | "ErrInvalidPickup"
  | "ErrInvalidKeySignature"
  | "ErrInvalidTempo"
  | "ErrOutOfRange"
  | "ErrInvalidTarget"
  | "ErrSchemaVersion"
  | "ErrInvalidScore"
  | "ErrInvalidSpan"
  | "ErrInvalidClef"
  | "ErrDslSyntax"
  | "ErrPayloadTooLarge"
  | "ErrUnsupportedMusicXML";

export interface BarOverflowDetails {
  readonly measureId: string;
  readonly voiceId: string;
  readonly offset: Fraction;
  readonly attemptedDuration: Fraction;
  readonly remainingCapacity: Fraction;
}

export interface DomainError {
  readonly code: DomainErrorCode;
  readonly message: string;
  readonly overflow?: BarOverflowDetails;
}
