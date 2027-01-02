// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeSatbScore, FakeEngraver, FakeFiles, FakePlayback, FakeScoreCore, FakeUi } from "../../__tests__/fakes";
import type { EditorSnapshot } from "../../domain/actions";
import { EditorSessionFactory } from "../../domain/editorSession";
import { RehearsalState } from "../../domain/rehearsalState";
import { DesktopSustainabilityRailView } from "../desktopSustainabilityRailView";
import { EditorShell } from "../editorShell";

function makeSnapshot(overrides?: {
  posture?: "arrange" | "rehearse";
  hasScore?: boolean;
  readOnlyHashLock?: boolean;
}): EditorSnapshot {
  const session = EditorSessionFactory.createBooting({});
  const base = session.snapshot();
  const hasScore = overrides?.hasScore ?? true;
  const posture = overrides?.posture ?? "arrange";
  const readOnlyHashLock = overrides?.readOnlyHashLock ?? false;
  const score = hasScore ? makeSatbScore() : null;
  return {
    ...base,
    posture,
    substate: hasScore ? "Navigate" : "EmptyPresetPicker",
    score,
    rehearsal: score && readOnlyHashLock ? RehearsalState.createDefault(score, true) : base.rehearsal,
  };
}

function queryRails(): NodeListOf<Element> {
  return document.querySelectorAll('[data-testid="desktop-sustainability-rail"]');
}

function createHostWithAnchor(): { host: HTMLElement; anchor: Comment } {
  const host = document.createElement("aside");
  host.className = "jiwa-right-inspector";
  const body = document.createElement("div");
  body.className = "jiwa-inspector-body";
  const anchor = document.createComment("jiwa-anchor:sustainability-rail");
  host.append(body, anchor);
  document.body.appendChild(host);
  return { host, anchor };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("DesktopSustainabilityRailView — Physical 0-node airgap & hygiene (AC-4)", () => {
  it("mounts 1 node before the anchor on desktop Arrange with safe external link and 0 fetch calls", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const { host, anchor } = createHostWithAnchor();
    const view = new DesktopSustainabilityRailView({
      getViewportWidth: () => 1440,
      isSharedRehearsalLink: () => false,
    });
    view.attachAnchor(anchor);
    view.render(makeSnapshot());

    const rails = queryRails();
    expect(rails.length).toBe(1);
    const rail = rails[0] as HTMLElement;
    expect(rail.tagName).toBe("ASIDE");
    expect(rail.parentNode).toBe(host);
    expect(rail.nextSibling).toBe(anchor);
    expect(rail.getAttribute("aria-label")).toBe("Support jiwa");

    const links = rail.querySelectorAll("a");
    expect(links.length).toBe(1);
    const link = links[0]!;
    expect(link.target).toBe("_blank");
    const relTokens = link.rel.split(/\s+/);
    expect(relTokens).toContain("noopener");
    expect(relTokens).toContain("noreferrer");
    expect(link.href).toBe("https://github.com/sponsors/edCariadhy");

    expect(rail.querySelectorAll("script, iframe, img").length).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Repeated renders never duplicate nodes.
    view.render(makeSnapshot());
    expect(queryRails().length).toBe(1);
  });

  it("physically removes the rail node (0 DOM nodes) across all ineligible modes", () => {
    let width = 1440;
    let shared = false;
    const { anchor } = createHostWithAnchor();
    const view = new DesktopSustainabilityRailView({
      getViewportWidth: () => width,
      isSharedRehearsalLink: () => shared,
    });
    view.attachAnchor(anchor);

    view.render(makeSnapshot());
    expect(queryRails().length).toBe(1);

    // Narrow desktop 1279
    width = 1279;
    view.render(makeSnapshot());
    expect(queryRails().length).toBe(0);

    // Exact threshold 1280 remounts
    width = 1280;
    view.render(makeSnapshot());
    expect(queryRails().length).toBe(1);

    // Mobile 390
    width = 390;
    view.render(makeSnapshot());
    expect(queryRails().length).toBe(0);

    // Back to desktop, Rehearse posture
    width = 1440;
    view.render(makeSnapshot({ posture: "rehearse" }));
    expect(queryRails().length).toBe(0);

    // Studio Home (no score)
    view.render(makeSnapshot({ hasScore: false }));
    expect(queryRails().length).toBe(0);

    // Shared link callback
    shared = true;
    view.render(makeSnapshot());
    expect(queryRails().length).toBe(0);

    // Read-only hash lock flag
    shared = false;
    view.render(makeSnapshot({ readOnlyHashLock: true }));
    expect(queryRails().length).toBe(0);
  });

  it("renders HTML-like runtime sponsor title strictly as literal text with zero injected elements", () => {
    const xssTitle = "<img src=x onerror=alert(1)>";
    const { anchor } = createHostWithAnchor();
    const view = new DesktopSustainabilityRailView({
      getViewportWidth: () => 1440,
      runtimeSponsorConfig: {
        title: xssTitle,
        body: "Support open-source choral software.",
        ctaLabel: "Tip via Saweria",
        ctaUrl: "https://saweria.co/edCariadhy",
      },
    });
    view.attachAnchor(anchor);
    view.render(makeSnapshot());

    const rail = queryRails()[0] as HTMLElement;
    expect(rail.textContent).toContain(xssTitle);
    expect(rail.querySelectorAll("img, script, iframe").length).toBe(0);
  });

  it("dispose() physically detaches and makes subsequent render() calls no-ops", () => {
    const { anchor } = createHostWithAnchor();
    const view = new DesktopSustainabilityRailView({
      getViewportWidth: () => 1440,
    });
    view.attachAnchor(anchor);
    view.render(makeSnapshot());
    expect(queryRails().length).toBe(1);

    view.dispose();
    expect(queryRails().length).toBe(0);

    view.render(makeSnapshot());
    expect(queryRails().length).toBe(0);
  });
});

