import type { LoopBracket, PartDTO, StagePosition } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "../domain/actions";

export interface RehearseDockCallbacks {
  readonly dispatch: (action: EditorAction) => void;
  readonly onUnlockAudio?: () => void;
}

export interface StageRectLike {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export interface LoopStepperButtonState {
  readonly startDecDisabled: boolean;
  readonly startIncDisabled: boolean;
  readonly endDecDisabled: boolean;
  readonly endIncDisabled: boolean;
  readonly clearDisabled: boolean;
}

/**
 * Pure coordinate normalizer shared by desktop inline stage and mobile popover stage drags.
 */
export function normalizeStagePointer(
  clientX: number,
  clientY: number,
  rect: StageRectLike,
): StagePosition {
  const w = rect.width || 140;
  const h = rect.height || 80;
  const x = Math.max(0, Math.min(1, (clientX - rect.left) / w));
  const y = Math.max(0, Math.min(1, (clientY - rect.top) / h));
  return { x, y };
}

/**
 * Pure presentation Value Object projecting EditorSnapshot into dock, chromatic accent,
 * loop stepper, and popover state. Zero DOM dependencies.
 */
export class RehearseDockViewModel {
  public readonly visible: boolean;
  public readonly activeVoice: string;
  public readonly parts: readonly PartDTO[];
  public readonly measureCount: number;
  public readonly loopActive: boolean;
  public readonly startBar: number;
  public readonly endBar: number;
  public readonly loopTriggerText: string;
  public readonly repBadgeText: string;
  public readonly loopPopoverOpen: boolean;
  public readonly mobileStageOpen: boolean;
  public readonly directorNotesCount: number;
  public readonly directorNotesVisible: boolean;

  private constructor(params: {
    readonly visible: boolean;
    readonly activeVoice: string;
    readonly parts: readonly PartDTO[];
    readonly measureCount: number;
    readonly loopActive: boolean;
    readonly startBar: number;
    readonly endBar: number;
    readonly loopTriggerText: string;
    readonly repBadgeText: string;
    readonly loopPopoverOpen: boolean;
    readonly mobileStageOpen: boolean;
    readonly directorNotesCount: number;
    readonly directorNotesVisible: boolean;
  }) {
    this.visible = params.visible;
    this.activeVoice = params.activeVoice;
    this.parts = params.parts;
    this.measureCount = params.measureCount;
    this.loopActive = params.loopActive;
    this.startBar = params.startBar;
    this.endBar = params.endBar;
    this.loopTriggerText = params.loopTriggerText;
    this.repBadgeText = params.repBadgeText;
    this.loopPopoverOpen = params.loopPopoverOpen;
    this.mobileStageOpen = params.mobileStageOpen;
    this.directorNotesCount = params.directorNotesCount;
    this.directorNotesVisible = params.directorNotesVisible;
  }

  public static fromSnapshot(snap: EditorSnapshot): RehearseDockViewModel {
    const score = snap.score;
    const parts = score?.parts ?? [];
    const measureCount = score?.measureMap.length ?? 0;
    const mix = snap.rehearsal.mixState;
    const focusedPart =
      (mix.mode === "spotlight" || mix.mode === "hard-solo") && mix.focusedPartId
        ? parts.find((p) => p.partId === mix.focusedPartId)
        : undefined;
    const activeVoice = focusedPart ? focusedPart.role : "all";

    const loop = snap.rehearsal.loopBracket;
    const loopActive = loop !== null && measureCount > 0;
    let startBar = measureCount > 0 ? 1 : 0;
    let endBar = measureCount;
    if (loopActive && loop) {
      startBar = Math.max(1, Math.min(measureCount, loop.startMeasureIndex + 1));
      endBar = Math.max(startBar, Math.min(measureCount, loop.endMeasureIndex + 1));
    }

    return new RehearseDockViewModel({
      visible: snap.posture === "rehearse" && score !== null,
      activeVoice,
      parts,
      measureCount,
      loopActive,
      startBar,
      endBar,
      loopTriggerText: loopActive ? `Loop ${startBar}..${endBar}` : "Loop: Off",
      repBadgeText: `×${Math.max(1, snap.loopRepCount)}`,
      loopPopoverOpen: snap.activePopover === "loop-stepper",
      mobileStageOpen: snap.activePopover === "mobile-stage",
      directorNotesCount: score?.directorNotes?.length ?? 0,
      directorNotesVisible: snap.directorNotesVisibleInRehearse,
    });
  }

