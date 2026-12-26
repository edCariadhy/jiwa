export { VerovioEngraver, createVerovioEngraver, type VerovioEngraverDeps } from "./verovioEngraver";
export {
  EngraverError,
  type EngraverErrorCode,
  type MeiDocument,
  type RawEventGeometry,
  type RawMeasureGeometry,
  type RawPageGeometry,
  type RawStaffGeometry,
  type RawSystemGeometry,
} from "./core/errors";
export { Rational } from "../contracts/rational";
export { ClefSpec, type MeiClefShape } from "./core/clef";
export { MetricContext } from "./core/metricContext";
export { DurationSpec, type MeiDur, type TupletRatio } from "./core/duration";
export {
  EventExpressionSpec,
  type FermataControlDescriptor,
  type MeiArticToken,
  type MeiFermataShape,
  type OrnamentControlDescriptor,
} from "./core/expression";
export { KeySignatureSpec } from "./core/keySignature";
export {
  SpanIndex,
  chordNoteXmlId,
  computeMidiPitch,
  type EventLocation,
} from "./core/spanIndex";
export {
  BarAccidentalState,
  type MeasureVoiceAccidentalResult,
  type MeiAccid,
  type ResolvedAccidental,
} from "./core/accidentals";
export {
  MetricBeamPolicy,
  type PitchedEventDTO,
  type VoiceBeamItem,
} from "./core/beaming";
export {
  GraceTupletSpec,
  TupletGroupSpec,
  groupLayerItems,
  type VoiceLayerItem,
} from "./core/tupletGrace";
export {
  RepeatVoltaSpec,
  VoltaEndingSpec,
  groupSectionRuns,
  type LeftBarlineStyle,
  type RightBarlineStyle,
  type SectionRun,
} from "./core/repeats";
export {
  TranspositionSpec,
  isValidPartRole,
  type StaffRenderEntry,
} from "./core/scoreDef";
export { MeiSerializer } from "./core/meiSerializer";
export { RenderConfig, type VerovioRenderOptions } from "./core/renderConfig";
export { buildRenderedScore } from "./core/hitMapNormalizer";
export { EngravingSession, type EngraverLifecycleState } from "./core/session";
export {
  EngraverInputSpec,
  HitMapCoverageSpec,
  type HitMapCoverageCandidate,
  validateEngraverInput,
  validateHitMapCoverage,
} from "./core/validate";
export type {
  BeamBucketPolicy,
  MeiSerializerPort,
  Specification,
  SvgGeometryExtractorPort,
  VerovioRuntimeLoaderPort,
  VerovioToolkitPort,
} from "./core/ports";
