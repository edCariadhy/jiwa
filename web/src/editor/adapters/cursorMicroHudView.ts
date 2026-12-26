import type { EditorSnapshot } from "../domain/actions";
import { ChordVoicePolicy } from "../domain/chordVoicePolicy";
import { CursorPosition, getRootTimeSignature } from "../domain/cursor";
import { EnsemblePartBadgeSpec, EnsemblePartPolicy } from "../domain/ensemblePartPolicy";
import { ExpressionBadgeSpec, ExpressionPolicy } from "../domain/expressionPolicy";
import { GraceTupletBadgeSpec } from "../domain/graceTupletPolicy";
import { RepeatVoltaBadgeSpec, RepeatVoltaPolicy } from "../domain/repeatVoltaPolicy";

/**
 * ~28px Contextual Cursor Micro-HUD Pill (Arrange posture only).
 */
export class CursorMicroHudView {
  public readonly root: HTMLElement;

  public constructor() {
    this.root = document.createElement("div");
    this.root.className = "jiwa-micro-hud";
    this.root.setAttribute("role", "status");
    this.root.hidden = true;
  }

  public render(snap: EditorSnapshot): void {
    if (snap.posture !== "arrange" || !snap.score) {
      this.root.hidden = true;
      return;
    }
    this.root.hidden = false;
    const part = EnsemblePartPolicy.resolveActivePart(snap.score, snap.cursor, snap.selection) ?? snap.score.parts[0];
    const partTokens = EnsemblePartBadgeSpec.fromPart(part).tokens();
    const ts = getRootTimeSignature(snap.score);
    const durLabel = snap.duration.label(ts);
    const voiceCount = ChordVoicePolicy.countVoicesAtCursor(snap.score, snap.cursor);
    const voiceLabel = voiceCount > 1 ? `V${snap.cursor.voiceSlot + 1}/${voiceCount}` : `V${snap.cursor.voiceSlot + 1}`;
    const selectedEv = snap.selection?.kind === "event" && snap.selection.primaryEventId
      ? CursorPosition.findEventById(snap.score, snap.selection.primaryEventId)?.event
      : null;
    const modeLabel =
      snap.chordInputMode
        ? "Chord Entry (Q)"
        : snap.substate === "ChordStack"
          ? "Chord-Stack (X)"
          : snap.substate === "Navigate"
            ? selectedEv?.kind === "chord"
              ? `Select (chord · ${selectedEv.pitches.length})`
              : `Select (${snap.selection?.kind ?? "event"})`
            : "Note Entry";
    const pedal = snap.pedalLock ? " | PedalLock" : "";
    const hudEv = ExpressionPolicy.resolveHudEvent(
      snap.score,
      snap.cursor,
      snap.selection,
      snap.lastEnteredEventId,
    );
    const exprTokens = ExpressionBadgeSpec.fromEvent(hudEv).tokens();
    const graceTupletTokens = GraceTupletBadgeSpec.fromEvent(hudEv).tokens();
    const activeMeta = RepeatVoltaPolicy.resolveActiveMeasureMeta(
      snap.score,
      snap.cursor,
      snap.selection,
    );
    const repeatVoltaTokens = RepeatVoltaBadgeSpec.fromMeasureMeta(activeMeta).tokens();
    const badgeText = [...partTokens, ...exprTokens, ...graceTupletTokens, ...repeatVoltaTokens].join(", ");
    const exprSuffix = badgeText ? ` · ${badgeText}` : "";
    this.root.textContent = `${part?.name ?? "Part"} · ${voiceLabel} · ${durLabel} · ${modeLabel}${exprSuffix}${pedal}`;
  }
}
