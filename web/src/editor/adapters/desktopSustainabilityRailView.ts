import type { EditorSnapshot } from "../domain/actions";
import {
  SustainabilityRailPolicy,
  type ResolvedSponsorCard,
  type SustainabilityRailSponsorConfig,
} from "../domain/sustainabilityRailPolicy";
import type { DockableSustainabilityRail } from "./arrangeRightInspectorView";

export interface DesktopSustainabilityRailDeps {
  readonly getViewportWidth?: () => number;
  readonly isSharedRehearsalLink?: () => boolean;
  readonly runtimeSponsorConfig?: SustainabilityRailSponsorConfig | null;
}

interface RailElements {
  readonly root: HTMLElement;
  readonly title: HTMLParagraphElement;
  readonly body: HTMLParagraphElement;
  readonly cta: HTMLAnchorElement;
}

function defaultViewportWidth(): number {
  return typeof window !== "undefined" ? window.innerWidth : 0;
}

function isSameCard(a: ResolvedSponsorCard | null, b: ResolvedSponsorCard): boolean {
  if (!a) return false;
  return (
    a.source === b.source &&
    a.title === b.title &&
    a.body === b.body &&
    a.ctaLabel === b.ctaLabel &&
    a.ctaUrl === b.ctaUrl
  );
}

function buildRailElements(): RailElements {
  const root = document.createElement("aside");
  root.className = "jiwa-sustainability-rail";
  root.dataset.testid = "desktop-sustainability-rail";
  root.setAttribute("aria-label", "Support jiwa");

  const title = document.createElement("p");
  title.className = "jiwa-sustainability-rail-title";

  const body = document.createElement("p");
  body.className = "jiwa-sustainability-rail-body";

  const cta = document.createElement("a");
  cta.className = "jiwa-sustainability-rail-cta";
  cta.target = "_blank";
  cta.rel = "noopener noreferrer";

  root.append(title, body, cta);
  return { root, title, body, cta };
}

/**
 * Desktop-only Arrange sustainability rail adapter with physical 0-node DOM detachment,
 * textContent-only rendering (zero HTML-injection sinks), safe external links, and idempotent dispose().
 */
export class DesktopSustainabilityRailView implements DockableSustainabilityRail {
  private readonly deps: DesktopSustainabilityRailDeps;
  private anchor: Comment | null = null;
  private elements: RailElements | null = null;
  private renderedCard: ResolvedSponsorCard | null = null;
  private disposed = false;

  public constructor(deps: DesktopSustainabilityRailDeps = {}) {
    this.deps = deps;
  }

  public attachAnchor(anchor: Comment): void {
    if (this.disposed) return;
    this.anchor = anchor;
    if (this.elements && anchor.parentNode && this.elements.root.parentNode !== anchor.parentNode) {
      anchor.parentNode.insertBefore(this.elements.root, anchor);
    }
  }

  public render(snap: EditorSnapshot): void {
    if (this.disposed) return;

    const viewportWidth = this.deps.getViewportWidth?.() ?? defaultViewportWidth();
    const isSharedRehearsalLink =
      (this.deps.isSharedRehearsalLink?.() ?? false) || snap.rehearsal.readOnlyHashLock;

    const decision = SustainabilityRailPolicy.evaluateRailDecision(
      {
        viewportWidth,
        posture: snap.posture,
        hasScore: snap.score !== null,
        isSharedRehearsalLink,
      },
      this.deps.runtimeSponsorConfig,
    );

    if (!decision.eligible) {
      this.detach();
      return;
    }

    if (!this.anchor || !this.anchor.parentNode) return;

    if (!this.elements) {
      this.elements = buildRailElements();
      this.renderedCard = null;
    }

    if (!isSameCard(this.renderedCard, decision.card)) {
      this.elements.title.textContent = decision.card.title;
      this.elements.body.textContent = decision.card.body;
      this.elements.cta.textContent = decision.card.ctaLabel;
      this.elements.cta.href = decision.card.ctaUrl;
      this.renderedCard = decision.card;
    }

    if (this.elements.root.parentNode !== this.anchor.parentNode) {
      this.anchor.parentNode.insertBefore(this.elements.root, this.anchor);
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.detach();
    this.anchor = null;
  }

  private detach(): void {
    this.elements?.root.remove();
    this.elements = null;
    this.renderedCard = null;
  }
}
