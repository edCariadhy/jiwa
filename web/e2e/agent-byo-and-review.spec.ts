import { expect, test, type Page } from "@playwright/test";
import { bootSatbEditorOffline, type OfflineSessionGuard } from "./helpers/offlineHarness";

export interface BarReviewFixtureItem {
  readonly measureId: string;
  readonly severity: "info" | "warning" | "error";
  readonly message: string;
  readonly cropImageUrl?: string;
  readonly sourceLabel?: string;
}

export interface VerificationOutcome {
  readonly ok: boolean;
  readonly missing: readonly string[];
}

export interface HeaderBudgetSample {
  readonly height: number;
  readonly controlCount: number;
}

export interface RehearseAirgapSample {
  readonly agentBtnVisible: boolean;
  readonly ghostCount: number;
  readonly auditionVisible: boolean;
  readonly acceptVisible: boolean;
  readonly badgeCount: number;
  readonly popoverCount: number;
}

declare global {
  interface Window {
    __capturedClipboard?: string;
    __xss?: number;
    __jiwaExtensions?: {
      readonly barReview: {
        getReviews(): Readonly<Record<string, readonly BarReviewFixtureItem[]>>;
        setReviews(items: readonly BarReviewFixtureItem[]): void;
        clear(): void;
      };
    };
  }
}

class AgentE2EFixtureFactory {
  public static demoInstruction(): string {
    return "Raise the opening Soprano note by two steps and brighten tempo to 112 BPM";
  }

  public static validFencedCommandReply(): string {
    const cmds = [
      { type: "TransposeEvent", measureId: "m_1", voiceId: "v_11", eventId: "e_86", diatonicSteps: 2 },
      { type: "SetTempo", bpm: 112 },
    ];
    return `Here is the grounded proposal:\n\`\`\`json\n${JSON.stringify(cmds, null, 2)}\n\`\`\``;
  }

  public static malformedJsonReply(): string {
    return '{"commands": [{"type": "SetTempo",';
  }

  public static unknownCommandReply(): string {
    return '[{"type":"NonExistentCommand"}]';
  }

  public static offlineSvgCropDataUri(): string {
    return 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="64" height="24"><rect width="64" height="24" fill="%23334"/></svg>';
  }

  public static barReviewTestMatrix(): readonly BarReviewFixtureItem[] {
    return Object.freeze([
      Object.freeze({
        measureId: "m_1",
        severity: "warning",
        message: "Check opening Soprano breath mark",
        sourceLabel: "Local OMR",
        cropImageUrl: this.offlineSvgCropDataUri(),
      }),
      Object.freeze({
        measureId: "m_2",
        severity: "error",
        message: '<img src=x onerror="window.__xss=1"> Verify Alto accidental',
        sourceLabel: "<b>OMR</b>",
        cropImageUrl: "https://example.invalid/crop.png",
      }),
      Object.freeze({
        measureId: "m_3",
        severity: "info",
        message: "Confirm cadence phrasing",
        cropImageUrl: "javascript:alert(1)",
      }),
      Object.freeze({
        measureId: "m-does-not-exist",
        severity: "info",
        message: "Must be filtered out cleanly",
      }),
    ]);
  }
}

class PromptPacketSpecification {
  public static evaluate(packetText: string, expectedInstruction: string): VerificationOutcome {
    const missing: string[] = [];
    if (!packetText.includes(expectedInstruction)) missing.push("exact user instruction");
    const hasCompactV2 = packetText
      .split(/\r?\n/)
      .some((ln) => ln.includes('"schemaVersion":"2.0"') && ln.includes('"Abide With Me"'));
    if (!hasCompactV2) missing.push("single-line compact .jiwa.json v2.0 score payload");
    const lower = packetText.toLowerCase();
    if (!packetText.includes("=== ACTIVE RULE PACK:") || !lower.includes("choral")) {
      missing.push("active rule-pack name and diagnostics section");
    }
    if (!lower.includes("json") || (!lower.includes("commands") && !lower.includes("command"))) {
      missing.push("strict JSON reply contract");
    }
    return Object.freeze({ ok: missing.length === 0, missing: Object.freeze(missing) });
  }
}

