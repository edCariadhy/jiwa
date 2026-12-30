import { Rational } from "../../contracts";
import type { EditorAction, EditorSnapshot } from "./actions";
import { CursorPosition } from "./cursor";
import type { EditorEffect } from "./effects";
import { GraceTupletPolicy } from "./graceTupletPolicy";
import { Selection2D } from "./selection2d";
import { RequiresStopBeforeEditSpec } from "./specifications";

export type NavigationAction = Extract<
  EditorAction,
  | { type: "PointerClickEvent" }
  | { type: "MoveSelection" }
  | { type: "MoveBoundary" }
  | { type: "StepStaff" }
  | { type: "ExtendSelection" }
  | { type: "SelectVerticalSlice" }
  | { type: "SelectVoicePhrase" }
  | { type: "PointerDragSelection" }
  | { type: "CycleVoiceSlot" }
>;

export interface NavigationTransition {
  readonly state: EditorSnapshot;
  readonly effects: readonly EditorEffect[];
}

const STOP_BEFORE_EDIT_SPEC = new RequiresStopBeforeEditSpec();

function stopIfPaused(snap: EditorSnapshot, effects: EditorEffect[]): EditorSnapshot {
  if (!STOP_BEFORE_EDIT_SPEC.isSatisfiedBy(snap.transport)) return snap;
  effects.push({ type: "StopPlayback" });
  return { ...snap, transport: "Stopped", pausedSec: 0, activePlayheadFrame: null, loopRepCount: 1 };
}

/**
 * Pure domain policy handling canvas navigation, selection extension, and voice cycling.
 */
export class NavigationPolicy {
  public static applyAction(action: NavigationAction, snap: EditorSnapshot): NavigationTransition {
    const score = snap.score;
    if (!score) return { state: snap, effects: [] };
    const effects: EditorEffect[] = [];

    switch (action.type) {
      case "PointerClickEvent": {
        const loc = CursorPosition.findEventById(score, action.eventId);
        if (!loc) return { state: snap, effects };
        return {
          state: { ...snap, substate: "Navigate", cursor: GraceTupletPolicy.slotForEvent(loc), selection: Selection2D.single(score, action.eventId) },
          effects: [{ type: "RenderOverlay" }, { type: "FocusCanvas" }],
        };
      }
      case "MoveSelection": {
        const next = stopIfPaused(snap, effects);
        const curId = next.selection?.primaryEventId ?? next.cursor.resolveEventAt(score)?.event.eventId;
        const loc = curId
          ? (action.byMeasure ? CursorPosition.stepMeasure(score, curId, action.delta) : CursorPosition.stepEvent(score, curId, action.delta))
          : null;
        if (!loc) return { state: next, effects };
        return {
          state: { ...next, substate: "Navigate", chordInputMode: false, cursor: GraceTupletPolicy.slotForEvent(loc), selection: Selection2D.single(score, loc.event.eventId) },
          effects: [...effects, { type: "RenderOverlay" }, { type: "ScrollEventIntoView", eventId: loc.event.eventId }],
        };
      }
      case "MoveBoundary": {
        const all = CursorPosition.flattenEvents(score, snap.cursor.staffId ?? undefined, snap.cursor.voiceSlot);
        const loc = action.boundary === "start" ? all[0] : all[all.length - 1];
        if (!loc) return { state: snap, effects };
        return {
          state: {
            ...snap,
            cursor: CursorPosition.slot(loc.partId, loc.staffId, loc.voiceSlot, loc.voiceId, loc.measureId, loc.offset),
            selection: snap.substate === "Navigate" ? Selection2D.single(score, loc.event.eventId) : null,
          },
          effects: [{ type: "RenderOverlay" }, { type: "ScrollEventIntoView", eventId: loc.event.eventId }],
        };
      }
      case "StepStaff": {
        if (!snap.cursor.staffId) return { state: snap, effects };
        const mIdx = snap.cursor.measureId ? Math.max(0, score.measureMap.findIndex((m) => m.measureId === snap.cursor.measureId)) : 0;
        const loc = CursorPosition.stepStaff(score, snap.cursor.staffId, mIdx, snap.cursor.offset ?? Rational.ZERO, action.delta, snap.cursor.voiceSlot);
        if (!loc) return { state: snap, effects };
        return {
          state: {
            ...snap,
            cursor: CursorPosition.slot(loc.partId, loc.staffId, loc.voiceSlot, loc.voiceId, loc.measureId, loc.offset),
            selection: snap.substate === "Navigate" ? Selection2D.single(score, loc.event.eventId) : null,
            shadowManualOverrideOffset: null,
          },
          effects: [{ type: "RenderOverlay" }],
        };
      }
      case "ExtendSelection": {
        if (!snap.selection) return { state: snap, effects };
        const selection = action.axis === "horizontal"
          ? snap.selection.extendHorizontal(score, action.delta)
          : snap.selection.extendVertical(score, action.delta);
        return { state: { ...snap, substate: "Navigate", selection }, effects: [{ type: "RenderOverlay" }] };
      }
      case "SelectVerticalSlice": {
        if (!snap.cursor.measureId || !snap.cursor.offset) return { state: snap, effects };
        return {
          state: { ...snap, substate: "Navigate", selection: Selection2D.verticalSlice(score, snap.cursor.measureId, snap.cursor.offset) },
          effects: [{ type: "RenderOverlay" }],
        };
      }
      case "SelectVoicePhrase": {
        if (!snap.cursor.staffId || !snap.cursor.measureId) return { state: snap, effects };
        return {
          state: { ...snap, substate: "Navigate", selection: Selection2D.voicePhrase(score, snap.cursor.staffId, snap.cursor.measureId, snap.cursor.voiceSlot) },
          effects: [{ type: "RenderOverlay" }],
        };
      }
      case "PointerDragSelection": {
        const sLoc = CursorPosition.findEventById(score, action.startEventId);
        const eLoc = CursorPosition.findEventById(score, action.endEventId);
        if (!sLoc || !eLoc) return { state: snap, effects };
        return {
          state: { ...snap, substate: "Navigate", selection: Selection2D.regionBlock(score, action.staffIndices, sLoc, eLoc) },
          effects: [{ type: "RenderOverlay" }],
        };
      }
      case "CycleVoiceSlot": {
        const cycled = snap.cursor.toggleVoiceSlot(score);
        if (cycled.equals(snap.cursor)) {
          return { state: snap, effects: [{ type: "AnnouncePolite", message: "Only 1 voice in this measure. Press Shift+V to add a voice." }] };
        }
        return { state: { ...snap, cursor: cycled }, effects: [{ type: "RenderOverlay" }] };
      }
    }
  }
}
