import type {
  AgentBridgeValidateRequest,
  AgentByokComposeRequest,
  AgentCompilePlaybackResult,
  AgentValidationResult,
  AudioBackendMode,
  BarReviewItem,
  BarReviewMap,
  ByokComposeResult,
  Command,
  CustomTimbrePreset,
  DispatchResult,
  DslStripRequest,
  EngraverOptions,
  EngraverPort,
  EnsemblePreset,
  HistoryMeta,
  LintDiagnostic,
  LoopBracket,
  MixState,
  MusicXMLWarning,
  PartRole,
  PartTimbrePlan,
  PlaybackPlan,
  PlaybackPort,
  PlayheadFrame,
  RehearsalLinkDecodeResult,
  RehearsalLinkEncodeResult,
  RehearsalLinkParams,
  RenderedScore,
  RulePackSummary,
  ScoreCorePort,
  ScoreDTO,
  SetRulePackRequest,
  SetRulePackResult,
  StagePosition,
  StemExportPort,
  StemExportRequest,
  StemExportResult,
  TempoTrainerConfig,
  TransportState,
} from "../../contracts";
import type {
  AgentBridgePort,
  BarReviewOverlayPort,
  BrowserFilePort,
  PickedBinaryFile,
  TimbreStoragePort,
  UiInteractionPort,
} from "../domain/ports";