class AirgapInvariantSpecification {
  public static checkHeaderBudget(sample: HeaderBudgetSample): VerificationOutcome {
    const missing: string[] = [];
    if (!(sample.height > 0 && sample.height <= 40)) {
      missing.push(`header height ${sample.height}px outside (0, 40]`);
    }
    if (sample.controlCount > 6) missing.push(`header control count ${sample.controlCount} exceeds 6`);
    return Object.freeze({ ok: missing.length === 0, missing: Object.freeze(missing) });
  }

  public static checkRehearseZeroNodes(sample: RehearseAirgapSample): VerificationOutcome {
    const missing: string[] = [];
    if (sample.agentBtnVisible) missing.push("agent-bridge-btn visible in Rehearse");
    if (sample.ghostCount !== 0) missing.push(`ghost markers=${sample.ghostCount}`);
    if (sample.auditionVisible) missing.push("ghost-diff-audition-btn visible in Rehearse");
    if (sample.acceptVisible) missing.push("ghost-diff-accept-btn visible in Rehearse");
    if (sample.badgeCount !== 0) missing.push(`bar-review-badge count=${sample.badgeCount}`);
    if (sample.popoverCount !== 0) missing.push(`bar-review-popover count=${sample.popoverCount}`);
    return Object.freeze({ ok: missing.length === 0, missing: Object.freeze(missing) });
  }
}

class AgentModalDriver {
  public constructor(private readonly page: Page) {}

  public async openFromHeader(): Promise<void> {
    await this.page.getByTestId("agent-bridge-btn").click();
    await expect(this.page.getByRole("dialog", { name: "BYO-Agent Compose Bridge" })).toBeVisible();
  }

  public async copyPrompt(instruction: string): Promise<void> {
    await this.page.getByTestId("agent-instruction-input").fill(instruction);
    await this.page.getByTestId("agent-copy-prompt-btn").click();
  }

  public async submitReply(rawText: string): Promise<void> {
    await this.page.getByTestId("agent-reply-input").fill(rawText);
    await this.page.getByTestId("agent-apply-btn").click();
  }

  public async closeWithEscape(): Promise<void> {
    await this.page.keyboard.press("Escape");
    await expect(this.page.getByRole("dialog", { name: "BYO-Agent Compose Bridge" })).toBeHidden();
  }
}

class GhostDiffDriver {
  public constructor(private readonly page: Page) {}

  public async assertPreviewVisible(): Promise<void> {
    const pe = await this.page.locator(".jiwa-overlay").first().evaluate((el) => getComputedStyle(el).pointerEvents);
    expect(pe).toBe("none");
    const markers = this.page.locator(".jiwa-ghost-diff");
    await expect.poll(async () => markers.count()).toBeGreaterThanOrEqual(1);
    const box = await markers.first().boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(0);
    expect(box?.height ?? 0).toBeGreaterThan(0);
    await expect(this.page.getByTestId("ghost-diff-audition-btn")).toBeVisible();
    await expect(this.page.getByTestId("ghost-diff-accept-btn")).toBeVisible();
  }

  public async toggleAudition(): Promise<void> {
    await this.page.getByTestId("ghost-diff-audition-btn").click();
  }

  public async acceptProposal(): Promise<void> {
    await this.page.getByTestId("ghost-diff-accept-btn").click();
  }

  public async assertCleared(): Promise<void> {
    await expect(this.page.locator(".jiwa-ghost-diff")).toHaveCount(0);
    await expect(this.page.getByTestId("ghost-diff-audition-btn")).toBeHidden();
    await expect(this.page.getByTestId("ghost-diff-accept-btn")).toBeHidden();
  }
}

class BarReviewDriver {
  public constructor(private readonly page: Page) {}

