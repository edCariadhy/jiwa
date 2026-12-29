import type { LintDiagnostic, RulePackSummary, ScoreDTO } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "./actions";
import { CursorPosition } from "./cursor";
import type { EditorEffect } from "./effects";
import { GraceTupletPolicy } from "./graceTupletPolicy";
import { Selection2D } from "./selection2d";
import { BaseSpec } from "./specifications";

export const DEFAULT_BUILTIN_RULE_PACKS: readonly RulePackSummary[] = [
  { id: "choral", name: "Choral (SATB)", builtIn: true },
  { id: "strings", name: "Strings", builtIn: true },
  { id: "keyboard", name: "Keyboard", builtIn: true },
  { id: "none", name: "None (Off)", builtIn: true },
];

export type RulePackAction = Extract<
  EditorAction,
  | { type: "HydrateRulePacks" }
  | { type: "SelectRulePack" }
  | { type: "OpenCustomRulePackDrawer" }
  | { type: "UpdateCustomRulePackDraft" }
  | { type: "ApplyCustomRulePackJson" }
  | { type: "CancelCustomRulePack" }
  | { type: "RulePackApplied" }
  | { type: "RulePackFailed" }
  | { type: "JumpToDiagnostic" }
>;

export interface RulePackTransition {
  readonly state: EditorSnapshot;
  readonly effects: readonly EditorEffect[];
}

export class RulePackCatalogVO {
  private constructor(private readonly items: readonly RulePackSummary[]) {}

  public static fromPacks(packs: readonly RulePackSummary[]): RulePackCatalogVO {
    const cleaned = packs.filter((p) => p.id.length > 0 && p.name.length > 0);
    return new RulePackCatalogVO(cleaned.length > 0 ? [...cleaned] : [...DEFAULT_BUILTIN_RULE_PACKS]);
  }

  public packs(): readonly RulePackSummary[] { return this.items; }
  public findById(id: string): RulePackSummary | undefined { return this.items.find((p) => p.id === id); }
  public defaultActive(): RulePackSummary { return this.findById("choral") ?? this.items[0]!; }
  public resolveActive(current: RulePackSummary): RulePackSummary {
    return current.builtIn ? (this.findById(current.id) ?? this.defaultActive()) : current;
  }
}

export class CanInteractWithLinterRailSpec extends BaseSpec<Pick<EditorSnapshot, "posture" | "score">> {
  public isSatisfiedBy(ctx: Pick<EditorSnapshot, "posture" | "score">): boolean {
    return ctx.posture === "arrange" && ctx.score !== null;
  }
}

export class RulePackPolicy {
  private static readonly canInteractSpec = new CanInteractWithLinterRailSpec();

  public static initialSnapshotFields(): Pick<
    EditorSnapshot,
    "availableRulePacks" | "activeRulePack" | "rulePackCustomOpen" | "rulePackCustomDraft" | "rulePackError"
  > {
    const catalog = RulePackCatalogVO.fromPacks(DEFAULT_BUILTIN_RULE_PACKS);
    return {
      availableRulePacks: catalog.packs(),
      activeRulePack: catalog.defaultActive(),
      rulePackCustomOpen: false,
      rulePackCustomDraft: "",
      rulePackError: null,
    };
  }

  public static applyAction(action: RulePackAction, snap: EditorSnapshot): RulePackTransition {
    if (action.type === "HydrateRulePacks") {
      const catalog = RulePackCatalogVO.fromPacks(action.packs);
      return {
        state: { ...snap, availableRulePacks: catalog.packs(), activeRulePack: catalog.resolveActive(snap.activeRulePack) },
        effects: [],
      };
    }
    if (action.type === "RulePackApplied") {
      return {
        state: {
          ...snap,
          activeRulePack: action.activePack,
          diagnostics: action.diagnostics,
          rulePackCustomOpen: false,
          rulePackError: null,
        },
        effects: [
          { type: "RenderOverlay" },
          { type: "AnnouncePolite", message: RulePackPolicy.formatAppliedAnnouncement(action.activePack, action.diagnostics) },
        ],
      };
    }
    if (action.type === "RulePackFailed") {
      return {
        state: {
          ...snap,
          activeRulePack: action.activePack ?? snap.activeRulePack,
          diagnostics: action.diagnostics ?? snap.diagnostics,
          rulePackError: action.error.message,
        },
        effects: [{ type: "AnnounceAssertive", message: action.error.message }],
      };
    }
    if (!RulePackPolicy.canInteractSpec.isSatisfiedBy(snap)) {
      return { state: snap, effects: [] };
    }
    switch (action.type) {
      case "SelectRulePack":
        return {
          state: { ...snap, rulePackCustomOpen: false, rulePackError: null },
          effects: [{ type: "ApplyRulePack", request: { packId: action.packId } }],
        };
      case "OpenCustomRulePackDrawer":
        return { state: { ...snap, rulePackCustomOpen: true, rulePackError: null }, effects: [] };
      case "UpdateCustomRulePackDraft":
        return { state: { ...snap, rulePackCustomDraft: action.draft, rulePackError: null }, effects: [] };
      case "ApplyCustomRulePackJson": {
        const draft = action.draft ?? snap.rulePackCustomDraft;
        return {
          state: { ...snap, rulePackCustomDraft: draft, rulePackError: null },
          effects: [{ type: "ApplyRulePack", request: { customJson: draft } }],
        };
      }
      case "CancelCustomRulePack":
        return { state: { ...snap, rulePackCustomOpen: false, rulePackError: null }, effects: [] };
      case "JumpToDiagnostic":
        return RulePackPolicy.buildJumpTransition(snap.score!, action.eventId, snap);
    }
  }

  public static buildJumpTransition(score: ScoreDTO, eventId: string, snap: EditorSnapshot): RulePackTransition {
    const loc = CursorPosition.findEventById(score, eventId);
    if (!loc) return { state: snap, effects: [] };
    return {
      state: {
        ...snap,
        substate: "Navigate",
        chordStack: null,
        chordInputMode: false,
        cursor: GraceTupletPolicy.slotForEvent(loc),
        selection: Selection2D.single(score, eventId),
      },
      effects: [
        { type: "RenderOverlay" },
        { type: "ScrollEventIntoView", eventId },
        { type: "FocusCanvas" },
      ],
    };
  }

  public static formatAppliedAnnouncement(activePack: RulePackSummary, diagnostics: readonly LintDiagnostic[]): string {
    const count = diagnostics.length;
    return `Rule pack ${activePack.name} active (${count} diagnostic${count === 1 ? "" : "s"}).`;
  }
}
