import type { EditorAction, EditorSnapshot } from "../domain/actions";

export interface RehearseDockCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly onUnlockAudio?: () => void;
}

/**
 * Desktop + Mobile (390x844) Rehearsal Dock: Part Pills, Loop Bracket, Tempo Trainer, 140x80px 2D Stage.
 */
export class RehearseDockView {
  public readonly root: HTMLElement;
  private readonly pillsRow: HTMLDivElement;
  private readonly loopBtn: HTMLButtonElement;
  private readonly tempoRow: HTMLDivElement;
  private readonly rateBadge: HTMLSpanElement;
  private readonly stageEl: HTMLDivElement;
  private readonly cb: RehearseDockCallbacks;
  private draggingPartId: string | null = null;

  public constructor(cb: RehearseDockCallbacks) {
    this.cb = cb;
    this.root = document.createElement("section");
    this.root.className = "jiwa-rehearse-dock";
    this.root.setAttribute("aria-label", "Rehearsal Dock");
    this.root.hidden = true;

    this.pillsRow = document.createElement("div");
    this.pillsRow.style.display = "flex";
    this.pillsRow.style.gap = "4px";
    this.pillsRow.style.alignItems = "center";

    this.loopBtn = document.createElement("button");
    this.loopBtn.type = "button";
    this.loopBtn.className = "jiwa-btn jiwa-mobile-tap";
    this.loopBtn.textContent = "Loop: Off";
    this.loopBtn.addEventListener("click", () => {
      this.cb.onUnlockAudio?.();
      this.cb.dispatch({ type: "SetLoopBracket", loop: null });
    });

    this.tempoRow = document.createElement("div");
    this.tempoRow.style.display = "flex";
    this.tempoRow.style.gap = "4px";
    this.tempoRow.style.alignItems = "center";

    for (const pct of [75, 90, 100] as const) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "jiwa-btn jiwa-mobile-tap";
      b.dataset.rateBps = String(pct * 100);
      b.textContent = `${pct}%`;
      b.addEventListener("click", () => {
        this.cb.onUnlockAudio?.();
        this.cb.dispatch({ type: "SetTempoTrainerRate", rateBps: pct * 100 });
      });
      this.tempoRow.appendChild(b);
    }

    const rampBtn = document.createElement("button");
    rampBtn.type = "button";
    rampBtn.className = "jiwa-btn jiwa-mobile-tap";
    rampBtn.dataset.rampToggle = "true";
    rampBtn.textContent = "+5%/loop";
    rampBtn.addEventListener("click", () => {
      this.cb.onUnlockAudio?.();
      this.cb.dispatch({ type: "ToggleTempoTrainerRamp" });
    });

    this.rateBadge = document.createElement("span");
    this.rateBadge.className = "jiwa-rate-badge";
    this.rateBadge.textContent = "100%";
    this.tempoRow.append(rampBtn, this.rateBadge);

    this.stageEl = document.createElement("div");
    this.stageEl.className = "jiwa-stage-2d";
    this.stageEl.setAttribute("aria-label", "2D Acoustic Choir Stage");
    this.stageEl.style.width = "140px";
    this.stageEl.style.height = "80px";

    this.stageEl.addEventListener("pointermove", (ev) => {
      if (!this.draggingPartId) return;
      this.emitStageMove(this.draggingPartId, ev.clientX, ev.clientY);
    });
    const endDrag = () => {
      this.draggingPartId = null;
    };
    this.stageEl.addEventListener("pointerup", endDrag);
    this.stageEl.addEventListener("pointercancel", endDrag);