  public directorNotesLabel(): string {
    return this.directorNotesCount > 0 ? `Notes (${this.directorNotesCount})` : "Notes";
  }

  public directorNotesAriaLabel(): string {
    return this.directorNotesVisible ? "Hide director notes" : "Show director notes";
  }

  public partSignature(): string {
    return this.parts.map((p) => `${p.partId}:${p.shortName}:${p.role}`).join("|");
  }

  public stepLoopBounds(edge: "start" | "end", delta: -1 | 1): LoopBracket | null {
    if (this.measureCount <= 0) return null;
    let nextStart = this.loopActive ? this.startBar : 1;
    let nextEnd = this.loopActive ? this.endBar : this.measureCount;
    if (edge === "start") {
      nextStart = Math.max(1, Math.min(nextEnd, nextStart + delta));
    } else {
      nextEnd = Math.max(nextStart, Math.min(this.measureCount, nextEnd + delta));
    }
    return { startMeasureIndex: nextStart - 1, endMeasureIndex: nextEnd - 1 };
  }

  public boundButtonState(): LoopStepperButtonState {
    if (this.measureCount <= 0) {
      return {
        startDecDisabled: true,
        startIncDisabled: true,
        endDecDisabled: true,
        endIncDisabled: true,
        clearDisabled: true,
      };
    }
    if (!this.loopActive) {
      return {
        startDecDisabled: false,
        startIncDisabled: false,
        endDecDisabled: false,
        endIncDisabled: false,
        clearDisabled: true,
      };
    }
    return {
      startDecDisabled: this.startBar <= 1,
      startIncDisabled: this.startBar >= this.endBar,
      endDecDisabled: this.endBar <= this.startBar,
      endIncDisabled: this.endBar >= this.measureCount,
      clearDisabled: false,
    };
  }
}

interface PartPillControl {
  readonly pill: HTMLButtonElement;
  readonly muteBtn: HTMLButtonElement;
}

/**
 * Desktop + Mobile (390x844) Chromatic Rehearsal Dock:
 * Part Pills (zero-teardown partSig reconciliation), Loop Range Stepper + persistent Rep Badge,
 * Tempo Trainer, inline desktop 2D Stage, and Mobile 2D Stage Popover.
 */
export class RehearseDockView {
  public readonly root: HTMLElement;
  private readonly cb: RehearseDockCallbacks;
  private readonly pillsRow: HTMLDivElement;
  private readonly allBtn: HTMLButtonElement;
  private readonly loopGroup: HTMLDivElement;
  private readonly loopBtn: HTMLButtonElement;
  private readonly loopRepBadge: HTMLSpanElement;
  private readonly tempoRow: HTMLDivElement;
  private readonly tempoButtons: HTMLButtonElement[] = [];
  private readonly rampBtn: HTMLButtonElement;
  private readonly rateBadge: HTMLSpanElement;
  private readonly directorNotesToggleBtn: HTMLButtonElement;
  private readonly mobileStageToggle: HTMLButtonElement;
  private readonly stageEl: HTMLDivElement;
  private readonly loopPopover: HTMLDivElement;
  private readonly loopStartDec: HTMLButtonElement;
  private readonly loopStartVal: HTMLSpanElement;
  private readonly loopStartInc: HTMLButtonElement;
  private readonly loopEndDec: HTMLButtonElement;
  private readonly loopEndVal: HTMLSpanElement;
  private readonly loopEndInc: HTMLButtonElement;
  private readonly loopClearBtn: HTMLButtonElement;
  private readonly mobileStagePopover: HTMLDivElement;
  private readonly mobileStageEl: HTMLDivElement;

