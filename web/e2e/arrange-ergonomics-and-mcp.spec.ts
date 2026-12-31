import { expect, test, type Locator, type Page } from "@playwright/test";
import { bootSatbEditorOffline } from "./helpers/offlineHarness";

interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const BYOK_PRESET_EXPECTATIONS = [
  ["gemini", "gemini", "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent", "gemini-2.5-flash"],
  ["openai", "openai-compatible", "https://api.openai.com/v1/chat/completions", "gpt-4o-mini"],
  ["anthropic", "anthropic", "https://api.anthropic.com/v1/messages", "claude-sonnet-4-20250514"],
  ["custom", "openai-compatible", "", ""],
] as const;

const MCP_CLIENT_EXPECTATIONS = [
  ["antigravity", "~/.gemini/config/mcp_config.json"],
  ["claude", "claude_desktop_config.json"],
  ["cursor", "~/.cursor/mcp.json"],
] as const;

const CANONICAL_MCP_TOOLS = [
  "validate_score",
  "lint_score",
  "dispatch_commands",
  "compile_playback",
  "encode_rehearsal_link",
  "import_musicxml",
  "export_musicxml",
] as const;

const STARTER_CHIPS = [
  ["agent-starter-chip-divisi", "Split Soprano into S1/S2 divisi"],
  ["agent-starter-chip-lint", "Fix choral lint warnings"],
  ["agent-starter-chip-transpose", "Transpose down a major second"],
] as const;

async function openAbideWithMeDemo(page: Page): Promise<number> {
  await page.getByRole("button", { name: "Abide With Me (Demo)" }).click();
  await expect(page.locator(".jiwa-sheet")).toBeVisible();
  await expect(page.getByTestId("score-header-title")).toBeVisible();
  await expect(page.getByTestId("score-header-title")).toHaveText("Abide With Me");
  const notes = page.locator(".jiwa-page svg g.note");
  await expect(notes.first()).toBeVisible();
  const count = await notes.count();
  expect(count).toBeGreaterThan(20);
  return count;
}

async function requireBox(locator: Locator, label: string): Promise<Rect> {
  await expect(locator, `${label} should be visible`).toBeVisible();
  const box = await locator.boundingBox();
  expect(box, `${label} should have a bounding box`).not.toBeNull();
  expect(box!.width, `${label} width should be > 0`).toBeGreaterThan(0);
  expect(box!.height, `${label} height should be > 0`).toBeGreaterThan(0);
  return box!;
}

function boxesOverlap(a: Rect, b: Rect, tolerancePx = 1): boolean {
  const horiz = a.x + a.width > b.x + tolerancePx && b.x + b.width > a.x + tolerancePx;
  const vert = a.y + a.height > b.y + tolerancePx && b.y + b.height > a.y + tolerancePx;
  return horiz && vert;
}

async function assertRehearseAirgap(page: Page): Promise<void> {
  await expect(page.locator(".jiwa-rehearse-dock")).toBeVisible();
  const leftDock = page.getByTestId("arrange-left-dock");
  await expect(leftDock).toBeHidden();
  expect(await leftDock.evaluate((el) => el.children.length)).toBe(0);
  await expect(page.getByTestId("arrange-right-inspector")).toBeHidden();
  const linterRail = page.locator(".jiwa-linter-rail");
  await expect(linterRail).toBeHidden();
  expect(await linterRail.evaluate((el) => el.children.length)).toBe(0);
  await expect(page.getByTestId("agent-bridge-btn")).toBeHidden();
  await expect(page.getByTestId("agent-modal")).toBeHidden();
}

