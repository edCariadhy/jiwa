import type { EngraverOptions, EngraverPort, RenderedScore } from "../contracts/engraver";
import type { ScoreDTO } from "../contracts/score";
import { EngraverError } from "./core/errors";
import { buildRenderedScore } from "./core/hitMapNormalizer";
import { layoutNotasiAngkaScore } from "./core/notasiAngkaLayout";
import { projectScoreToNotasiAngka } from "./core/notasiAngkaProjection";
import { renderNotasiAngkaPages } from "./core/notasiAngkaSvg";
import { RenderConfig } from "./core/renderConfig";
import { validateEngraverInput } from "./core/validate";

export type NotasiLensState = "Uninitialized" | "Ready" | "Rendering" | "Disposed";

export interface NotasiAngkaEngraverDeps {
  readonly now?: () => number;
}

/** Aggregate Root governing the standalone notasi-angka lens lifecycle and rollback invariants. */
export class NotasiLensSession {
  private state: NotasiLensState = "Uninitialized";

  getState(): NotasiLensState {
    return this.state;
  }

  init(): Promise<void> {
    if (this.state === "Disposed") {
      return Promise.reject(
        new EngraverError("ErrEngraverDisposed", "NotasiAngkaEngraver has been disposed")
      );
    }
    this.state = "Ready";
    return Promise.resolve();
  }

  beginRender(): void {
    if (this.state === "Disposed") {
      throw new EngraverError("ErrEngraverDisposed", "Cannot render after dispose()");
    }
    if (this.state !== "Ready") {
      throw new EngraverError("ErrEngraverNotReady", `NotasiAngkaEngraver is not ready (state=${this.state})`, {
        state: this.state,
      });
    }
    this.state = "Rendering";
  }

  completeRender(): void {
    if (this.state !== "Rendering") {
      throw new EngraverError("ErrEngraverNotReady", "completeRender called outside Rendering state");
    }
    this.state = "Ready";
  }

  /** Rolls back Rendering -> Ready so invalid inputs never poison subsequent renders. */
  abortRender(): void {
    if (this.state === "Rendering") {
      this.state = "Ready";
    }
  }

  dispose(): void {
    this.state = "Disposed";
  }
}

function defaultNow(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Standalone zero-DOM, zero-WASM EngraverPort rendering optional movable-do notasi angka SVG. */
export class NotasiAngkaEngraver implements EngraverPort {
  private readonly session = new NotasiLensSession();
  private readonly now: () => number;

  constructor(deps?: NotasiAngkaEngraverDeps) {
    this.now = deps?.now ?? defaultNow;
  }

  init(): Promise<void> {
    return this.session.init();
  }

  render(score: ScoreDTO, options: EngraverOptions): RenderedScore {
    this.session.beginRender();
    const startMs = this.now();
    try {
      const config = RenderConfig.fromOptions(options);
      const inputErrors = validateEngraverInput(score);
      if (inputErrors.length > 0) {
        throw new EngraverError("ErrInvalidScoreInput", inputErrors.join("; "), { reasons: inputErrors });
      }
      const projected = projectScoreToNotasiAngka(score);
      const layout = layoutNotasiAngkaScore(projected, config);
      const rawPages = renderNotasiAngkaPages(layout);
      const rendered = buildRenderedScore(score, rawPages, Math.max(0, this.now() - startMs));
      this.session.completeRender();
      return rendered;
    } catch (err) {
      this.session.abortRender();
      throw err;
    }
  }

  dispose(): void {
    this.session.dispose();
  }
}

export function createNotasiAngkaEngraver(deps?: NotasiAngkaEngraverDeps): EngraverPort {
  return new NotasiAngkaEngraver(deps);
}