export function makeSatbScore(): ScoreDTO {
  return {
    schemaVersion: "2.0",
    nextId: 20,
    metadata: { title: "Abide With Me", composer: "W. H. Monk" },
    measureMap: [
      { measureId: "m1", index: 0, timeSignature: { beats: 4, beatType: 4 }, tempo: { beatUnit: { num: 1, den: 4 }, bpm: 100 } },
    ],
    parts: [
      {
        partId: "p_s", name: "Soprano", shortName: "S", role: "soprano",
        staves: [{ staffId: "s_s", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_s1", events: [{ eventId: "e_s1", kind: "note", duration: { num: 1, den: 1 }, pitch: { step: "G", alter: 0, octave: 4 } }] }] }] }],
      },
      {
        partId: "p_a", name: "Alto", shortName: "A", role: "alto",
        staves: [{ staffId: "s_a", clef: "treble", measures: [{ measureId: "m1", voices: [{ voiceId: "v_a1", events: [{ eventId: "e_a1", kind: "rest", duration: { num: 1, den: 1 } }] }] }] }],
      },
    ],
    spans: [],
  };
}

export class FakeScoreCore implements ScoreCorePort {
  public score: ScoreDTO = makeSatbScore();
  public history: HistoryMeta = { revision: 1, cleanRevision: 1, isDirty: false, canUndo: false, canRedo: false };
  public diagnostics: LintDiagnostic[] = [];
  public dispatched: Command[] = [];
  public encodeTooLarge = false;
  public compileCount = 0;
  public lastImportInput: string | Uint8Array | null = null;
  public importWarnings: readonly MusicXMLWarning[] = [];
  public rulePacks: RulePackSummary[] = [
    { id: "choral", name: "Choral (SATB)", builtIn: true },
    { id: "strings", name: "Strings", builtIn: true },
    { id: "keyboard", name: "Keyboard", builtIn: true },
    { id: "none", name: "None (Off)", builtIn: true },
  ];
  public activeRulePack: RulePackSummary = { id: "choral", name: "Choral (SATB)", builtIn: true };
  public setRulePackCalls: SetRulePackRequest[] = [];
  public diagnosticsByPack: Partial<Record<string, LintDiagnostic[]>> = {};
  public nextRulePackError: { code: "ErrInvalidScore" | "ErrOutOfRange" | "ErrInvalidTarget"; message: string } | null = null;
  public listRulePacksCallCount = 0;

  public async init(): Promise<void> {}
  public newPreset(_preset: EnsemblePreset): DispatchResult {
    this.score = makeSatbScore();
    return { ok: true, history: this.history, affectedMeasureIds: ["m1"], fullScore: this.score, diagnostics: this.diagnostics };
  }
  public getScore(): ScoreDTO { return this.score; }
  public getHistoryMeta(): HistoryMeta { return this.history; }
  public dispatch(cmd: Command): DispatchResult {
    this.dispatched.push(cmd);
    this.history = { ...this.history, revision: this.history.revision + 1, isDirty: true, canUndo: true };
    return { ok: true, history: this.history, affectedMeasureIds: ["m1"], createdEventId: "e_s1", fullScore: this.score, diagnostics: this.diagnostics };
  }
  public parseDslAndApply(_req: DslStripRequest): DispatchResult {
    return { ok: true, history: this.history, affectedMeasureIds: ["m1"], fullScore: this.score, diagnostics: this.diagnostics };
  }
  public undo(): DispatchResult { return { ok: true, history: this.history, affectedMeasureIds: ["m1"], fullScore: this.score, diagnostics: this.diagnostics }; }
  public redo(): DispatchResult { return { ok: true, history: this.history, affectedMeasureIds: ["m1"], fullScore: this.score, diagnostics: this.diagnostics }; }
  public lint(): readonly LintDiagnostic[] { return this.diagnostics; }
  public listRulePacks(): readonly RulePackSummary[] {
    this.listRulePacksCallCount += 1;
    return this.rulePacks;
  }
  public setRulePack(req: SetRulePackRequest): SetRulePackResult {
    this.setRulePackCalls.push(req);
    if (this.nextRulePackError) {
      const err = this.nextRulePackError;
      this.nextRulePackError = null;
      return {
        ok: false,
        activePack: this.activeRulePack,
        diagnostics: this.diagnostics,
        error: err,
      };
    }
    if ("packId" in req) {
      const found = this.rulePacks.find((p) => p.id === req.packId);
      if (!found) {
        return {
          ok: false,
          activePack: this.activeRulePack,
          diagnostics: this.diagnostics,
          error: { code: "ErrInvalidTarget", message: `unknown rule pack: ${req.packId}` },
        };
      }
      this.activeRulePack = found;
      this.diagnostics = this.diagnosticsByPack[found.id] ?? (found.id === "none" ? [] : this.diagnostics);
      return { ok: true, activePack: this.activeRulePack, diagnostics: this.diagnostics };
    }
    try {
      const parsed = JSON.parse(req.customJson) as { id?: string; name?: string };
      if (!parsed.id) {
        return {
          ok: false,
          activePack: this.activeRulePack,
          diagnostics: this.diagnostics,
          error: { code: "ErrInvalidTarget", message: "rule pack id length 0 must be in [1..64]" },
        };
      }
      this.activeRulePack = { id: parsed.id, name: parsed.name || parsed.id, builtIn: false };
      this.diagnostics = this.diagnosticsByPack[parsed.id] ?? this.diagnostics;
      return { ok: true, activePack: this.activeRulePack, diagnostics: this.diagnostics };
    } catch (e) {
      return {
        ok: false,
        activePack: this.activeRulePack,
        diagnostics: this.diagnostics,
        error: { code: "ErrInvalidScore", message: `invalid rule pack JSON: ${String(e)}` },
      };
    }
  }
  public compilePlayback(): PlaybackPlan {
    this.compileCount += 1;
    return {
      scoreRevision: this.history.revision,
      tempoBpm: 100,
      totalDurationBeat: { num: 1, den: 1 },
      totalDurationSec: 2.4,
      events: [],
      playheadSpans: [{ eventId: "e_s1", partId: "p_s", staffId: "s_s", measureId: "m1", startBeat: { num: 0, den: 1 }, durationBeat: { num: 1, den: 1 }, startSec: 0, durationSec: 2.4 }],
      measureSpans: [],
    };
  }
  public exportJson(): string { return JSON.stringify(this.score); }
  public loadJson(raw: string): DispatchResult {
    try {
      const parsed = JSON.parse(raw) as ScoreDTO;
      if (parsed && Array.isArray(parsed.measureMap) && Array.isArray(parsed.parts)) {
        this.score = parsed;
      }
    } catch {
      // keep existing fake score when tests pass placeholder strings
    }
    return { ok: true, history: this.history, affectedMeasureIds: this.score.measureMap.map((m) => m.measureId), fullScore: this.score, diagnostics: this.diagnostics };
  }
  public importMusicXml(raw: string | Uint8Array): DispatchResult & { readonly warnings?: readonly MusicXMLWarning[] } {
    this.lastImportInput = raw;
    return {
      ok: true,
      history: this.history,
      affectedMeasureIds: ["m1"],
      fullScore: this.score,
      diagnostics: this.diagnostics,
      warnings: this.importWarnings,
    };
  }
  public exportMusicXml(): string { return "<score-partwise/>"; }
  public encodeRehearsalLink(_params: RehearsalLinkParams): RehearsalLinkEncodeResult {
    if (this.encodeTooLarge) {
      return { ok: false, error: { code: "ErrPayloadTooLarge", message: "Too large" }, charLength: 5000 };
    }
    return { ok: true, hash: "#s=1.abc&mode=rehearse&focus=a", charLength: 31 };
  }
  public decodeRehearsalLink(_hash: string): RehearsalLinkDecodeResult & { readonly history?: HistoryMeta; readonly diagnostics?: readonly LintDiagnostic[] } {
    return {
      ok: true,
      score: this.score,
      params: { mode: "rehearse", focus: "a", loop: { startBar: 1, endBar: 1 }, rate: 0.8 },
      history: this.history,
      diagnostics: this.diagnostics,
    };
  }
  public markClean(): HistoryMeta { this.history = { ...this.history, cleanRevision: this.history.revision, isDirty: false }; return this.history; }
  public dispose(): void {}
}

export class FakeEngraver implements EngraverPort {
  public renderCount = 0;
  public throwOnRender: Error | null = null;
  public async init(): Promise<void> {}
  public render(_score: ScoreDTO, _options: EngraverOptions): RenderedScore {
    this.renderCount += 1;
    if (this.throwOnRender) throw this.throwOnRender;
    return {
      pages: [{ pageIndex: 0, viewBox: "0 0 1000 400", width: 1000, height: 400, svgMarkup: "<svg></svg>" }],
      events: new Map([
        ["e_s1", { eventId: "e_s1", partId: "p_s", staffId: "s_s", voiceId: "v_s1", measureId: "m1", staffN: 1, layerN: 1, pageIndex: 0, systemIndex: 0, bbox: { x: 100, y: 40, width: 20, height: 30 }, anchorX: 110, noteheadCenterY: 55, staffTop: 40, staffBottom: 80 }],
      ]),
      measures: new Map([
        ["m1", { measureId: "m1", measureNumber: 1, pageIndex: 0, systemIndex: 0, bbox: { x: 50, y: 40, width: 300, height: 120 }, contentStartX: 80, contentEndX: 350, mNumBBox: { x: 50, y: 20, width: 20, height: 14 }, staffTop: 40, staffBottom: 160 }],
      ]),
      staves: [
        { partId: "p_s", staffId: "s_s", staffN: 1, pageIndex: 0, systemIndex: 0, staffTop: 40, staffBottom: 80, leftX: 50, rightX: 350 },
        { partId: "p_a", staffId: "s_a", staffN: 2, pageIndex: 0, systemIndex: 0, staffTop: 120, staffBottom: 160, leftX: 50, rightX: 350 },
      ],
      systems: [{ pageIndex: 0, systemIndex: 0, bbox: { x: 50, y: 40, width: 300, height: 120 }, firstMeasureId: "m1", lastMeasureId: "m1" }],
      staffNByStaffId: new Map([["s_s", 1], ["s_a", 2]]),
      renderDurationMs: 3,
    };
  }
  public dispose(): void {}
}

export class FakePlayback implements PlaybackPort {
  public unlocked = false;
  public hotSwapCount = 0;
  public loadPlanCount = 0;
  public stopCount = 0;
  public lastLoadedPlan: PlaybackPlan | null = null;
  public lastHotSwappedPlan: PlaybackPlan | null = null;
  public playFromSecs: (number | undefined)[] = [];
  public state: TransportState = "stopped";
  public mix: MixState | null = null;
  public lastAuditionTimbre: PartTimbrePlan | undefined = undefined;
  private playheadCbs = new Set<(f: PlayheadFrame) => void>();

  public unlock(): void { this.unlocked = true; }
  public loadPlan(plan: PlaybackPlan): void {
    this.loadPlanCount += 1;
    this.lastLoadedPlan = plan;
  }
  public hotSwapPlan(plan: PlaybackPlan): void {
    this.hotSwapCount += 1;
    this.lastHotSwappedPlan = plan;
  }
  public async play(fromSec?: number): Promise<void> {
    this.state = "playing";
    this.playFromSecs.push(fromSec);
  }
  public pause(): number { this.state = "paused"; return 0; }
  public stop(): void { this.state = "stopped"; this.stopCount += 1; }
  public setMixState(mix: MixState): void { this.mix = mix; }
  public setStagePosition(_partId: string, _pos: StagePosition): void {}
  public setLoopBracket(_loop: LoopBracket | null): void {}
  public setTempoTrainer(_config: TempoTrainerConfig): void {}
  public auditionChord(_pitches: readonly number[], _partRole?: PartRole, timbre?: PartTimbrePlan): void {
    this.lastAuditionTimbre = timbre;
  }
  public getBackendMode(): AudioBackendMode { return "synth-fallback"; }
  public getTransportState(): TransportState { return this.state; }
  public onPlayhead(cb: (f: PlayheadFrame) => void): () => void { this.playheadCbs.add(cb); return () => this.playheadCbs.delete(cb); }
  public onRateChange(): () => void { return () => {}; }
  public onEnded(): () => void { return () => {}; }
  public onBackendChange(): () => void { return () => {}; }
  public emitPlayhead(f: PlayheadFrame): void { for (const cb of this.playheadCbs) cb(f); }
  public dispose(): void {}
}

export class FakeFiles implements BrowserFilePort {
  public downloaded: { name: string; content: string | Uint8Array; mimeType?: string }[] = [];
  public copied: string[] = [];
  public dirty = false;
  public lastPickAccept: string | null = null;
  public nextPick: PickedBinaryFile | null = null;
  public nextPickError: unknown = null;
  public downloadTextFile(name: string, content: string | Uint8Array, mimeType?: string): void {
    this.downloaded.push({ name, content, mimeType });
  }
  public async pickBinaryFile(accept: string): Promise<PickedBinaryFile | null> {
    this.lastPickAccept = accept;
    if (this.nextPickError !== null) {
      const err = this.nextPickError;
      this.nextPickError = null;
      throw err;
    }
    const picked = this.nextPick;
    this.nextPick = null;
    return picked;
  }
  public async copyToClipboard(text: string): Promise<boolean> { this.copied.push(text); return true; }
  public setDirtyUnloadGuard(isDirty: boolean): void { this.dirty = isDirty; }
}

export class FakeUi implements UiInteractionPort {
  public clearedHash = false;
  public focusCanvas(): void {}
  public isEditingTextInput(): boolean { return false; }
  public confirmDiscardUnsaved(): boolean { return true; }
  public clearLocationHash(): void { this.clearedHash = true; }
}

export class FakeTimbreStorage implements TimbreStoragePort {
  public presets: readonly CustomTimbrePreset[] = [];
  public saveCount = 0;

  public constructor(initial: readonly CustomTimbrePreset[] = []) {
    this.presets = [...initial];
  }

  public loadCustomTimbres(): readonly CustomTimbrePreset[] {
    return this.presets;
  }

  public saveCustomTimbres(presets: readonly CustomTimbrePreset[]): void {
    this.presets = [...presets];
    this.saveCount += 1;
  }
}

export class FakeStemExporter implements StemExportPort {
  public requests: StemExportRequest[] = [];
  public wavBytes: Uint8Array = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00,
    0x57, 0x41, 0x56, 0x45,
  ]);
  public throwError: Error | null = null;
  public onRender: ((request: StemExportRequest) => void) | null = null;

  public renderStem(request: StemExportRequest): StemExportResult {
    this.requests.push(request);
    this.onRender?.(request);
    if (this.throwError) {
      throw this.throwError;
    }
    return {
      wavBytes: this.wavBytes,
      sampleRate: request.sampleRate ?? 22050,
      channels: 2,
      frameCount: 64,
      durationSec: 2.4,
      peakLinear: 0.5,
    };
  }
}