  public async injectReviews(items: readonly BarReviewFixtureItem[]): Promise<void> {
    await this.page.evaluate((payload) => window.__jiwaExtensions?.barReview.setReviews(payload), items);
  }

  public async badgeCount(): Promise<number> {
    return this.page.getByTestId("bar-review-badge").count();
  }

  public async openBadge(index: number): Promise<void> {
    await this.page.getByTestId("bar-review-badge").nth(index).click();
    await expect(this.page.getByTestId("bar-review-popover")).toBeVisible();
  }

  public async assertAirgapped(): Promise<void> {
    await expect(this.page.getByTestId("bar-review-badge")).toHaveCount(0);
    await expect(this.page.getByTestId("bar-review-popover")).toBeHidden();
  }
}

async function bootAbideWithMeOffline(page: Page): Promise<OfflineSessionGuard> {
  const guard = await bootSatbEditorOffline(page, "?audio=synth");
  await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
  await expect(page.getByTestId("score-header-title")).toHaveText("Abide With Me");
  await expect(page.getByTestId("score-header-tempo")).toContainText("96");
  const notes = page.locator(".jiwa-page svg g.note");
  await expect.poll(async () => notes.count()).toBeGreaterThanOrEqual(80);
  const firstBox = await notes.first().boundingBox();
  expect(firstBox?.width ?? 0).toBeGreaterThan(0);
  expect(firstBox?.height ?? 0).toBeGreaterThan(0);
  return guard;
}

async function stubClipboard(page: Page, mode: "capture" | "reject"): Promise<void> {
  await page.evaluate((m) => {
    window.__capturedClipboard = "";
    const writeText =
      m === "capture"
        ? async (text: string) => {
            window.__capturedClipboard = text;
          }
        : async () => {
            throw new DOMException("Permission denied", "NotAllowedError");
          };
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  }, mode);
}

async function assertModalFocusIsolation(page: Page): Promise<void> {
  const targets = [
    page.getByTestId("agent-instruction-input"),
    page.getByTestId("agent-reply-input"),
    page.getByTestId("agent-byok-protocol"),
    page.getByTestId("agent-byok-persist-toggle"),
    page.getByTestId("agent-copy-prompt-btn"),
  ];
  for (const target of targets) {
    await target.focus();
    await page.keyboard.press("a");
    await page.keyboard.press("Space");
    await page.keyboard.press("\\");
    await page.keyboard.press("Control+z");
  }
  await expect(page.locator(".jiwa-dirty-dot")).toBeHidden();
  await expect(page.getByTestId("score-header-tempo")).toContainText("96");
  await expect(page.getByRole("button", { name: /Play|Pause/i })).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("button", { name: "Arrange" })).toHaveAttribute("aria-pressed", "true");
}

test("Scenario 1: Chrome Detox Group 5, Cmd+K parity, AgentModal focus lock & BYOK empty defaults", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const guard = await bootAbideWithMeOffline(page);

  const headerBox = await page.locator(".jiwa-header").boundingBox();
  const controlCount = await page.locator(".jiwa-header-control").count();
  expect(AirgapInvariantSpecification.checkHeaderBudget({ height: headerBox?.height ?? 0, controlCount }).missing).toEqual([]);
  await expect(page.locator('[data-control-group="palette"] [data-testid="agent-bridge-btn"]')).toBeVisible();

  const modal = new AgentModalDriver(page);
  await modal.openFromHeader();
  await page.getByTestId("agent-byok-drawer").locator("summary").click();
  const protocols = await page
    .getByTestId("agent-byok-protocol")
    .locator("option")
    .evaluateAll((opts) => opts.map((o) => (o as HTMLOptionElement).value));
  expect(protocols).toEqual(["openai-compatible", "gemini", "anthropic"]);
  await expect(page.getByTestId("agent-byok-endpoint")).toHaveValue("");
  await expect(page.getByTestId("agent-byok-model")).toHaveValue("");
  await expect(page.getByTestId("agent-byok-key")).toHaveValue("");
  expect(await page.evaluate(() => ({ session: sessionStorage.length, local: localStorage.length }))).toEqual({
    session: 0,
    local: 0,
  });

  await assertModalFocusIsolation(page);
  await modal.closeWithEscape();
  await expect(page.locator(".jiwa-sheet")).toBeFocused();

  await page.keyboard.press("Control+k");
  await page.keyboard.type("agent");
  await page.getByRole("button", { name: /Open BYO-Agent Bridge/i }).click();
  await expect(page.getByRole("dialog", { name: "BYO-Agent Compose Bridge" })).toBeVisible();
  await modal.closeWithEscape();
  guard.assertZeroErrors();
});

