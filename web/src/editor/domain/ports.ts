import type {
  AudioBackendMode,
  Command,
  DispatchResult,
  EngraverOptions,
  HistoryMeta,
  PlaybackPlan,
  PlayheadFrame,
  Rect,
  RenderedScore,
  ScoreDTO,
  TransportState,
} from "../../contracts";

export interface CaretGeometry {
  readonly x: number;
  readonly y1: number;
  readonly y2: number;
  readonly serifHalfWidth: number;
  readonly isOverflow: boolean;
}

export interface HaloGeometry {
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
}

export interface GhostEndGeometry {
  readonly rect: Rect;
  readonly glyphX: number;
  readonly glyphY: number;
}

export interface OverflowBoxGeometry {
  readonly rect: Rect;
}

export interface SelectionPillGeometry {
  readonly rect: Rect;
  readonly rx: number;
}

export interface PlayheadGeometry {
  readonly pageIndex: number;
  readonly x: number;
  readonly y1: number;
  readonly y2: number;
  readonly isPaused: boolean;
  readonly diamondSize: number;
}

export interface PageOverlayModel {
  readonly pageIndex: number;
  readonly viewBox: string;
  readonly caret: CaretGeometry | null;
  readonly lastEnteredHalo: HaloGeometry | null;
  readonly ghostEnd: GhostEndGeometry | null;
  readonly overflowBox: OverflowBoxGeometry | null;
  readonly selectionPill: SelectionPillGeometry | null;
  readonly playhead: PlayheadGeometry | null;
}

/** Segregated mutation slice of ScoreCorePort (3 methods) */
export interface CommandDispatcherPort {
  dispatch(cmd: Command): DispatchResult;
  undo(): DispatchResult;
  redo(): DispatchResult;
}

/** Segregated read/compile slice of ScoreCorePort (3 methods) */
export interface ScoreQueryPort {
  getScore(): ScoreDTO;
  getHistoryMeta(): HistoryMeta;
  compilePlayback(): PlaybackPlan;
}

/** Segregated persistence slice of ScoreCorePort (3 methods) */
export interface ScorePersistencePort {
  exportJson(): string;
  loadJson(rawJson: string): DispatchResult;
  markClean(): HistoryMeta;
}

/** Lifecycle bootstrap slice for core/engraver startup (2 methods) */
export interface AsyncLifecyclePort {
  init(): Promise<void>;
  dispose(): void;
}

/** Segregated EngraverPort consumer contract (3 methods) */
export interface ScoreEngraverPort {
  init(): Promise<void>;
  render(score: ScoreDTO, options: EngraverOptions): RenderedScore;
  dispose(): void;
}

/** Segregated transport control slice of PlaybackPort (4 methods) */
export interface PlaybackControlPort {
  unlock(): void; // Synchronous inside user gesture handler
  play(fromSec?: number): Promise<void>;
  pause(): number;
  stop(): void;
}

/** Segregated playback plan & state inspection slice (3 methods) */
export interface PlaybackPlanPort {
  loadPlan(plan: PlaybackPlan): void;
  getBackendMode(): AudioBackendMode;
  getTransportState(): TransportState;
}

/** Segregated playback event subscription slice (3 methods) */
export interface PlaybackObserverPort {
  onPlayhead(cb: (frame: PlayheadFrame) => void): () => void;
  onEnded(cb: () => void): () => void;
  onBackendChange(cb: (mode: AudioBackendMode) => void): () => void;
}

/** Sheet & unified-viewBox SVG overlay adapter contract (4 methods) */
export interface SheetOverlayViewPort {
  mountPages(rendered: RenderedScore): void;
  renderOverlays(models: readonly PageOverlayModel[]): void;
  updatePlayhead(geometry: PlayheadGeometry | null): void;
  scrollToPoint(pageIndex: number, viewBoxY: number): void;
}

/** Local browser file I/O & dirty unload guard contract (3 methods) */
export interface BrowserFilePort {
  downloadJson(filename: string, content: string): void;
  pickJsonFile(): Promise<string | null>;
  setDirtyUnloadGuard(isDirty: boolean): void;
}

/** Canvas focus management & discard confirmation contract (3 methods) */
export interface UiInteractionPort {
  focusCanvas(): void;
  isEditingTextInput(target: EventTarget | null): boolean;
  confirmDiscardUnsaved(): boolean;
}
