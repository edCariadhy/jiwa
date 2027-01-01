import {
  AgentErrorVO,
  type AgentBridgeValidateRequest,
  type AgentByokComposeRequest,
  type AgentCompilePlaybackResult,
  type AgentValidationResult,
  type ByokComposeResult,
  type McpScoreBridgePort,
  type ScoreDTO,
} from "../../contracts";
import type { AgentBridgePort } from "../domain/ports";

export type DisposableMcpBridge = McpScoreBridgePort & { dispose?(): void };

export interface LoadedAgentBridgeHandle {
  readonly bridge: AgentBridgePort;
  readonly dispose?: () => void;
}

export interface LazyAgentBridgeLoaders {
  readonly loadMcpBridge: () => Promise<DisposableMcpBridge>;
  readonly loadBridge?: () => Promise<LoadedAgentBridgeHandle>;
}

export type WarmableAgentBridge = AgentBridgePort & {
  isLoaded(): boolean;
  ensureLoaded(): Promise<void>;
  dispose?(): void;
};

export function isWarmableAgentBridge(
  bridge: AgentBridgePort | undefined
): bridge is WarmableAgentBridge {
  return (
    bridge !== undefined &&
    typeof (bridge as Partial<WarmableAgentBridge>).isLoaded === "function" &&
    typeof (bridge as Partial<WarmableAgentBridge>).ensureLoaded === "function"
  );
}

/**
 * Ontology-safe Virtual Proxy implementing AgentBridgePort via DIP-injected dynamic loaders.
 * Zero imports from WASM client packages: web/src/main.ts supplies loadMcpBridge at the composition root.
 */
export class LazyAgentBridgeAdapter implements AgentBridgePort {
  private readonly loaders: LazyAgentBridgeLoaders;
  private loaded: LoadedAgentBridgeHandle | null = null;
  private inFlight: Promise<void> | null = null;
  private lastLoadError: string | null = null;
  private disposed = false;

  public constructor(loaders: LazyAgentBridgeLoaders) {
    this.loaders = loaders;
  }

  public isLoaded(): boolean {
    return !this.disposed && this.loaded !== null;
  }

  public ensureLoaded(): Promise<void> {
    if (this.disposed || this.loaded !== null) {
      return Promise.resolve();
    }
    if (this.inFlight !== null) {
      return this.inFlight;
    }

    const run = this.loadInternal()
      .then((entry) => {
        if (this.disposed) {
          entry.dispose?.();
          return;
        }
        this.loaded = entry;
        this.lastLoadError = null;
      })
      .catch((err: unknown) => {
        if (!this.disposed) {
          this.lastLoadError = err instanceof Error && err.message ? err.message : String(err);
        }
        throw err;
      })
      .finally(() => {
        if (this.inFlight === run) {
          this.inFlight = null;
        }
      });

    this.inFlight = run;
    return run;
  }

  public validateReply(req: AgentBridgeValidateRequest): AgentValidationResult {
    if (this.loaded !== null && !this.disposed) {
      return this.loaded.bridge.validateReply(req);
    }
    return {
      ok: false,
      error: this.buildNotReadyError(),
    };
  }

  public compileProposedPlayback(
    proposedScore: ScoreDTO,
    options?: { readonly humanize?: boolean }
  ): AgentCompilePlaybackResult {
    if (this.loaded !== null && !this.disposed) {
      return this.loaded.bridge.compileProposedPlayback(proposedScore, options);
    }
    return {
      ok: false,
      error: this.buildNotReadyError(),
    };
  }

  public async composeWithByok(req: AgentByokComposeRequest): Promise<ByokComposeResult> {
    if (req.signal?.aborted || this.disposed) {
      return {
        ok: false,
        error: AgentErrorVO.create("bridge", "ErrByokAborted", "BYOK request was aborted.").toDTO(),
      };
    }

    try {
      await this.ensureLoaded();
    } catch (err: unknown) {
      const message = err instanceof Error && err.message ? err.message : String(err);
      return {
        ok: false,
        error: AgentErrorVO.create("bridge", "ErrBridgeLoadFailed", message).toDTO(),
      };
    }

    if (this.disposed || req.signal?.aborted) {
      return {
        ok: false,
        error: AgentErrorVO.create("bridge", "ErrByokAborted", "BYOK request was aborted.").toDTO(),
      };
    }

    const active = this.loaded;
    const compose = active?.bridge.composeWithByok;
    if (!active || !compose) {
      return {
        ok: false,
        error: AgentErrorVO.create(
          "bridge",
          "ErrByokUnavailable",
          "BYOK compose adapter is not configured."
        ).toDTO(),
      };
    }
    return compose.call(active.bridge, req);
  }

  public dispose(): void {
    this.disposed = true;
    const handle = this.loaded;
    this.loaded = null;
    this.inFlight = null;
    handle?.dispose?.();
  }

  private buildNotReadyError() {
    if (this.lastLoadError !== null) {
      return AgentErrorVO.create("bridge", "ErrBridgeLoadFailed", this.lastLoadError).toDTO();
    }
    if (!this.disposed) {
      void this.ensureLoaded().catch(() => undefined);
    }
    return AgentErrorVO.create(
      "bridge",
      "ErrBridgeNotReady",
      "Agent bridge is loading; retry validation in a moment."
    ).toDTO();
  }

  private async loadInternal(): Promise<LoadedAgentBridgeHandle> {
    if (this.loaders.loadBridge) {
      return this.loaders.loadBridge();
    }
    const [mcp, { ByokComposeAdapter }, { BrowserAgentBridgeAdapter }] = await Promise.all([
      this.loaders.loadMcpBridge(),
      import("./byokComposeAdapter"),
      import("./browserAgentBridgeAdapter"),
    ]);
    return {
      bridge: new BrowserAgentBridgeAdapter(mcp, new ByokComposeAdapter()),
      dispose: () => mcp.dispose?.(),
    };
  }
}