test("Scenario 2: Prompt Packet, clipboard fallback & fail-closed paste validation", async ({ page }) => {
  const guard = await bootAbideWithMeOffline(page);
  const modal = new AgentModalDriver(page);
  const instruction = AgentE2EFixtureFactory.demoInstruction();

  await stubClipboard(page, "capture");
  await modal.openFromHeader();
  await modal.copyPrompt(instruction);
  await expect(page.getByTestId("agent-copy-status")).toContainText("copied");
  const captured = await page.evaluate(() => window.__capturedClipboard ?? "");
  expect(PromptPacketSpecification.evaluate(captured, instruction).missing).toEqual([]);

  await stubClipboard(page, "reject");
  await modal.copyPrompt(instruction);
  await expect(page.getByTestId("agent-prompt-preview")).toBeVisible();
  const previewText = await page.getByTestId("agent-prompt-preview").inputValue();
  expect(PromptPacketSpecification.evaluate(previewText, instruction).missing).toEqual([]);

  for (const badPayload of [AgentE2EFixtureFactory.malformedJsonReply(), AgentE2EFixtureFactory.unknownCommandReply()]) {
    await modal.submitReply(badPayload);
    const alert = page.getByTestId("agent-validation-error");
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute("role", "alert");
    await expect(page.getByTestId("agent-copy-error-btn")).toBeVisible();
    await expect(page.getByTestId("agent-reply-input")).toHaveValue(badPayload);
    await expect(page.locator(".jiwa-ghost-diff")).toHaveCount(0);
    await expect(page.locator(".jiwa-dirty-dot")).toBeHidden();
    await expect(page.getByTestId("score-header-tempo")).toContainText("96");
  }
  guard.assertZeroErrors();
});

test("Scenario 3: Ghost-Note Diff preview, A/B audition, atomic Accept & single-step Undo", async ({ page }) => {
  const guard = await bootAbideWithMeOffline(page);
  const modal = new AgentModalDriver(page);
  const ghost = new GhostDiffDriver(page);

  await modal.openFromHeader();
  await modal.submitReply(AgentE2EFixtureFactory.validFencedCommandReply());
  await expect(page.getByRole("dialog", { name: "BYO-Agent Compose Bridge" })).toBeHidden();
  await expect(page.getByTestId("score-header-tempo")).toContainText("96");
  await expect(page.locator(".jiwa-dirty-dot")).toBeHidden();

  await ghost.assertPreviewVisible();
  const auditionBtn = page.getByTestId("ghost-diff-audition-btn");
  await expect(auditionBtn).toHaveAttribute("aria-pressed", "false");
  await ghost.toggleAudition();
  await expect(auditionBtn).toHaveAttribute("aria-pressed", "true");
  await ghost.toggleAudition();
  await expect(auditionBtn).toHaveAttribute("aria-pressed", "false");

  await ghost.acceptProposal();
  await ghost.assertCleared();
  await expect(page.locator(".jiwa-dirty-dot")).toBeVisible();
  await expect(page.getByTestId("score-header-tempo")).toContainText("112");

  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("Control+z");
  await expect(page.getByTestId("score-header-tempo")).toContainText("96");
  guard.assertZeroErrors();
});