  private readonly partControls = new Map<string, PartPillControl>();
  private readonly desktopStageNodes = new Map<string, HTMLDivElement>();
  private readonly mobileStageNodes = new Map<string, HTMLDivElement>();
  private lastPartSig = "";
  private lastSnapshot: EditorSnapshot | null = null;
  private draggingTarget: { partId: string; stageEl: HTMLDivElement } | null = null;

  public constructor(cb: RehearseDockCallbacks) {
    this.cb = cb;
    this.root = document.createElement("section");
    this.root.className = "jiwa-rehearse-dock";
    this.root.setAttribute("aria-label", "Rehearsal Dock");
    this.root.dataset.activeVoice = "all";
    this.root.hidden = true;

    this.pillsRow = document.createElement("div");
    this.pillsRow.className = "jiwa-rehearse-pills";
    this.allBtn = this.makeDockButton("All", () => {
      this.cb.onUnlockAudio?.();
      this.cb.dispatch({ type: "SetFullMix" });
    });

    this.loopGroup = document.createElement("div");
    this.loopGroup.className = "jiwa-rehearse-loop";
    this.loopBtn = this.makeDockButton("Loop: Off", () => {
      this.cb.onUnlockAudio?.();
      this.cb.dispatch({ type: "ToggleActivePopover", popover: "loop-stepper" });
    });
    this.loopBtn.dataset.testid = "loop-popover-trigger";
    this.loopBtn.setAttribute("aria-controls", "jiwa-loop-popover");
    this.loopBtn.setAttribute("aria-expanded", "false");
    this.loopBtn.setAttribute("aria-pressed", "false");

    this.loopRepBadge = document.createElement("span");
    this.loopRepBadge.className = "jiwa-loop-rep-badge";
    this.loopRepBadge.dataset.testid = "loop-rep-badge";
    this.loopRepBadge.setAttribute("aria-live", "polite");
    this.loopRepBadge.hidden = true;
    this.loopRepBadge.textContent = "×1";
    this.loopGroup.append(this.loopBtn, this.loopRepBadge);

    this.tempoRow = document.createElement("div");
    this.tempoRow.className = "jiwa-rehearse-tempo";
    for (const pct of [75, 90, 100] as const) {
      const b = this.makeDockButton(`${pct}%`, () => {
        this.cb.onUnlockAudio?.();
        this.cb.dispatch({ type: "SetTempoTrainerRate", rateBps: pct * 100 });
      });
      b.dataset.rateBps = String(pct * 100);
      this.tempoButtons.push(b);
      this.tempoRow.appendChild(b);
    }

    this.rampBtn = this.makeDockButton("+5%/loop", () => {
      this.cb.onUnlockAudio?.();
      this.cb.dispatch({ type: "ToggleTempoTrainerRamp" });
    });
    this.rampBtn.dataset.rampToggle = "true";

    this.rateBadge = document.createElement("span");
    this.rateBadge.className = "jiwa-rate-badge";
    this.rateBadge.textContent = "100%";
    this.tempoRow.append(this.rampBtn, this.rateBadge);

    this.directorNotesToggleBtn = this.makeDockButton("Notes", () => {
      this.cb.onUnlockAudio?.();
      this.cb.dispatch({ type: "ToggleDirectorNotesInRehearse" });
    });
    this.directorNotesToggleBtn.dataset.testid = "director-notes-toggle-btn";
    this.directorNotesToggleBtn.setAttribute("aria-pressed", "true");
    this.directorNotesToggleBtn.setAttribute("aria-label", "Hide director notes");

    this.mobileStageToggle = this.makeDockButton("Stage", () => {
      this.cb.onUnlockAudio?.();
      this.cb.dispatch({ type: "ToggleActivePopover", popover: "mobile-stage" });
    });
    this.mobileStageToggle.classList.add("jiwa-mobile-stage-toggle");
    this.mobileStageToggle.dataset.testid = "mobile-stage-toggle";
    this.mobileStageToggle.setAttribute("aria-controls", "jiwa-mobile-stage-popover");
    this.mobileStageToggle.setAttribute("aria-expanded", "false");
    this.mobileStageToggle.setAttribute("aria-pressed", "false");

    // Inline desktop stage MUST precede mobileStagePopover so .first() targets desktop (M7.3).
    this.stageEl = this.createStageElement("jiwa-stage-2d", "2D Acoustic Choir Stage");

    this.loopPopover = this.createPopover("jiwa-loop-popover", "loop-popover", "jiwa-loop-popover", "Loop Range");
    const startControls = this.createStepperRow("Start Bar", "loop-start", () => this.stepLoop("start", -1), () => this.stepLoop("start", 1));
    this.loopStartDec = startControls.decBtn;
    this.loopStartVal = startControls.valEl;
    this.loopStartInc = startControls.incBtn;

    const endControls = this.createStepperRow("End Bar", "loop-end", () => this.stepLoop("end", -1), () => this.stepLoop("end", 1));
    this.loopEndDec = endControls.decBtn;
    this.loopEndVal = endControls.valEl;
    this.loopEndInc = endControls.incBtn;

    this.loopClearBtn = this.makePopoverButton("Clear Loop", "loop-clear-btn", () => {
      this.cb.onUnlockAudio?.();
      this.cb.dispatch({ type: "SetLoopBracket", loop: null });
    });
    this.loopPopover.append(startControls.row, endControls.row, this.loopClearBtn);

    this.mobileStagePopover = this.createPopover(
      "jiwa-mobile-stage-popover",
      "mobile-stage-popover",
      "jiwa-mobile-stage-popover",
      "2D Choir Stage",
    );
    const stageHeader = document.createElement("div");
    stageHeader.className = "jiwa-popover-header";
    const stageTitle = document.createElement("span");
    stageTitle.className = "jiwa-popover-title";
    stageTitle.textContent = "Choir Stage";
    const closeStageBtn = this.makePopoverButton("×", "mobile-stage-close-btn", () => {
      this.cb.dispatch({ type: "CloseActivePopover" });
    });
    closeStageBtn.setAttribute("aria-label", "Close Stage");
    stageHeader.append(stageTitle, closeStageBtn);

    this.mobileStageEl = this.createStageElement("jiwa-stage-2d jiwa-stage-2d--mobile", "Mobile 2D Acoustic Choir Stage");
    this.mobileStagePopover.append(stageHeader, this.mobileStageEl);

    this.root.append(
      this.pillsRow,
      this.loopGroup,
      this.tempoRow,
      this.directorNotesToggleBtn,
      this.mobileStageToggle,
      this.stageEl,
      this.loopPopover,
      this.mobileStagePopover,
    );
  }

