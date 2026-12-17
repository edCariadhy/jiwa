import type {
  Command,
  DispatchResult,
  HistoryMeta,
  PlaybackPlan,
  ScoreCorePort,
  ScoreDTO,
} from "../contracts";
import { ImmutableDeltaScoreCache } from "./deltaCache";
import type {
  DeltaScoreCache,
  WasmCommandBridge,
  WasmRuntimeLoader,
  WasmSessionInitResponse,
} from "./types";
import { BrowserWasmLoader } from "./wasmLoader";

const INITIAL_HISTORY: HistoryMeta = {
  revision: 0,
  cleanRevision: 0,
  isDirty: false,
  canUndo: false,
  canRedo: false,
};

export class WasmScoreCoreClient implements ScoreCorePort {
  private readonly loader: WasmRuntimeLoader;
  private readonly cache: DeltaScoreCache;
  private bridge: WasmCommandBridge | null = null;
  private historyMeta: HistoryMeta = INITIAL_HISTORY;

  public constructor(
    loader: WasmRuntimeLoader = new BrowserWasmLoader(),
    cache: DeltaScoreCache = new ImmutableDeltaScoreCache(),
  ) {
    this.loader = loader;
    this.cache = cache;
  }

  public async init(): Promise<void> {
    this.bridge = await this.loader.load();
    const raw = this.requireBridge().call("newSession");
    const parsed = JSON.parse(raw) as WasmSessionInitResponse;
    if (!parsed.ok || !parsed.score || !parsed.history) {
      throw new Error(parsed.error?.message ?? "Failed to initialize jiwa-core session");
    }
    this.cache.replace(parsed.score);
    this.historyMeta = parsed.history;
  }

  public getScore(): ScoreDTO {
    return this.cache.current();
  }

  public getHistoryMeta(): HistoryMeta {
    return this.historyMeta;
  }

  public dispatch(cmd: Command): DispatchResult {
    const raw = this.requireBridge().call("dispatch", JSON.stringify(cmd));
    return this.applyDispatchResponse(raw);
  }

  public undo(): DispatchResult {
    const raw = this.requireBridge().call("undo");
    return this.applyDispatchResponse(raw);
  }

  public redo(): DispatchResult {
    const raw = this.requireBridge().call("redo");
    return this.applyDispatchResponse(raw);
  }

  public compilePlayback(): PlaybackPlan {
    const raw = this.requireBridge().call("compilePlayback");
    return JSON.parse(raw) as PlaybackPlan;
  }

  public exportJson(): string {
    return this.requireBridge().call("exportJson");
  }

  public loadJson(rawJson: string): DispatchResult {
    const raw = this.requireBridge().call("loadJson", rawJson);
    return this.applyDispatchResponse(raw);
  }

  public markClean(): HistoryMeta {
    const raw = this.requireBridge().call("markClean");
    this.historyMeta = JSON.parse(raw) as HistoryMeta;
    return this.historyMeta;
  }

  public dispose(): void {
    this.loader.dispose();
    this.bridge = null;
  }

  private requireBridge(): WasmCommandBridge {
    if (!this.bridge || !this.bridge.isReady()) {
      throw new Error("WasmScoreCoreClient is not initialized or already disposed");
    }
    return this.bridge;
  }

  private applyDispatchResponse(raw: string): DispatchResult {
    const res = JSON.parse(raw) as DispatchResult;
    this.historyMeta = res.history;
    if (res.ok) {
      if (res.fullScore) {
        this.cache.replace(res.fullScore);
      } else if (res.delta) {
        this.cache.applyDelta(res.delta);
      }
    }
    return res;
  }
}
