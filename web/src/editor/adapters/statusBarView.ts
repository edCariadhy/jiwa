import { CursorPosition, getRootTimeSignature } from "../domain/cursor";
import type { EditorSnapshot } from "../domain/editorSession";
import type { EditorMode } from "../domain/specifications";

const MODE_LABELS: Record<EditorMode, string> = {
  Booting: "LOADING",
  NoteEntry: "NOTE ENTRY",
  Navigate: "NAVIGATE",
  Playing: "PLAYING",
  Paused: "PAUSED",
};

function audioLabel(mode: EditorSnapshot["audioMode"]): string {
  if (mode === "piano") return "Piano Ready";
  if (mode === "synth-fallback") return "Synth Fallback";
  if (mode === "loading") return "Loading Audio";
  return "Audio Idle";
}

/**
 * Quiet 32px footer rendering mode, position, audio readiness, persistence badge,
 * and dedicated polite/assertive ARIA live regions.
 */
export class StatusBarView {
  private readonly modeBadge: HTMLSpanElement;
  private readonly posLabel: HTMLSpanElement;
  private readonly politeRegion: HTMLSpanElement;
  private readonly assertiveRegion: HTMLSpanElement;
  private readonly audioBadge: HTMLSpanElement;
  private readonly persistenceBadge: HTMLSpanElement;

  public constructor(private readonly root: HTMLElement) {
    this.root.className = "jiwa-statusbar";

    const left = document.createElement("div");
    left.className = "jiwa-status-left";
    this.modeBadge = document.createElement("span");
    this.modeBadge.className = "jiwa-mode-badge";
    this.modeBadge.setAttribute("data-testid", "mode-badge");

    this.posLabel = document.createElement("span");
    this.posLabel.setAttribute("data-testid", "position-readout");

    this.politeRegion = document.createElement("span");
    this.politeRegion.setAttribute("role", "status");
    this.politeRegion.setAttribute("aria-live", "polite");
    this.politeRegion.setAttribute("data-testid", "status-polite");

    this.assertiveRegion = document.createElement("span");
    this.assertiveRegion.className = "jiwa-status-assertive";
    this.assertiveRegion.setAttribute("role", "alert");
    this.assertiveRegion.setAttribute("aria-live", "assertive");
    this.assertiveRegion.setAttribute("data-testid", "status-assertive");

    left.append(this.modeBadge, this.posLabel, this.politeRegion, this.assertiveRegion);

    const right = document.createElement("div");
    right.className = "jiwa-status-right";
    this.audioBadge = document.createElement("span");
    this.audioBadge.setAttribute("data-testid", "audio-badge");

    this.persistenceBadge = document.createElement("span");
    this.persistenceBadge.setAttribute("data-testid", "persistence-badge");

    right.append(this.audioBadge, this.persistenceBadge);
    this.root.replaceChildren(left, right);
  }

  public render(snapshot: EditorSnapshot): void {
    this.modeBadge.textContent = MODE_LABELS[snapshot.mode];
    this.modeBadge.setAttribute("data-mode", snapshot.mode);

    if (snapshot.score) {
      const ts = getRootTimeSignature(snapshot.score);
      const durLabel = snapshot.durationSelection.label(ts);
      const posText = this.describePosition(snapshot);
      this.posLabel.textContent = `${posText} · Dur ${durLabel}`;
    } else {
      this.posLabel.textContent = "Booting…";
    }

    const assertiveMsg =
      snapshot.overflowFeedback?.message ?? snapshot.importError?.message ?? "";
    this.assertiveRegion.textContent = assertiveMsg;
    this.politeRegion.textContent = assertiveMsg ? "" : snapshot.statusMessage;

    this.audioBadge.textContent = audioLabel(snapshot.audioMode);
    this.persistenceBadge.textContent = snapshot.persistenceBadge;
  }

  private describePosition(snapshot: EditorSnapshot): string {
    if (!snapshot.score) return "Bar 1";
    if (snapshot.mode === "NoteEntry") {
      if (snapshot.cursor.isGhostEnd()) return "End (+)";
      const loc = snapshot.cursor.resolveEventAt(snapshot.score);
      return loc ? `Bar ${loc.measureIndex + 1} · ${loc.offset.toDisplayString()}` : "Bar 1";
    }
    const targetId =
      snapshot.mode === "Playing" || snapshot.mode === "Paused"
        ? snapshot.activePlayheadFrame?.activeEventId
        : snapshot.selectedEventId;
    if (targetId) {
      const loc = CursorPosition.findEventById(snapshot.score, targetId);
      if (loc) return `Bar ${loc.measureIndex + 1} · ${loc.offset.toDisplayString()}`;
    }
    return `Bar 1`;
  }
}