test("check:e2e-divisi-parts-and-grouped-palettes — divisi split, staff catalog, notation accordions, and inspector tabs", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const guard = await bootSatbEditorOffline(page, "?audio=synth");
  const baselineNotes = await openAbideWithMeDemo(page);

  await expect(page.getByTestId("arrange-left-dock")).toBeVisible();
  const partRows = page.getByTestId("part-row");
  const partNames = partRows.locator('[data-testid="part-select-btn"]');
  await expect(partNames).toHaveText(["Soprano", "Alto", "Tenor", "Bass"]);

  await partRows.first().getByTestId("part-split-divisi-btn").click();
  await expect(partRows).toHaveCount(5);
  await expect(partNames).toHaveText(["Soprano", "Soprano 2", "Alto", "Tenor", "Bass"]);
  await expect.poll(() => page.locator(".jiwa-page svg g.note").count()).toBeGreaterThanOrEqual(baselineNotes);

  await page.getByRole("button", { name: "+ Add Staff" }).click();
  const picker = page.getByTestId("add-part-picker");
  await expect(picker).toBeVisible();
  for (const heading of ["Choir", "Keyboard", "Strings & Winds"]) {
    await expect(picker.locator(".jiwa-add-part-group-title", { hasText: heading })).toBeVisible();
  }
  await picker.locator('button[data-template-id="violin"]').click();
  await expect(partRows).toHaveCount(6);
  await expect(partNames).toHaveText(["Soprano", "Soprano 2", "Alto", "Tenor", "Bass", "Violin"]);
  await expect(picker).toBeHidden();

  const notationTab = page.getByTestId("dock-tab-notation");
  await notationTab.click();
  await expect(notationTab).toHaveAttribute("aria-selected", "true");
  const palette = page.getByTestId("notation-palette");
  await expect(palette).toBeVisible();
  for (const groupId of ["notes-rhythm", "voices-chords", "expression-lyrics", "bars-repeats"]) {
    await expect(palette.locator(`[data-group-id="${groupId}"]`)).toBeVisible();
  }
  for (const toolId of ["dur-3", "dotted", "chord-mode"]) {
    const tool = palette.locator(`[data-tool-id="${toolId}"]`);
    await tool.click();
    await expect(tool).toHaveAttribute("aria-pressed", "true");
  }

  const inspector = page.getByTestId("arrange-right-inspector");
  const rulesTab = page.getByTestId("inspector-tab-rules");
  const soundTab = page.getByTestId("inspector-tab-sound");
  await expect(inspector).toBeVisible();
  await expect(rulesTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("rule-pack-select")).toBeVisible();

  await soundTab.click();
  await expect(soundTab).toHaveAttribute("aria-selected", "true");
  await expect(inspector.getByTestId("timbre-panel")).toBeVisible();

  await rulesTab.click();
  await expect(rulesTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("rule-pack-select")).toBeVisible();
  guard.assertZeroErrors();
});

test("check:e2e-agent-studio-byok-and-mcp-onboarding — Agent Studio 2-tab BYOK presets and live WASM MCP self-test", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const guard = await bootSatbEditorOffline(page, "?audio=synth");
  await openAbideWithMeDemo(page);

  await page.getByTestId("agent-bridge-btn").click();
  const modal = page.getByTestId("agent-modal");
  await expect(modal).toBeVisible();
  await expect(page.getByTestId("agent-tab-byok")).toHaveAttribute("aria-selected", "true");

  for (const legacyId of ["agent-copy-prompt-btn", "agent-prompt-preview", "agent-reply-input", "agent-apply-btn"]) {
    await expect(page.getByTestId(legacyId)).toHaveCount(0);
  }

  const instructionInput = page.getByTestId("agent-instruction-input");
  for (const [chipId, prompt] of STARTER_CHIPS) {
    await page.getByTestId(chipId).click();
    await expect(instructionInput).toHaveValue(prompt);
  }

  const presetSel = page.getByTestId("agent-byok-preset");
  for (const [preset, protocol, endpoint, model] of BYOK_PRESET_EXPECTATIONS) {
    await presetSel.selectOption(preset);
    await expect(page.getByTestId("agent-byok-protocol")).toHaveValue(protocol);
    await expect(page.getByTestId("agent-byok-endpoint")).toHaveValue(endpoint);
    await expect(page.getByTestId("agent-byok-model")).toHaveValue(model);
  }

  const mcpTab = page.getByTestId("agent-tab-mcp");
  await mcpTab.click();
  await expect(mcpTab).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("agent-panel-mcp")).toBeVisible();
  await expect(page.getByTestId("agent-panel-byok")).toBeHidden();

  await page.locator(".jiwa-agent-details > summary").click();
  const installCmd = page.getByTestId("agent-mcp-install-cmd");
  const configPath = page.getByTestId("agent-mcp-config-path");
  for (const [client, expectedPath] of MCP_CLIENT_EXPECTATIONS) {
    await page.getByTestId(`agent-mcp-client-${client}`).click();
    await expect(installCmd).toContainText("install-jiwa-cli.sh");
    await expect(installCmd).toContainText(`--configure-mcp ${client}`);
    await expect(configPath).toBeVisible();
    await expect(configPath).toContainText(expectedPath);
  }

  const configJson = page.getByTestId("agent-mcp-config-json");
  await expect(configJson).toContainText('"mcpServers"');
  await expect(configJson).toContainText("jiwa-cli");
  await expect(page.getByTestId("agent-mcp-starter-prompt")).toContainText("#s=1");

  await page.getByTestId("agent-mcp-selftest-btn").click();
  await expect(page.getByTestId("agent-mcp-selftest-status")).toContainText("7 tools ready.");
  const toolItems = page.getByTestId("agent-mcp-selftest-tools").locator("li");
  await expect(toolItems).toHaveCount(7);
  await expect(toolItems).toContainText([...CANONICAL_MCP_TOOLS]);

  await page.keyboard.press("Escape");
  await expect(modal).toBeHidden();
  guard.assertZeroErrors();
});