export class FakeAgentBridge implements AgentBridgePort {
  public validateResult: AgentValidationResult | null = null;
  public compilePlaybackResult: AgentCompilePlaybackResult | null = null;
  public byokResult: ByokComposeResult = { ok: true, replyText: '[{"type":"SetTempo","bpm":112}]' };
  public validateCalls: AgentBridgeValidateRequest[] = [];
  public compileCalls = 0;
  public byokCalls: AgentByokComposeRequest[] = [];

  public validateReply(req: AgentBridgeValidateRequest): AgentValidationResult {
    this.validateCalls.push(req);
    if (this.validateResult) return this.validateResult;
    const proposedScore: ScoreDTO =
      req.proposal.kind === "full-score" ? req.proposal.score : req.currentScore;
    return {
      ok: true,
      proposal: req.proposal,
      proposedScore,
      diagnostics: [],
      affectedMeasureIds: proposedScore.measureMap.map((m) => m.measureId),
      createdEventIds: [],
      changed: true,
    };
  }

  public compileProposedPlayback(_proposedScore: ScoreDTO): AgentCompilePlaybackResult {
    this.compileCalls += 1;
    if (this.compilePlaybackResult) return this.compilePlaybackResult;
    return {
      ok: true,
      plan: {
        scoreRevision: 99,
        tempoBpm: 112,
        totalDurationBeat: { num: 1, den: 1 },
        totalDurationSec: 2.0,
        events: [],
        playheadSpans: [
          {
            eventId: "e_s1",
            partId: "p_s",
            staffId: "s_s",
            measureId: "m1",
            startBeat: { num: 0, den: 1 },
            durationBeat: { num: 1, den: 1 },
            startSec: 0,
            durationSec: 2.0,
          },
        ],
        measureSpans: [],
      },
    };
  }

  public async composeWithByok(req: AgentByokComposeRequest): Promise<ByokComposeResult> {
    this.byokCalls.push(req);
    return this.byokResult;
  }
}

export class FakeBarReviewStore implements BarReviewOverlayPort {
  private reviews: BarReviewMap = Object.freeze({});
  private readonly listeners = new Set<(reviews: BarReviewMap) => void>();

  public getReviews(): BarReviewMap {
    return this.reviews;
  }

  public setReviews(items: readonly BarReviewItem[]): BarReviewMap {
    const map: Record<string, BarReviewItem[]> = {};
    for (const item of items) {
      const list = map[item.measureId] ?? [];
      list.push(item);
      map[item.measureId] = list;
    }
    this.reviews = Object.freeze(map);
    for (const cb of this.listeners) cb(this.reviews);
    return this.reviews;
  }

  public clear(): void {
    this.reviews = Object.freeze({});
    for (const cb of this.listeners) cb(this.reviews);
  }

  public subscribe(listener: (reviews: BarReviewMap) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
