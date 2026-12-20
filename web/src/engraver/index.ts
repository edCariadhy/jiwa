export { VerovioEngraver, createVerovioEngraver, type VerovioEngraverDeps } from "./verovioEngraver";
export {
  EngraverError,
  type EngraverErrorCode,
  type MeiDocument,
  type RawEventGeometry,
  type RawMeasureGeometry,
  type RawPageGeometry,
} from "./core/errors";
export { Rational } from "../contracts/rational";
export { MetricContext } from "./core/metricContext";
export { DurationSpec, type MeiDur, type TupletRatio } from "./core/duration";
export { KeySignatureSpec } from "./core/keySignature";
export { BarAccidentalState, type MeiAccid, type ResolvedAccidental } from "./core/accidentals";
export { MetricBeamPolicy, type VoiceBeamItem } from "./core/beaming";
export { MeiSerializer } from "./core/meiSerializer";
export { RenderConfig, type VerovioRenderOptions } from "./core/renderConfig";
export { buildRenderedScore } from "./core/hitMapNormalizer";
export { EngravingSession, type EngraverLifecycleState } from "./core/session";
export { validateEngraverInput, validateHitMapCoverage } from "./core/validate";
export type {
  BeamBucketPolicy,
  MeiSerializerPort,
  SvgGeometryExtractorPort,
  VerovioRuntimeLoaderPort,
  VerovioToolkitPort,
} from "./core/ports";