    this.root.append(this.pillsRow, this.loopBtn, this.tempoRow, this.stageEl);
  }

  public render(snap: EditorSnapshot): void {
    const visible = snap.posture === "rehearse" && snap.score !== null;
    this.root.hidden = !visible;
    if (!visible || !snap.score) return;

    const mix = snap.rehearsal.mixState;
    this.pillsRow.replaceChildren();

    const allBtn = document.createElement("button");
    allBtn.type = "button";
    allBtn.className = "jiwa-btn jiwa-mobile-tap";
    allBtn.textContent = "All";
    allBtn.setAttribute("aria-pressed", String(mix.mode === "full"));
    allBtn.addEventListener("click", () => {
      this.cb.onUnlockAudio?.();
      this.cb.dispatch({ type: "SetFullMix" });
    });
    this.pillsRow.appendChild(allBtn);

    for (const part of snap.score.parts) {
      const isFocused = mix.focusedPartId === part.partId;
      const isSpotlightOrSolo = isFocused && (mix.mode === "spotlight" || mix.mode === "hard-solo");
      const isMissing = isFocused && mix.mode === "missing-one";

      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "jiwa-btn jiwa-mobile-tap";
      pill.dataset.partId = part.partId;
      pill.textContent = part.shortName;
      pill.setAttribute("aria-pressed", String(isSpotlightOrSolo));
      pill.addEventListener("click", (ev) => {
        this.cb.onUnlockAudio?.();
        this.cb.dispatch(
          ev.shiftKey
            ? { type: "SetHardSolo", partId: part.partId }
            : { type: "SetSpotlight", partId: part.partId },
        );
      });

      const muteBtn = document.createElement("button");
      muteBtn.type = "button";
      muteBtn.className = "jiwa-btn jiwa-mobile-tap";
      muteBtn.textContent = "M";
      muteBtn.setAttribute("aria-label", `Mute ${part.name}`);
      muteBtn.setAttribute("aria-pressed", String(isMissing));
      muteBtn.addEventListener("click", () => {
        this.cb.onUnlockAudio?.();
        this.cb.dispatch({ type: "ToggleMissingOne", partId: part.partId });
      });

      this.pillsRow.append(pill, muteBtn);
    }

    const loop = snap.rehearsal.loopBracket;
    this.loopBtn.textContent = loop
      ? `Loop ${loop.startMeasureIndex + 1}..${loop.endMeasureIndex + 1}`
      : "Loop: Off";

    const tt = snap.rehearsal.tempoTrainer;
    this.rateBadge.textContent = `${Math.round(tt.rateBps / 100)}%`;
    for (const b of Array.from(this.tempoRow.querySelectorAll("button[data-rate-bps]"))) {
      b.setAttribute("aria-pressed", String(Number((b as HTMLElement).dataset.rateBps) === tt.rateBps));
    }
    const rampBtn = this.tempoRow.querySelector("button[data-ramp-toggle]");
    rampBtn?.setAttribute("aria-pressed", String(tt.rampStepBps > 0));

    this.stageEl.replaceChildren();
    for (const part of snap.score.parts) {
      const pos = snap.rehearsal.stagePositions.get(part.partId) ?? { x: 0.5, y: 0.5 };
      const node = document.createElement("div");
      node.className = "jiwa-stage-node";
      node.dataset.partId = part.partId;
      node.textContent = part.shortName;
      node.style.left = `${Math.round(pos.x * 100)}%`;
      node.style.top = `${Math.round(pos.y * 100)}%`;
      node.addEventListener("pointerdown", (ev) => {
        this.draggingPartId = part.partId;
        this.emitStageMove(part.partId, ev.clientX, ev.clientY);
      });
      this.stageEl.appendChild(node);
    }
  }

  private emitStageMove(partId: string, clientX: number, clientY: number): void {
    const rect = this.stageEl.getBoundingClientRect();
    const w = rect.width || 140;
    const h = rect.height || 80;
    const x = Math.max(0, Math.min(1, (clientX - rect.left) / w));
    const y = Math.max(0, Math.min(1, (clientY - rect.top) / h));
    this.cb.dispatch({ type: "SetStagePosition", partId, position: { x, y } });
  }
}
