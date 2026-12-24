package session_test

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

type detPRNG uint64

func (r *detPRNG) next() uint64 {
	x := uint64(*r)
	x ^= x << 13
	x ^= x >> 7
	x ^= x << 17
	*r = detPRNG(x)
	return x
}

func TestPropertyReconcileSpans(t *testing.T) {
	sess, err := session.NewPreset(score.PresetSATBChoir, score.Config{Measures: 4})
	if err != nil {
		t.Fatalf("NewPreset failed: %v", err)
	}
	rng := detPRNG(0x5A7B2026)
	steps := []note.PitchStep{note.StepC, note.StepD, note.StepE, note.StepF, note.StepG, note.StepA, note.StepB}
	durs := []measure.Fraction{
		measure.MustFraction(1, 8),
		measure.MustFraction(1, 4),
		measure.MustFraction(3, 8),
		measure.MustFraction(1, 2),
	}

	assertInvariants := func(iter int) {
		t.Helper()
		snap := sess.Snapshot()
		if err := snap.Validate(); err != nil {
			t.Fatalf("iter %d: Score.Validate failed: %v", iter, err)
		}
		validEvents := make(map[score.NodeID]bool)
		for _, p := range snap.Parts {
			for _, st := range p.Staves {
				for _, m := range st.Measures {
					for _, v := range m.Voices {
						for _, ev := range v.Events {
							validEvents[score.NodeID(ev.EventID)] = true
						}
					}
				}
			}
		}
		for _, sp := range snap.Spans {
			if !validEvents[sp.StartEventID] {
				t.Fatalf("iter %d: dangling span startEventId %s", iter, sp.StartEventID)
			}
			if sp.EndEventID != "" && !validEvents[sp.EndEventID] {
				t.Fatalf("iter %d: dangling span endEventId %s", iter, sp.EndEventID)
			}
		}
	}

	for iter := 0; iter < 600; iter++ {
		snap := sess.Snapshot()
		pIdx := int(rng.next() % uint64(len(snap.Parts)))
		st := snap.Parts[pIdx].Staves[0]
		mIdx := int(rng.next() % uint64(len(st.Measures)))
		m := st.Measures[mIdx]
		v := m.Voices[0]
		op := rng.next() % 9

		switch op {
		case 0, 1: // PutEvent with AutoTie
			off := measure.MustFraction(int64(rng.next()%4), 4)
			dur := durs[rng.next()%uint64(len(durs))]
			step := steps[rng.next()%uint64(len(steps))]
			_, _ = sess.Dispatch(score.PutEventCommand{
				MeasureID: m.MeasureID, VoiceID: score.NodeID(v.VoiceID),
				Offset: off, Kind: note.KindNote, Duration: dur,
				PitchInput: &note.PitchInput{Step: step}, AutoTie: true,
			})
		case 2: // Put Rest overwriting note
			off := measure.MustFraction(int64(rng.next()%4), 4)
			_, _ = sess.Dispatch(score.PutEventCommand{
				MeasureID: m.MeasureID, VoiceID: score.NodeID(v.VoiceID),
				Offset: off, Kind: note.KindRest, Duration: measure.MustFraction(1, 4),
			})
		case 3: // DeleteEvent
			ev := v.Events[rng.next()%uint64(len(v.Events))]
			_, _ = sess.Dispatch(score.DeleteEventCommand{
				MeasureID: m.MeasureID, VoiceID: score.NodeID(v.VoiceID), EventID: score.NodeID(ev.EventID),
			})
		case 4: // TransposeEvent
			ev := v.Events[rng.next()%uint64(len(v.Events))]
			_, _ = sess.Dispatch(score.TransposeEventCommand{
				MeasureID: m.MeasureID, VoiceID: score.NodeID(v.VoiceID), EventID: score.NodeID(ev.EventID), DiatonicSteps: 1,
			})
		case 5: // Resize duration
			ev := v.Events[rng.next()%uint64(len(v.Events))]
			dur := durs[rng.next()%uint64(len(durs))]
			_, _ = sess.Dispatch(score.SetEventDurationCommand{
				MeasureID: m.MeasureID, VoiceID: score.NodeID(v.VoiceID), EventID: score.NodeID(ev.EventID), Duration: dur,
			})
		case 6: // Add Slur or Dynamic between notes in same staff
			var noteIDs []score.NodeID
			for _, bm := range st.Measures {
				for _, bev := range bm.Voices[0].Events {
					if bev.IsNote() {
						noteIDs = append(noteIDs, score.NodeID(bev.EventID))
					}
				}
			}
			if len(noteIDs) >= 2 {
				_, _ = sess.Dispatch(score.AddSpanCommand{
					Span: score.Span{Kind: score.SpanSlur, StaffID: st.StaffID, VoiceSlot: 0, StartEventID: noteIDs[0], EndEventID: noteIDs[len(noteIDs)-1]},
				})
			} else if len(noteIDs) == 1 {
				_, _ = sess.Dispatch(score.AddSpanCommand{
					Span: score.Span{Kind: score.SpanDynamic, StaffID: st.StaffID, StartEventID: noteIDs[0], Level: score.DynMF},
				})
			}
		case 7: // Append or Delete measure
			if len(snap.MeasureMap) < 8 {
				_, _ = sess.Dispatch(score.AppendMeasureCommand{AfterMeasureID: m.MeasureID})
			} else {
				_, _ = sess.Dispatch(score.DeleteMeasureCommand{MeasureID: m.MeasureID})
			}
		case 8: // Undo / Redo
			if rng.next()%2 == 0 {
				_, _ = sess.Undo()
			} else {
				_, _ = sess.Redo()
			}
		}
		assertInvariants(iter)
	}

	if _, err := sess.ResetPreset(score.PresetSATBPiano); err != nil {
		t.Fatalf("ResetPreset failed: %v", err)
	}
	assertInvariants(601)
}