test("check:e2e-spacing-rhythm-and-rehearse-airgap — 1440x900 4-zone non-overlap and desktop/mobile Rehearse airgap", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const guard = await bootSatbEditorOffline(page, "?audio=synth");
  await openAbideWithMeDemo(page);

  const headerBox = await requireBox(page.locator(".jiwa-header"), "header");
  expect(headerBox.height).toBeLessThanOrEqual(40);
  expect(await page.locator(".jiwa-header-control").count()).toBeLessThanOrEqual(6);

  const leftDockBox = await requireBox(page.getByTestId("arrange-left-dock"), "leftDock");
  const workspaceEl = page.locator(".jiwa-workspace");
  const workspaceBox = await requireBox(workspaceEl, "workspace");
  const rightInspectorBox = await requireBox(page.getByTestId("arrange-right-inspector"), "rightInspector");
  const sheetBox = await requireBox(page.locator(".jiwa-sheet"), "sheet");

  const zones: readonly (readonly [string, Rect])[] = [
    ["header", headerBox],
    ["leftDock", leftDockBox],
    ["workspace", workspaceBox],
    ["rightInspector", rightInspectorBox],
  ];
  for (let i = 0; i < zones.length; i += 1) {
    for (let j = i + 1; j < zones.length; j += 1) {
      expect(boxesOverlap(zones[i]![1], zones[j]![1], 1), `${zones[i]![0]} overlaps ${zones[j]![0]}`).toBe(false);
    }
  }
  expect(leftDockBox.x + leftDockBox.width).toBeLessThanOrEqual(workspaceBox.x + 1);
  expect(workspaceBox.x + workspaceBox.width).toBeLessThanOrEqual(rightInspectorBox.x + 1);
  expect(headerBox.y + headerBox.height).toBeLessThanOrEqual(Math.min(leftDockBox.y, workspaceBox.y, rightInspectorBox.y) + 1);

  const overflowX = await workspaceEl.evaluate((el) => getComputedStyle(el).overflowX);
  expect(["auto", "scroll", "hidden"]).toContain(overflowX);
  expect(sheetBox.x).toBeGreaterThanOrEqual(workspaceBox.x - 1);

  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("\\");
  await assertRehearseAirgap(page);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?audio=synth");
  await page.locator(".jiwa-header").waitFor({ state: "visible", timeout: 15_000 });
  await openAbideWithMeDemo(page);
  await page.locator(".jiwa-sheet").focus();
  await page.keyboard.press("\\");
  const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(mobileOverflow).toBeLessThanOrEqual(1);
  await assertRehearseAirgap(page);
  guard.assertZeroErrors();
});
