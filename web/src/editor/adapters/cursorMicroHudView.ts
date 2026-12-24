import type { EditorSnapshot } from "../domain/actions";
import { getRootTimeSignature } from "../domain/cursor";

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
    const part = snap.score.parts.find((p) => p.partId === snap.cursor.partId) ?? snap.score.parts[0];
    const ts = getRootTimeSignature(snap.score);
    const durLabel = snap.duration.label(ts);
    const modeLabel =
      snap.substate === "ChordStack"
        ? "Chord-Stack (X)"
        : snap.substate === "Navigate"
          ? `Select (${snap.selection?.kind ?? "event"})`
          : "Note Entry";
    const pedal = snap.pedalLock ? " | PedalLock" : "";
    this.root.textContent = `${part?.name ?? "Part"} · V${snap.cursor.voiceSlot + 1} · ${durLabel} · ${modeLabel}${pedal}`;
  }
}
