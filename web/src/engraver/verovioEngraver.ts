import type { EngraverOptions, EngraverPort, RenderedScore } from "../contracts/engraver";
import type { ScoreDTO } from "../contracts/score";
import { SvgDomGeometryExtractor } from "./adapters/svgDomGeometryExtractor";
import { VerovioWasmLoader } from "./adapters/verovioLoader";
import { EngraverError, type RawPageGeometry } from "./core/errors";
import { buildRenderedScore } from "./core/hitMapNormalizer";
import { MeiSerializer } from "./core/meiSerializer";
import type {
  MeiSerializerPort,
  SvgGeometryExtractorPort,
  VerovioRuntimeLoaderPort,
} from "./core/ports";
import { RenderConfig } from "./core/renderConfig";
import { EngravingSession } from "./core/session";

export interface VerovioEngraverDeps {
  readonly loader?: VerovioRuntimeLoaderPort;
  readonly serializer?: MeiSerializerPort;
  readonly geometryExtractor?: SvgGeometryExtractorPort;
  readonly assetBaseUrl?: string;
  readonly now?: () => number;
}

function defaultNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Public EngraverPort implementation delegating staff notation layout to local Verovio WASM. */
export class VerovioEngraver implements EngraverPort {
  private readonly session = new EngravingSession();
  private readonly loader: VerovioRuntimeLoaderPort;
  private readonly serializer: MeiSerializerPort;
  private readonly geometryExtractor: SvgGeometryExtractorPort;
  private readonly now: () => number;

  constructor(deps?: VerovioEngraverDeps) {
    this.loader = deps?.loader ?? new VerovioWasmLoader({ assetBaseUrl: deps?.assetBaseUrl });
    this.serializer = deps?.serializer ?? new MeiSerializer();
    this.geometryExtractor = deps?.geometryExtractor ?? new SvgDomGeometryExtractor();
    this.now = deps?.now ?? defaultNow;
  }

  init(): Promise<void> {
    return this.session.beginInit(
      () => this.loader.loadToolkit(),
      (toolkit) => this.loader.destroyToolkit(toolkit)
    );
  }

  render(score: ScoreDTO, options: EngraverOptions): RenderedScore {
    const startMs = this.now();
    const toolkit = this.session.beginRender();

    try {
      const config = RenderConfig.fromOptions(options);
      const mei = this.serializer.serialize(score);

      if (this.session.shouldUpdateOptions(config)) {
        toolkit.setOptions(config.toVerovioOptions());
      }

      if (!toolkit.loadData(mei.xml)) {
        throw new EngraverError("ErrVerovioRender", "Verovio rejected serialized MEI document");
      }

      const pageCount = toolkit.getPageCount();
      if (!Number.isInteger(pageCount) || pageCount < 1) {
        throw new EngraverError("ErrVerovioRender", `Invalid Verovio page count: ${pageCount}`);
      }

      const rawPages: RawPageGeometry[] = [];
      let startingSystemIndex = 0;
      for (let pageNo = 1; pageNo <= pageCount; pageNo++) {
        const svgMarkup = toolkit.renderToSVG(pageNo);
        const rawPage = this.geometryExtractor.extractPageGeometry(
          pageNo - 1,
          svgMarkup,
          startingSystemIndex
        );
        rawPages.push(rawPage);
        startingSystemIndex += rawPage.systemCount;
      }

      const durationMs = Math.max(0, this.now() - startMs);
      const rendered = buildRenderedScore(score, rawPages, durationMs);
      this.session.completeRender(config);
      return rendered;
    } catch (err) {
      this.session.abortRender();
      if (err instanceof EngraverError) {
        throw err;
      }
      throw new EngraverError("ErrVerovioRender", "Verovio render failed unexpectedly", {
        cause: err instanceof Error ? err.message : String(err),
      });
    }
  }

  dispose(): void {
    this.session.dispose((toolkit) => this.loader.destroyToolkit(toolkit));
    this.geometryExtractor.dispose();
  }
}

/** Factory creating a new VerovioEngraver instance adhering to EngraverPort. */
export function createVerovioEngraver(deps?: VerovioEngraverDeps): EngraverPort {
  return new VerovioEngraver(deps);
}