function createShellHarness(initialHash?: string) {
  const core = new FakeScoreCore();
  const engraver = new FakeEngraver();
  const playback = new FakePlayback();
  const files = new FakeFiles();
  const ui = new FakeUi();
  const shell = new EditorShell({
    coreLife: core,
    coreCmd: core,
    coreQuery: core,
    corePersist: core,
    coreInterop: core,
    engraver,
    pbCtrl: playback,
    pbPlan: playback,
    pbRehearse: playback,
    pbAudition: playback,
    pbObs: playback,
    files,
    ui,
    config: { initialHash, initialPreset: initialHash ? undefined : "satb-choir" },
  });
  return { shell, ui };
}

function setInnerWidth(width: number): void {
  Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: width });
}

describe("EditorShell + LazyStudioPanels sustainability rail lifecycle (AC-5)", () => {
  const originalWidth = window.innerWidth;

  afterEach(() => {
    setInnerWidth(originalWidth);
    window.location.hash = "";
  });

  it("mounts inside .jiwa-right-inspector at 1440, detaches on resize to 1279/1200, and remounts at 1280/1440", async () => {
    setInnerWidth(1440);
    const root = document.createElement("div");
    document.body.appendChild(root);
    const { shell } = createShellHarness();
    await shell.mount(root);
    shell.flushPendingRender();
    await shell.whenPanelsSettled();

    const inspector = root.querySelector(".jiwa-right-inspector");
    expect(inspector).not.toBeNull();
    expect(queryRails().length).toBe(1);
    expect(queryRails()[0]?.parentElement).toBe(inspector);

    setInnerWidth(1279);
    window.dispatchEvent(new Event("resize"));
    expect(queryRails().length).toBe(0);

    setInnerWidth(1280);
    window.dispatchEvent(new Event("resize"));
    expect(queryRails().length).toBe(1);

    setInnerWidth(1200);
    window.dispatchEvent(new Event("resize"));
    expect(queryRails().length).toBe(0);

    setInnerWidth(1440);
    window.dispatchEvent(new Event("resize"));
    expect(queryRails().length).toBe(1);

    shell.dispatch({ type: "SetPosture", posture: "rehearse" });
    expect(queryRails().length).toBe(0);

    shell.dispose();
  });

  it("keeps 0 rail nodes permanently when booted from #s= even after ForkToArrange unlocks edit copy", async () => {
    setInnerWidth(1440);
    const root = document.createElement("div");
    document.body.appendChild(root);
    window.location.hash = "#s=1.abc&mode=rehearse&focus=a";
    const { shell } = createShellHarness("#s=1.abc&mode=rehearse&focus=a");
    await shell.mount(root);
    shell.flushPendingRender();
    await shell.whenPanelsSettled();

    expect(shell.snapshot().rehearsal.readOnlyHashLock).toBe(true);
    expect(queryRails().length).toBe(0);

    window.location.hash = "";
    shell.dispatch({ type: "ForkToArrange" });
    await shell.whenPanelsSettled();

    expect(shell.snapshot().posture).toBe("arrange");
    expect(shell.snapshot().rehearsal.readOnlyHashLock).toBe(false);
    expect(queryRails().length).toBe(0);

    shell.dispose();
  });

  it("removes window resize listener and detaches rail permanently on shell.dispose()", async () => {
    setInnerWidth(1440);
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const root = document.createElement("div");
    document.body.appendChild(root);
    const { shell } = createShellHarness();
    await shell.mount(root);
    shell.flushPendingRender();
    await shell.whenPanelsSettled();

    expect(queryRails().length).toBe(1);

    shell.dispose();
    expect(queryRails().length).toBe(0);
    expect(removeSpy).toHaveBeenCalledWith("resize", expect.any(Function));

    setInnerWidth(1440);
    window.dispatchEvent(new Event("resize"));
    expect(queryRails().length).toBe(0);
  });
});