  public render(snap: EditorSnapshot): void {
    this.lastSnapshot = snap;
    const vm = RehearseDockViewModel.fromSnapshot(snap);
    this.root.hidden = !vm.visible;
    if (!vm.visible || !snap.score) return;

    this.root.dataset.activeVoice = vm.activeVoice;

    const sig = vm.partSignature();
    if (sig !== this.lastPartSig) {
      this.rebuildPartControlsAndStages(vm.parts);
      this.lastPartSig = sig;
    }

    const mix = snap.rehearsal.mixState;
    this.allBtn.setAttribute("aria-pressed", String(mix.mode === "full"));

    for (const part of vm.parts) {
      const isFocused = mix.focusedPartId === part.partId;
      const isSpotlightOrSolo = isFocused && (mix.mode === "spotlight" || mix.mode === "hard-solo");
      const isMissing = isFocused && mix.mode === "missing-one";
      const ctrl = this.partControls.get(part.partId);
      if (ctrl) {
        ctrl.pill.setAttribute("aria-pressed", String(isSpotlightOrSolo));
        ctrl.pill.classList.toggle("is-active", isSpotlightOrSolo);
        ctrl.muteBtn.setAttribute("aria-pressed", String(isMissing));
      }

      const pos = snap.rehearsal.stagePositions.get(part.partId) ?? { x: 0.5, y: 0.5 };
      const leftPct = `${Math.round(pos.x * 100)}%`;
      const topPct = `${Math.round(pos.y * 100)}%`;
      const desktopNode = this.desktopStageNodes.get(part.partId);
      if (desktopNode) {
        desktopNode.style.left = leftPct;
        desktopNode.style.top = topPct;
      }
      const mobileNode = this.mobileStageNodes.get(part.partId);
      if (mobileNode) {
        mobileNode.style.left = leftPct;
        mobileNode.style.top = topPct;
      }
    }

    this.loopBtn.textContent = vm.loopTriggerText;
    this.loopBtn.setAttribute("aria-expanded", String(vm.loopPopoverOpen));
    this.loopBtn.setAttribute("aria-pressed", String(vm.loopPopoverOpen || vm.loopActive));

    this.loopRepBadge.hidden = !vm.loopActive;
    this.loopRepBadge.textContent = vm.repBadgeText;

    this.loopPopover.hidden = !vm.loopPopoverOpen;
    this.loopStartVal.textContent = String(vm.startBar);
    this.loopEndVal.textContent = String(vm.endBar);
    const btnState = vm.boundButtonState();
    this.loopStartDec.disabled = btnState.startDecDisabled;
    this.loopStartInc.disabled = btnState.startIncDisabled;
    this.loopEndDec.disabled = btnState.endDecDisabled;
    this.loopEndInc.disabled = btnState.endIncDisabled;
    this.loopClearBtn.disabled = btnState.clearDisabled;

    this.mobileStageToggle.setAttribute("aria-expanded", String(vm.mobileStageOpen));
    this.mobileStageToggle.setAttribute("aria-pressed", String(vm.mobileStageOpen));
    this.mobileStagePopover.hidden = !vm.mobileStageOpen;

    this.directorNotesToggleBtn.textContent = vm.directorNotesLabel();
    this.directorNotesToggleBtn.setAttribute("aria-pressed", String(vm.directorNotesVisible));
    this.directorNotesToggleBtn.setAttribute("aria-label", vm.directorNotesAriaLabel());
    this.directorNotesToggleBtn.classList.toggle("is-active", vm.directorNotesVisible);

    const tt = snap.rehearsal.tempoTrainer;
    this.rateBadge.textContent = `${Math.round(tt.rateBps / 100)}%`;
    for (const b of this.tempoButtons) {
      b.setAttribute("aria-pressed", String(Number(b.dataset.rateBps) === tt.rateBps));
    }
    this.rampBtn.setAttribute("aria-pressed", String(tt.rampStepBps > 0));
  }