test("Scenario 4: Bar-Review extension port, sanitized offline crop popover & XSS/SSRF defense", async ({ page }) => {
  const guard = await bootAbideWithMeOffline(page);
  const review = new BarReviewDriver(page);
  await review.injectReviews(AgentE2EFixtureFactory.barReviewTestMatrix());
  await expect.poll(async () => review.badgeCount()).toBe(3);

  await review.openBadge(0);
  const popover = page.getByTestId("bar-review-popover");
  await expect(popover).toContainText("Check opening Soprano breath mark");
  await expect(popover).toContainText("Local OMR");
  const safeImg = popover.locator("img");
  await expect(safeImg).toHaveCount(1);
  await expect(safeImg).toHaveAttribute("referrerpolicy", "no-referrer");
  expect((await safeImg.getAttribute("src")) ?? "").toMatch(/^data:image\/svg\+xml/);

  await review.openBadge(1);
  await expect(popover).toContainText('<img src=x onerror="window.__xss=1"> Verify Alto accidental');
  await expect(popover.locator("img")).toHaveCount(0);
  expect(await page.evaluate(() => window.__xss)).toBeUndefined();

  await review.openBadge(2);
  await expect(popover).toContainText("Confirm cadence phrasing");
  await expect(popover.locator("img")).toHaveCount(0);
  guard.assertZeroErrors();
});

test("Scenario 5: Rehearse posture 0-node airgap & #s= read-only link boot", async ({ page }) => {
  const guard = await bootAbideWithMeOffline(page);
  const modal = new AgentModalDriver(page);
  const ghost = new GhostDiffDriver(page);
  const review = new BarReviewDriver(page);

  await modal.openFromHeader();
  await modal.submitReply(AgentE2EFixtureFactory.validFencedCommandReply());
  await ghost.assertPreviewVisible();
  await ghost.toggleAudition();
  await review.injectReviews(AgentE2EFixtureFactory.barReviewTestMatrix());
  await expect.poll(async () => review.badgeCount()).toBe(3);
  await review.openBadge(0);

  await page.getByRole("button", { name: "Rehearse" }).click();
  const sample: RehearseAirgapSample = {
    agentBtnVisible: await page.getByTestId("agent-bridge-btn").isVisible(),
    ghostCount: await page.locator(".jiwa-ghost-diff").count(),
    auditionVisible: await page.getByTestId("ghost-diff-audition-btn").isVisible(),
    acceptVisible: await page.getByTestId("ghost-diff-accept-btn").isVisible(),
    badgeCount: await review.badgeCount(),
    popoverCount: await page.getByTestId("bar-review-popover").evaluate((el) => ((el as HTMLElement).hidden ? 0 : 1)),
  };
  expect(AirgapInvariantSpecification.checkRehearseZeroNodes(sample).missing).toEqual([]);
  await review.assertAirgapped();

  await page.getByRole("button", { name: "Arrange" }).click();
  await modal.openFromHeader();
  await page.getByRole("button", { name: "Rehearse" }).evaluate((el: HTMLButtonElement) => el.click());
  await expect(page.getByRole("dialog", { name: "BYO-Agent Compose Bridge" })).toBeHidden();

  await page.getByTestId("share-trigger").click();
  await page.getByTestId("share-copy-part-alto").click();
  const shareUrl = (await page.getByTestId("share-last-link").getAttribute("data-url")) ?? "";
  expect(shareUrl).toContain("#s=");
  await bootSatbEditorOffline(page, "?audio=synth", shareUrl.slice(shareUrl.indexOf("#s=")));
  await review.injectReviews(AgentE2EFixtureFactory.barReviewTestMatrix());
  await expect(page.getByTestId("agent-bridge-btn")).toBeHidden();
  await expect(page.locator(".jiwa-ghost-diff")).toHaveCount(0);
  await expect(page.getByTestId("bar-review-badge")).toHaveCount(0);
  guard.assertZeroErrors();
});
