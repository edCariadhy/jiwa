import type { VerovioToolkitPort } from "../core/ports";
import type { VerovioRenderOptions } from "../core/renderConfig";

export interface RawVerovioToolkit {
  setOptions(options: Record<string, unknown>): void;
  loadData(meiXml: string): boolean | number;
  getPageCount(): number;
  renderToSVG(pageNumber: number, xmlDeclaration?: boolean): string;
  destroy(): void;
}

/** Thin 4-method adapter wrapping a Verovio WASM toolkit instance with idempotent destroy. */
export class VerovioWasmToolkitAdapter implements VerovioToolkitPort {
  private readonly raw: RawVerovioToolkit;
  private destroyed = false;

  constructor(raw: RawVerovioToolkit) {
    this.raw = raw;
  }

  setOptions(options: VerovioRenderOptions): void {
    this.raw.setOptions(options as unknown as Record<string, unknown>);
  }

  loadData(meiXml: string): boolean {
    return Boolean(this.raw.loadData(meiXml));
  }

  getPageCount(): number {
    return this.raw.getPageCount();
  }

  renderToSVG(pageNumber: number): string {
    return this.raw.renderToSVG(pageNumber, false);
  }

  destroy(): void {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    this.raw.destroy();
  }
}