  private rebuildPartControlsAndStages(parts: readonly PartDTO[]): void {
    this.partControls.clear();
    this.desktopStageNodes.clear();
    this.mobileStageNodes.clear();

    const pillChildren: HTMLElement[] = [this.allBtn];
    const desktopNodes: HTMLDivElement[] = [];
    const mobileNodes: HTMLDivElement[] = [];

    for (const part of parts) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "jiwa-btn jiwa-mobile-tap jiwa-voice-pill";
      pill.dataset.partId = part.partId;
      pill.dataset.voiceRole = part.role;
      pill.textContent = part.shortName;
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
      muteBtn.addEventListener("click", () => {
        this.cb.onUnlockAudio?.();
        this.cb.dispatch({ type: "ToggleMissingOne", partId: part.partId });
      });

      this.partControls.set(part.partId, { pill, muteBtn });
      pillChildren.push(pill, muteBtn);

      const dNode = this.createStageNode(part, this.stageEl);
      this.desktopStageNodes.set(part.partId, dNode);
      desktopNodes.push(dNode);

      const mNode = this.createStageNode(part, this.mobileStageEl);
      this.mobileStageNodes.set(part.partId, mNode);
      mobileNodes.push(mNode);
    }

    this.pillsRow.replaceChildren(...pillChildren);
    this.stageEl.replaceChildren(...desktopNodes);
    this.mobileStageEl.replaceChildren(...mobileNodes);
  }

