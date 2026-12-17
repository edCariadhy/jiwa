import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type {
  Command,
  DispatchResult,
  HistoryMeta,
  MeasureDTO,
  MeasureMetaDTO,
  PlaybackPlan,
  Pitch,
  PitchStep,
  ScoreDTO,
} from "../../../contracts";
import { EditorSessionFactory } from "../editorSession";
import { KeyIntentPolicy } from "../keyIntentPolicy";
import { RationalOffset } from "../rational";

interface HappyBirthdayFixture {
  readonly setup: {
    readonly title: string;
    readonly keySignature: { readonly fifths: number; readonly mode: "major" };
    readonly timeSignature: { readonly beats: number; readonly beatType: number };
    readonly pickupDuration: { readonly num: number; readonly den: number };
    readonly tempo: { readonly beatUnit: { readonly num: number; readonly den: number }; readonly bpm: number };
    readonly initialMeasures: number;
  };
  readonly keyboardScript: readonly string[];
  readonly expectedKeystrokeCount: number;
  readonly expectedScoreSummary: {
    readonly measureCount: number;
    readonly pitchedNoteCount: number;
    readonly totalEventCount: number;
  };
}

/**
 * Minimal deterministic in-memory ScoreDTO simulator used strictly in domain unit tests
 * to replay EditorSession commands and verify exact state transitions.
 */
class MiniScoreSimulator {
  private nextId = 15;
  private revision = 0;
  private cleanRevision = 0;
  private score: ScoreDTO;

  public constructor() {
    this.score = {
      schemaVersion: "1.0",
      nextId: 15,
      metadata: { title: "Untitled", composer: "" },
      measureMap: [
        {
          measureId: "m_1",
          index: 0,
          timeSignature: { beats: 4, beatType: 4 },
          keySignature: { fifths: 0, mode: "major" },
          tempo: { beatUnit: { num: 1, den: 4 }, bpm: 120 },
        },
        { measureId: "m_2", index: 1 },
        { measureId: "m_3", index: 2 },
        { measureId: "m_4", index: 3 },
      ],
      parts: [
        {
          partId: "p_1",
          name: "Melody",
          staves: [
            {
              staffId: "s_1",
              clef: "treble",
              measures: [
                { measureId: "m_1", voices: [{ voiceId: "v_1", events: [{ eventId: "e_1", kind: "rest", duration: { num: 1, den: 1 } }] }] },
                { measureId: "m_2", voices: [{ voiceId: "v_2", events: [{ eventId: "e_2", kind: "rest", duration: { num: 1, den: 1 } }] }] },
                { measureId: "m_3", voices: [{ voiceId: "v_3", events: [{ eventId: "e_3", kind: "rest", duration: { num: 1, den: 1 } }] }] },
                { measureId: "m_4", voices: [{ voiceId: "v_4", events: [{ eventId: "e_4", kind: "rest", duration: { num: 1, den: 1 } }] }] },
              ],
            },
          ],
        },
      ],
    };
  }

  public getScore(): ScoreDTO {
    return this.score;
  }

  public getHistory(): HistoryMeta {
    return {
      revision: this.revision,
      cleanRevision: this.cleanRevision,
      isDirty: this.revision !== this.cleanRevision,
      canUndo: this.revision > 0,
      canRedo: false,
    };
  }

