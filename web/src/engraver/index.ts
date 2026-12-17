export { VerovioEngraver, createVerovioEngraver, type VerovioEngraverDeps } from "./verovioEngraver";
export {
  EngraverError,
  type EngraverErrorCode,
  type MeiDocument,
  type RawEventGeometry,
  type RawMeasureGeometry,
  type RawPageGeometry,
} from "./core/errors";
export { Rational } from "./core/rational";
export { MetricContext } from "./core/metricContext";
export { DurationSpec, type MeiDur, type TupletRatio } from "./core/duration";
export { KeySignatureSpec } from "./core/keySignature";
export { BarAccidentalState, type MeiAccid, type ResolvedAccidental } from "./core/accidentals";
export { MetricBeamPolicy, type VoiceBeamItem } from "./core/beaming";
export { MeiSerializer } from "./core/meiSerializer";
export { RenderConfig, type VerovioRenderOptions } from "./core/renderConfig";
export { buildRenderedScore } from "./core/hitMapNormalizer";
export { EngravingSession, type EngraverLifecycleState } from "./core/session";
export { EngraverInputSpec, HitMapCoverageSpec, type HitMapCoverageCandidate } from "./core/specs";
export type {
  BeamBucketPolicy,
  MeiSerializerPort,
  Specification,
  SvgGeometryExtractorPort,
  VerovioRuntimeLoaderPort,
  VerovioToolkitPort,
} from "./core/ports";
