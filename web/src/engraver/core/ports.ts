import type { Rational } from "../../contracts/rational";
import type { EventDTO, ScoreDTO, TimeSignature } from "../../contracts/score";
import type { VoiceBeamItem } from "./beaming";
import type { MeiDocument, RawPageGeometry } from "./errors";
import type { MetricContext } from "./metricContext";
import type { VerovioRenderOptions } from "./renderConfig";

/** Pure ScoreDTO -> MEI 5.0 XML serializer port (1 method). */
export interface MeiSerializerPort {
  serialize(score: ScoreDTO): MeiDocument;
}

/** Minimal Verovio toolkit execution port (4 methods, DIP). */
export interface VerovioToolkitPort {
  setOptions(options: VerovioRenderOptions): void;
  loadData(meiXml: string): boolean;
  getPageCount(): number;
  renderToSVG(pageNumber: number): string;
}

/** Segregated WASM lifecycle loader port (2 methods, ISP). */
export interface VerovioRuntimeLoaderPort {
  loadToolkit(): Promise<VerovioToolkitPort>;
  destroyToolkit(toolkit: VerovioToolkitPort): void;
}

/** Browser SVG DOM CTM geometry reader port (2 methods, DIP). */
export interface SvgGeometryExtractorPort {
  extractPageGeometry(
    pageIndex: number,
    svgMarkup: string,
    startingSystemIndex: number
  ): RawPageGeometry;
  dispose(): void;
}

/** Metric beaming strategy interface (2 methods). */
export interface BeamBucketPolicy {
  bucketSize(ts: TimeSignature): Rational;
  partitionVoiceEvents(
    events: readonly EventDTO[],
    metricCtx: MetricContext
  ): readonly VoiceBeamItem[];
}

/** Composable domain Specification predicate (2 methods, ISP). */
export interface Specification<T> {
  isSatisfiedBy(candidate: T): boolean;
  failureReasons(candidate: T): readonly string[];
}