  public dispatch(cmd: Command): DispatchResult {
    const measures = [...this.score.parts[0]!.staves[0]!.measures];
    const map = [...this.score.measureMap];
    const rootTs = map[0]!.timeSignature ?? { beats: 4, beatType: 4 };

    const makeRest = (dur: { num: number; den: number }) => ({
      eventId: `e_${this.nextId++}`,
      kind: "rest" as const,
      duration: dur,
    });

    const normalizeMeasure = (mMeta: MeasureMetaDTO, mDto: MeasureDTO, insertAt?: { offset: RationalOffset; dur: RationalOffset; ev: MeasureDTO["voices"][0]["events"][number] }): MeasureDTO => {
      const cap = RationalOffset.effectiveCapacity(mMeta, rootTs);
      const events = [...mDto.voices[0]!.events];
      if (!insertAt) {
        return {
          ...mDto,
          voices: [{ voiceId: mDto.voices[0]!.voiceId, events: [makeRest(cap.toFractionDTO())] }],
        };
      }
      const nextEvents: typeof events = [];
      let cur = RationalOffset.ZERO;
      let inserted = false;
      for (const ev of events) {
        const d = RationalOffset.fromFraction(ev.duration);
        const end = cur.add(d);
        if (cur.equals(insertAt.offset) && !inserted) {
          nextEvents.push(insertAt.ev);
          inserted = true;
          const rem = end.sub(insertAt.offset.add(insertAt.dur));
          if (rem.isPositive()) {
            nextEvents.push(makeRest(rem.toFractionDTO()));
          }
        } else if (cur.lt(insertAt.offset.add(insertAt.dur)) && end.gt(insertAt.offset)) {
          if (!inserted) {
            nextEvents.push(insertAt.ev);
            inserted = true;
          }
        } else {
          nextEvents.push(ev);
        }
        cur = end;
      }
      if (!inserted) nextEvents.push(insertAt.ev);
      return { ...mDto, voices: [{ voiceId: mDto.voices[0]!.voiceId, events: nextEvents }] };
    };

    if (cmd.type === "SetMetadata") {
      this.revision++;
      this.score = {
        ...this.score,
        metadata: {
          title: cmd.title ?? this.score.metadata.title,
          composer: cmd.composer ?? this.score.metadata.composer,
        },
      };
      return { ok: true, history: this.getHistory(), affectedMeasureIds: [], fullScore: this.score };
    }

    if (cmd.type === "SetKeySignature") {
      this.revision++;
      map[0] = { ...map[0]!, keySignature: { fifths: cmd.fifths, mode: cmd.mode } };
      this.score = { ...this.score, measureMap: map };
      return { ok: true, history: this.getHistory(), affectedMeasureIds: [], fullScore: this.score };
    }

    if (cmd.type === "SetTempo") {
      this.revision++;
      map[0] = { ...map[0]!, tempo: { beatUnit: { num: 1, den: 4 }, bpm: cmd.bpm } };
      this.score = { ...this.score, measureMap: map };
      return { ok: true, history: this.getHistory(), affectedMeasureIds: [], fullScore: this.score };
    }

    if (cmd.type === "SetTimeSignature") {
      this.revision++;
      const newRootTs = { beats: cmd.beats, beatType: cmd.beatType };
      map[0] = { ...map[0]!, timeSignature: newRootTs };
      for (let i = 0; i < measures.length; i++) {
        const cap = RationalOffset.effectiveCapacity(map[i]!, newRootTs);
        measures[i] = {
          ...measures[i]!,
          voices: [{ voiceId: measures[i]!.voices[0]!.voiceId, events: [makeRest(cap.toFractionDTO())] }],
        };
      }
      this.score = {
        ...this.score,
        nextId: this.nextId,
        measureMap: map,
        parts: [{ ...this.score.parts[0]!, staves: [{ ...this.score.parts[0]!.staves[0]!, measures }] }],
      };
      return { ok: true, history: this.getHistory(), affectedMeasureIds: map.map((m) => m.measureId), fullScore: this.score };
    }

    if (cmd.type === "SetPickupDuration") {
      this.revision++;
      map[0] = { ...map[0]!, capacityOverride: cmd.capacityOverride ?? undefined };
      measures[0] = normalizeMeasure(map[0]!, measures[0]!);
      this.score = {
        ...this.score,
        nextId: this.nextId,
        measureMap: map,
        parts: [{ ...this.score.parts[0]!, staves: [{ ...this.score.parts[0]!.staves[0]!, measures }] }],
      };
      return { ok: true, history: this.getHistory(), affectedMeasureIds: [map[0]!.measureId], fullScore: this.score };
    }

    if (cmd.type === "PutEvent") {
      const mIdx = map.findIndex((m) => m.measureId === cmd.measureId);
      const mMeta = map[mIdx]!;
      const cap = RationalOffset.effectiveCapacity(mMeta, rootTs);
      const off = RationalOffset.fromFraction(cmd.offset);
      const dur = RationalOffset.fromFraction(cmd.duration);
      if (off.add(dur).gt(cap)) {
        return {
          ok: false,
          history: this.getHistory(),
          error: {
            code: "ErrBarOverflow",
            message: "Bar overflow",
            overflow: {
              measureId: cmd.measureId,
              voiceId: cmd.voiceId,
              offset: cmd.offset,
              attemptedDuration: cmd.duration,
              remainingCapacity: cap.sub(off).toFractionDTO(),
            },
          },
        };
      }
      this.revision++;
      const createdId = `e_${this.nextId++}`;
      const pitch: Pitch = cmd.pitch ?? { step: cmd.pitchInput!.step, alter: 0, octave: 4 };
      const ev = cmd.kind === "note"
        ? { eventId: createdId, kind: "note" as const, duration: cmd.duration, pitch }
        : { eventId: createdId, kind: "rest" as const, duration: cmd.duration };
      measures[mIdx] = normalizeMeasure(mMeta, measures[mIdx]!, { offset: off, dur, ev });
      this.score = {
        ...this.score,
        nextId: this.nextId,
        parts: [{ ...this.score.parts[0]!, staves: [{ ...this.score.parts[0]!.staves[0]!, measures }] }],
      };
      return { ok: true, history: this.getHistory(), affectedMeasureIds: [cmd.measureId], createdEventId: createdId, fullScore: this.score };
    }

    if (cmd.type === "AppendMeasureAndPutEvent") {
      this.revision++;
      const newMId = `m_${this.nextId++}`;
      const newVId = `v_${this.nextId++}`;
      const createdId = `e_${this.nextId++}`;
      const newMeta: MeasureMetaDTO = { measureId: newMId, index: map.length };
      const cap = RationalOffset.effectiveCapacity(newMeta, rootTs);
      const dur = RationalOffset.fromFraction(cmd.duration);
      const pitch: Pitch = cmd.pitch ?? { step: cmd.pitchInput!.step, alter: 0, octave: 4 };
      const ev = cmd.kind === "note"
        ? { eventId: createdId, kind: "note" as const, duration: cmd.duration, pitch }
        : { eventId: createdId, kind: "rest" as const, duration: cmd.duration };
      const rem = cap.sub(dur);
      const evs = rem.isPositive() ? [ev, makeRest(rem.toFractionDTO())] : [ev];
      map.push(newMeta);
      measures.push({ measureId: newMId, voices: [{ voiceId: newVId, events: evs }] });
      this.score = {
        ...this.score,
        nextId: this.nextId,
        measureMap: map,
        parts: [{ ...this.score.parts[0]!, staves: [{ ...this.score.parts[0]!.staves[0]!, measures }] }],
      };
      return { ok: true, history: this.getHistory(), affectedMeasureIds: [newMId], createdEventId: createdId, fullScore: this.score };
    }

    if (cmd.type === "TransposeEvent") {
      this.revision++;
      const mIdx = map.findIndex((m) => m.measureId === cmd.measureId);
      const m = measures[mIdx]!;
      const evs = m.voices[0]!.events.map((e) => {
        if (e.eventId !== cmd.eventId || e.kind !== "note") return e;
        return {
          ...e,
          pitch: {
            ...e.pitch,
            octave: e.pitch.octave + (cmd.octaves ?? 0),
          },
        };
      });
      measures[mIdx] = { ...m, voices: [{ ...m.voices[0]!, events: evs }] };
      this.score = {
        ...this.score,
        parts: [{ ...this.score.parts[0]!, staves: [{ ...this.score.parts[0]!.staves[0]!, measures }] }],
      };
      return { ok: true, history: this.getHistory(), affectedMeasureIds: [cmd.measureId], fullScore: this.score };
    }

    return { ok: true, history: this.getHistory(), affectedMeasureIds: [], fullScore: this.score };
  }

