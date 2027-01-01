// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ServiceWorkerRegistrar,
  runProgressiveMount,
  type ServiceWorkerContainerLike,
} from "../progressiveBoot";

const INDEX_HTML_PATH = resolve(__dirname, "../../index.html");
const EDITOR_CSS_PATH = resolve(__dirname, "../styles/editor.css");

function createDeferred<T = void>() {
  let resolveFn!: (value: T | PromiseLike<T>) => void;
  let rejectFn!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  return { promise, resolve: resolveFn, reject: rejectFn };
}

function loadIndexIntoDocument(): HTMLElement {
  const html = readFileSync(INDEX_HTML_PATH, "utf8");
  const parsed = new DOMParser().parseFromString(html, "text/html");
  document.body.innerHTML = parsed.body.innerHTML;
  return document.getElementById("app")!;
}

beforeEach(() => {
  document.body.innerHTML = "";
});

describe("ServiceWorkerRegistrar (AC-8)", () => {
  it("T8.1: skips registration in DEV mode", () => {
    const register = vi.fn(async () => ({}));
    const sw: ServiceWorkerContainerLike = { register };

    new ServiceWorkerRegistrar({
      isDev: true,
      serviceWorker: sw,
      doc: document,
      win: window,
    }).schedule();

    window.dispatchEvent(new Event("load"));
    expect(register).not.toHaveBeenCalled();
  });

  it("T8.2: defers registration until window load when readyState is loading", () => {
    const register = vi.fn(async () => ({}));
    Object.defineProperty(document, "readyState", { value: "loading", configurable: true });

    new ServiceWorkerRegistrar({
      isDev: false,
      serviceWorker: { register },
      doc: document,
      win: window,
    }).schedule();

    expect(register).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("load"));
    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith("./sw.js", { updateViaCache: "none" });
  });

  it("T8.3: registers immediately when readyState is complete", () => {
    const register = vi.fn(async () => ({}));
    Object.defineProperty(document, "readyState", { value: "complete", configurable: true });

    new ServiceWorkerRegistrar({
      isDev: false,
      serviceWorker: { register },
      doc: document,
      win: window,
    }).schedule();

    expect(register).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith("./sw.js", { updateViaCache: "none" });
  });

  it("T8.4: degrades silently when navigator.serviceWorker is missing", () => {
    expect(() =>
      new ServiceWorkerRegistrar({
        isDev: false,
        serviceWorker: null,
        doc: document,
        win: window,
      }).schedule(),
    ).not.toThrow();
  });

  it("T8.5: swallows rejected register() calls with 0 console.error calls", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const register = vi.fn(async () => {
      throw new DOMException("blocked", "SecurityError");
    });
    Object.defineProperty(document, "readyState", { value: "complete", configurable: true });

    new ServiceWorkerRegistrar({
      isDev: false,
      serviceWorker: { register },
      doc: document,
      win: window,
    }).schedule();

    await Promise.resolve();
    await new Promise<void>((r) => setTimeout(r, 0));
    expect(errorSpy).not.toHaveBeenCalled();
  });
});

describe("Progressive boot loader (AC-9)", () => {
  it("T9.1–T9.2: index.html ships accessible .jiwa-boot-loader with zero external URLs", () => {
    const html = readFileSync(INDEX_HTML_PATH, "utf8");
    const parsed = new DOMParser().parseFromString(html, "text/html");
    const loader = parsed.querySelector("#app .jiwa-boot-loader");
    expect(loader).not.toBeNull();
    expect(loader?.getAttribute("role")).toBe("status");
    expect(loader?.getAttribute("aria-live")).toBe("polite");
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("T9.3–T9.4: promotes loader to body across replaceChildren() and removes on mount resolve", async () => {
    const appRoot = loadIndexIntoDocument();
    const deferred = createDeferred<void>();

    const mountPromise = runProgressiveMount(
      appRoot,
      async (root) => {
        const shellEl = document.createElement("div");
        shellEl.className = "jiwa-app";
        root.replaceChildren(shellEl);
        await deferred.promise;
      },
      document,
    );

    const activeLoader = document.body.querySelector(".jiwa-boot-loader");
    expect(activeLoader).not.toBeNull();
    expect(activeLoader?.parentElement).toBe(document.body);
    expect(appRoot.querySelector(".jiwa-boot-loader")).toBeNull();

    deferred.resolve();
    await mountPromise;
    expect(document.querySelector(".jiwa-boot-loader")).toBeNull();
  });

  it("T9.5: removes loader inside finally even when mount rejects", async () => {
    const appRoot = loadIndexIntoDocument();

    await expect(
      runProgressiveMount(
        appRoot,
        async () => {
          throw new Error("boom");
        },
        document,
      ),
    ).rejects.toThrow("boom");

    expect(document.querySelector(".jiwa-boot-loader")).toBeNull();
  });

  it("T9.6: editor.css styles .jiwa-boot-loader as fixed non-blocking overlay with reduced motion", () => {
    const css = readFileSync(EDITOR_CSS_PATH, "utf8");
    const blockStart = css.indexOf(".jiwa-boot-loader");
    expect(blockStart).toBeGreaterThanOrEqual(0);
    const slice = css.slice(blockStart);

    expect(slice).toContain("position: fixed");
    expect(slice).toContain("inset: 0");
    expect(slice).toContain("pointer-events: none");
    expect(slice).toContain("z-index: var(--z-modal)");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(slice).not.toMatch(/https?:\/\//);
  });
});
