export interface ServiceWorkerContainerLike {
  register(
    scriptURL: string,
    options?: { readonly updateViaCache?: "imports" | "all" | "none" },
  ): Promise<unknown>;
}

export interface BootOverlayHandle {
  promote(): boolean;
  remove(): void;
  isConnected(): boolean;
}

export interface ServiceWorkerRegistrarOptions {
  readonly isDev: boolean;
  readonly serviceWorker?: ServiceWorkerContainerLike | null;
  readonly doc?: Document;
  readonly win?: Window;
  readonly scriptUrl?: string;
}

/** Manages the HTML-first .jiwa-boot-loader overlay across EditorShell mount(). */
export class BootLoaderOverlay implements BootOverlayHandle {
  private readonly element: HTMLElement | null;
  private readonly doc: Document;

  private constructor(element: HTMLElement | null, doc: Document) {
    this.element = element;
    this.doc = doc;
  }

  public static captureFrom(appRoot: HTMLElement, doc: Document = document): BootLoaderOverlay {
    const loader = appRoot.querySelector<HTMLElement>(".jiwa-boot-loader");
    return new BootLoaderOverlay(loader, doc);
  }

  public promote(): boolean {
    if (!this.element || !this.doc.body) {
      return false;
    }
    if (this.element.parentElement !== this.doc.body) {
      this.doc.body.appendChild(this.element);
    }
    return true;
  }

  public remove(): void {
    this.element?.remove();
  }

  public isConnected(): boolean {
    return Boolean(this.element?.isConnected);
  }
}

/** Defers relative ./sw.js registration until window load outside Vite DEV mode. */
export class ServiceWorkerRegistrar {
  private readonly isDev: boolean;
  private readonly serviceWorker: ServiceWorkerContainerLike | null;
  private readonly doc: Document | null;
  private readonly win: Window | null;
  private readonly scriptUrl: string;

  public constructor(options: ServiceWorkerRegistrarOptions) {
    this.isDev = options.isDev;
    this.serviceWorker =
      options.serviceWorker !== undefined
        ? options.serviceWorker
        : typeof navigator !== "undefined" && "serviceWorker" in navigator
          ? navigator.serviceWorker
          : null;
    this.doc = options.doc ?? (typeof document !== "undefined" ? document : null);
    this.win = options.win ?? (typeof window !== "undefined" ? window : null);
    this.scriptUrl = options.scriptUrl ?? "./sw.js";
  }

  public schedule(): void {
    if (this.isDev || !this.serviceWorker) {
      return;
    }
    if (this.doc?.readyState === "complete" || !this.win) {
      this.registerNow();
      return;
    }
    this.win.addEventListener(
      "load",
      () => {
        this.registerNow();
      },
      { once: true },
    );
  }

  private registerNow(): void {
    if (!this.serviceWorker) {
      return;
    }
    try {
      void this.serviceWorker
        .register(this.scriptUrl, { updateViaCache: "none" })
        .catch(() => {});
    } catch {
      // Silently degrade when registration is blocked by browser privacy policies.
    }
  }
}

/** Promotes the HTML-first boot overlay before mounting and always removes it in finally. */
export async function runProgressiveMount(
  appRoot: HTMLElement,
  mountFn: (root: HTMLElement) => Promise<void>,
  doc: Document = document,
): Promise<void> {
  const overlay = BootLoaderOverlay.captureFrom(appRoot, doc);
  overlay.promote();
  try {
    await mountFn(appRoot);
  } finally {
    overlay.remove();
  }
}