  private createStageElement(className: string, ariaLabel: string): HTMLDivElement {
    const el = document.createElement("div");
    el.className = className;
    el.setAttribute("aria-label", ariaLabel);
    el.addEventListener("pointermove", (ev) => {
      if (!this.draggingTarget || this.draggingTarget.stageEl !== el) return;
      this.emitStageMove(this.draggingTarget.partId, el, ev.clientX, ev.clientY);
    });
    const endDrag = () => {
      if (this.draggingTarget?.stageEl === el) this.draggingTarget = null;
    };
    el.addEventListener("pointerup", endDrag);
    el.addEventListener("pointercancel", endDrag);
    return el;
  }

  private createStageNode(part: PartDTO, hostStage: HTMLDivElement): HTMLDivElement {
    const node = document.createElement("div");
    node.className = "jiwa-stage-node";
    node.dataset.partId = part.partId;
    node.dataset.voiceRole = part.role;
    node.textContent = part.shortName;
    node.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      this.draggingTarget = { partId: part.partId, stageEl: hostStage };
      if ("pointerId" in ev) {
        hostStage.setPointerCapture?.((ev as PointerEvent).pointerId);
      }
      this.emitStageMove(part.partId, hostStage, ev.clientX, ev.clientY);
    });
    return node;
  }

  private emitStageMove(partId: string, hostStage: HTMLDivElement, clientX: number, clientY: number): void {
    const position = normalizeStagePointer(clientX, clientY, hostStage.getBoundingClientRect());
    this.cb.dispatch({ type: "SetStagePosition", partId, position });
  }

  private stepLoop(edge: "start" | "end", delta: -1 | 1): void {
    if (!this.lastSnapshot) return;
    const next = RehearseDockViewModel.fromSnapshot(this.lastSnapshot).stepLoopBounds(edge, delta);
    if (!next) return;
    this.cb.onUnlockAudio?.();
    this.cb.dispatch({ type: "SetLoopBracket", loop: next });
  }

  private createPopover(id: string, testId: string, className: string, ariaLabel: string): HTMLDivElement {
    const pop = document.createElement("div");
    pop.id = id;
    pop.className = className;
    pop.dataset.testid = testId;
    pop.setAttribute("role", "region");
    pop.setAttribute("aria-label", ariaLabel);
    pop.tabIndex = -1;
    pop.hidden = true;
    pop.addEventListener("keydown", (ev) => {
      if (ev.key !== "Escape") return;
      ev.preventDefault();
      ev.stopPropagation();
      this.cb.dispatch({ type: "CloseActivePopover" });
    });
    return pop;
  }

  private createStepperRow(
    labelText: string,
    prefix: string,
    onDec: () => void,
    onInc: () => void,
  ): { row: HTMLDivElement; decBtn: HTMLButtonElement; valEl: HTMLSpanElement; incBtn: HTMLButtonElement } {
    const row = document.createElement("div");
    row.className = "jiwa-loop-popover-row";

    const label = document.createElement("span");
    label.className = "jiwa-loop-popover-label";
    label.textContent = labelText;

    const controls = document.createElement("div");
    controls.className = "jiwa-loop-stepper";

    const decBtn = this.makePopoverButton("−", `${prefix}-dec`, onDec);
    decBtn.setAttribute("aria-label", `Decrease ${labelText}`);

    const valEl = document.createElement("span");
    valEl.className = "jiwa-loop-val";
    valEl.dataset.testid = `${prefix}-val`;
    valEl.textContent = "1";

    const incBtn = this.makePopoverButton("+", `${prefix}-inc`, onInc);
    incBtn.setAttribute("aria-label", `Increase ${labelText}`);

    controls.append(decBtn, valEl, incBtn);
    row.append(label, controls);
    return { row, decBtn, valEl, incBtn };
  }

  private makeDockButton(label: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "jiwa-btn jiwa-mobile-tap";
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  }

  private makePopoverButton(label: string, testId: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "jiwa-btn jiwa-popover-tap";
    b.dataset.testid = testId;
    b.textContent = label;
    b.addEventListener("click", onClick);
    return b;
  }
}