  public markClean(): HistoryMeta {
    this.cleanRevision = this.revision;
    return this.getHistory();
  }
}

describe("EditorSession Aggregate Root", () => {
  it("boots from Booting -> NoteEntry (NewClean, Bar 0 Beat 0, 1/4 duration)", () => {
    const sim = new MiniScoreSimulator();
    const session = EditorSessionFactory.createBooting();
    expect(session.getSnapshot().mode).toBe("Booting");

    // Pre-boot input is ignored safely
    const preBoot = session.applyAction({ type: "EnterPitch", step: "C" });
    expect(preBoot.effects).toEqual([]);
    expect(session.getSnapshot().mode).toBe("Booting");

    const boot = session.applyAction({
      type: "BootSucceeded",
      score: sim.getScore(),
      history: sim.getHistory(),
    });
    const snap = session.getSnapshot();
    expect(snap.mode).toBe("NoteEntry");
    expect(snap.cursor.isGhostEnd()).toBe(false);
    expect(snap.cursor.measureId).toBe("m_1");
    expect(snap.cursor.offset?.toDisplayString()).toBe("0/1");
    expect(snap.durationSelection.slot).toBe("4");
    expect(session.derivePersistenceBadge()).toBe("NewClean");
    expect(boot.effects.map((e) => e.type)).toEqual([
      "RenderScore",
      "SyncUnloadGuard",
      "FocusCanvas",
    ]);
  });

  it("replays the 39-key Happy Birthday fixture preserving GhostEndCursor + lastEnteredEventId continuity", () => {
    const fixturePath = resolve(
      process.cwd(),
      "../docs/epics/single-score-mvp/fixtures/happy-birthday.fixture.json",
    );
    const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as HappyBirthdayFixture;
    expect(fixture.keyboardScript).toHaveLength(fixture.expectedKeystrokeCount);

    const sim = new MiniScoreSimulator();
    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: sim.getScore(),
      history: sim.getHistory(),
    });

    const runSetup = (action: Parameters<typeof session.applyAction>[0]) => {
      const out = session.applyAction(action);
      for (const eff of out.effects) {
        if (eff.type === "DispatchCommand") {
          const res = sim.dispatch(eff.command);
          session.handleDispatchResult(eff.origin, res);
        }
      }
    };

    runSetup({ type: "SetMetadata", title: fixture.setup.title });
    runSetup({ type: "SetKeySignature", ...fixture.setup.keySignature });
    runSetup({ type: "SetTimeSignature", ...fixture.setup.timeSignature });
    runSetup({ type: "SetPickupDuration", capacityOverride: fixture.setup.pickupDuration });
    runSetup({ type: "SetTempo", bpm: fixture.setup.tempo.bpm });

    const policy = new KeyIntentPolicy();
    const emittedCommands: Command[] = [];

    for (const token of fixture.keyboardScript) {
      const isShiftUp = token === "Shift+ArrowUp";
      const snap = session.getSnapshot();
      const intent = policy.resolve(
        {
          key: isShiftUp ? "ArrowUp" : token,
          code: "",
          shiftKey: isShiftUp,
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          isEditingTextInput: false,
        },
        snap.mode,
        snap.shortcutModalOpen,
      );
      expect(intent.action).not.toBeNull();
      const out = session.applyAction(intent.action!);
      for (const eff of out.effects) {
        if (eff.type === "DispatchCommand") {
          emittedCommands.push(eff.command);
          const res = sim.dispatch(eff.command);
          expect(res.ok).toBe(true);
          session.handleDispatchResult(eff.origin, res);
        }
      }
    }

    const finalScore = session.getSnapshot().score!;
    expect(finalScore.measureMap).toHaveLength(fixture.expectedScoreSummary.measureCount);
    const allEvents = finalScore.parts[0]!.staves[0]!.measures.flatMap((m) => m.voices[0]!.events);
    expect(allEvents).toHaveLength(fixture.expectedScoreSummary.totalEventCount);
    expect(allEvents.filter((e) => e.kind === "note")).toHaveLength(
      fixture.expectedScoreSummary.pitchedNoteCount,
    );
    // Verify ghost-end atomic commands were emitted at bars 5..9
    expect(
      emittedCommands.filter((c) => c.type === "AppendMeasureAndPutEvent").length,
    ).toBe(5);
    // Verify Shift+ArrowUp immediately after Bar 4's D transposed Bar 4's D (before AppendMeasureAndPutEvent created Bar 5)
    const firstTransposeIdx = emittedCommands.findIndex((c) => c.type === "TransposeEvent");
    const firstAppendIdx = emittedCommands.findIndex((c) => c.type === "AppendMeasureAndPutEvent");
    expect(firstTransposeIdx).toBeGreaterThan(-1);
    expect(firstTransposeIdx).toBeLessThan(firstAppendIdx);
    expect(session.derivePersistenceBadge()).toBe("Dirty");
  });

  it("enforces zero-mutation ErrBarOverflow, Playing read-only guard, Paused stale-playhead cancel, and LoadFailed isolation", () => {
    const sim = new MiniScoreSimulator();
    const session = EditorSessionFactory.createBooting();
    session.applyAction({
      type: "BootSucceeded",
      score: sim.getScore(),
      history: sim.getHistory(),
    });

    // Advance cursor to beat 3/4 via 3 quarter notes
    for (const step of ["C", "D", "E"] as PitchStep[]) {
      const out = session.applyAction({ type: "EnterPitch", step });
      const cmdEff = out.effects.find((e) => e.type === "DispatchCommand");
      if (cmdEff && cmdEff.type === "DispatchCommand") {
        session.handleDispatchResult(cmdEff.origin, sim.dispatch(cmdEff.command));
      }
    }
    const cursorBeforeOverflow = session.getSnapshot().cursor;
    const revBeforeOverflow = session.getSnapshot().history.revision;

    // Attempt 1/2 note on remaining 1/4 capacity -> ErrBarOverflow
    session.applyAction({ type: "SelectDuration", slot: "5" });
    const overflowReq = session.applyAction({ type: "EnterPitch", step: "F" });
    const overflowCmd = overflowReq.effects.find((e) => e.type === "DispatchCommand");
    expect(overflowCmd?.type).toBe("DispatchCommand");
    if (overflowCmd?.type === "DispatchCommand") {
      const res = sim.dispatch(overflowCmd.command);
      expect(res.ok).toBe(false);
      const failOut = session.handleDispatchResult(overflowCmd.origin, res);
      expect(session.getSnapshot().cursor.equals(cursorBeforeOverflow)).toBe(true);
      expect(session.getSnapshot().history.revision).toBe(revBeforeOverflow);
      expect(session.getSnapshot().overflowFeedback).not.toBeNull();
      expect(failOut.effects.some((e) => e.type === "TriggerOverflowFlash")).toBe(true);
      expect(failOut.effects.some((e) => e.type === "AnnounceAssertive")).toBe(true);
      expect(failOut.effects.some((e) => e.type === "RenderScore")).toBe(false);
    }

    // Playing read-only guard (0 DispatchCommand effects)
    const playOut = session.applyAction({ type: "PlayToggle" });
    expect(session.getSnapshot().mode).toBe("Playing");
    expect(playOut.effects[0]?.type).toBe("SyncUnlockAudio");

    for (const blockedAction of [
      { type: "EnterPitch" as const, step: "G" as const },
      { type: "EnterRest" as const },
      { type: "BackspaceEvent" as const },
      { type: "DeleteEvent" as const },
      { type: "Undo" as const },
    ]) {
      const blocked = session.applyAction(blockedAction);
      expect(blocked.effects.some((e) => e.type === "DispatchCommand")).toBe(false);
      expect(session.getSnapshot().mode).toBe("Playing");
    }

    // Tab visibility hidden -> Paused
    const visOut = session.applyAction({ type: "VisibilityHidden" });
    expect(session.getSnapshot().mode).toBe("Paused");
    expect(visOut.effects.some((e) => e.type === "PausePlayback")).toBe(true);

    // Paused -> EnterNoteEntry cancels stale playhead first
    const resumeEditOut = session.applyAction({ type: "EnterNoteEntry" });
    expect(session.getSnapshot().mode).toBe("NoteEntry");
    expect(resumeEditOut.effects[0]?.type).toBe("StopPlayback");

    // LoadFailed preserves active score and cursor 100% untouched
    const scoreBeforeFail = session.getSnapshot().score;
    const cursorBeforeFail = session.getSnapshot().cursor;
    const loadFailOut = session.applyAction({
      type: "LoadFailed",
      error: { code: "ErrSchemaVersion", message: "Unsupported schemaVersion 2.0" },
    });
    expect(session.getSnapshot().score).toBe(scoreBeforeFail);
    expect(session.getSnapshot().cursor.equals(cursorBeforeFail)).toBe(true);
    expect(session.getSnapshot().importError?.code).toBe("ErrSchemaVersion");
    expect(loadFailOut.effects.some((e) => e.type === "AnnounceAssertive")).toBe(true);

    // Play start time computation
    const firstMeasureEvents = session.getSnapshot().score!.parts[0]!.staves[0]!.measures[0]!.voices[0]!.events;
    const firstId = firstMeasureEvents[0]!.eventId;
    const secondId = firstMeasureEvents[1]!.eventId;
    const plan: PlaybackPlan = {
      scoreRevision: session.getSnapshot().history.revision,
      tempoBpm: 120,
      totalDurationBeat: { num: 4, den: 1 },
      totalDurationSec: 8,
      events: [
        {
          eventId: firstId,
          measureId: "m_1",
          startBeat: { num: 0, den: 1 },
          durationBeat: { num: 1, den: 4 },
          startSec: 0,
          durationSec: 0.5,
          isRest: false,
          midiPitch: 60,
          velocity: 90,
        },
        {
          eventId: secondId,
          measureId: "m_1",
          startBeat: { num: 1, den: 4 },
          durationBeat: { num: 1, den: 4 },
          startSec: 0.5,
          durationSec: 0.5,
          isRest: false,
          midiPitch: 62,
          velocity: 90,
        },
      ],
    };
    expect(session.resolvePlayStartSec(plan, { kind: "zero" })).toBe(0);
    expect(session.resolvePlayStartSec(plan, { kind: "paused", sec: 0.35 })).toBe(0.35);
    expect(session.resolvePlayStartSec(plan, { kind: "event", eventId: secondId })).toBe(0.5);
    expect(session.isPlanStale(plan)).toBe(false);
    expect(session.isPlanStale(null)).toBe(true);

    // Capturing StartPlayback target before _mode flips to Playing
    session.applyAction({ type: "PointerClickEvent", eventId: secondId });
    const navPlay = session.applyAction({ type: "PlayToggle" });
    const startEff = navPlay.effects.find((e) => e.type === "StartPlayback");
    expect(startEff?.type === "StartPlayback" && session.resolvePlayStartSec(plan, startEff.target)).toBe(0.5);

    session.applyAction({ type: "PlayToggle" }); // -> Paused
    session.applyAction({ type: "PlaybackPausedSynced", pausedSec: 0.42 });
    const resumePlay = session.applyAction({ type: "PlayToggle" });
    const resumeEff = resumePlay.effects.find((e) => e.type === "StartPlayback");
    expect(resumeEff?.type === "StartPlayback" && session.resolvePlayStartSec(plan, resumeEff.target)).toBe(0.42);
    session.applyAction({ type: "CancelOrNavigate" });

    // DeleteEvent in Measure 2 (voice v_2) preserves v_2 via targetVoiceId
    session.applyAction({ type: "PointerClickEvent", eventId: "e_2" });
    const delOut = session.applyAction({ type: "DeleteEvent" });
    const delCmd = delOut.effects.find((e) => e.type === "DispatchCommand");
    expect(delCmd?.type === "DispatchCommand").toBe(true);
    if (delCmd?.type === "DispatchCommand") {
      expect(delCmd.origin.kind).toBe("delete-event");
      if (delCmd.origin.kind === "delete-event") {
        expect(delCmd.origin.targetVoiceId).toBe("v_2");
      }
      session.handleDispatchResult(delCmd.origin, {
        ok: true,
        history: session.getSnapshot().history,
        affectedMeasureIds: ["m_2"],
        fullScore: {
          ...session.getSnapshot().score!,
          parts: [{
            ...session.getSnapshot().score!.parts[0]!,
            staves: [{
              ...session.getSnapshot().score!.parts[0]!.staves[0]!,
              measures: session.getSnapshot().score!.parts[0]!.staves[0]!.measures.map((m) =>
                m.measureId === "m_2"
                  ? { measureId: "m_2", voices: [{ voiceId: "v_2", events: [{ eventId: "e_99", kind: "rest", duration: { num: 1, den: 1 } }] }] }
                  : m,
              ),
            }],
          }],
        },
      });
      expect(session.getSnapshot().selectedEventId).toBe("e_99");
    }
  });
});
