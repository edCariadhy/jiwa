package core_test

import (
	"errors"
	"math/rand"
	"testing"

	"github.com/jiwa/jiwa/pkg/core"
)

func TestUndoRedoByteEquivalence(t *testing.T) {
	sess := core.NewSession()
	codec := core.CanonicalJSONCodec{}

	title1 := "Etude No. 1"
	comp1 := "Raka"
	if _, err := sess.Dispatch(core.SetMetadataCommand{Title: &title1, Composer: &comp1}); err != nil {
		t.Fatalf("SetMetadata failed: %v", err)
	}

	var cmds []core.Command
	cmds = append(cmds,
		core.SetTimeSignatureCommand{Beats: 3, BeatType: 4},
		core.SetPickupDurationCommand{CapacityOverride: ptrFrac(1, 4)},
		core.SetKeySignatureCommand{Fifths: 1, Mode: "major"},
		core.SetTempoCommand{BPM: 108},
	)

	// Build 50 mixed commands across all 14 types dynamically as we dispatch.
	steps := []core.PitchStep{core.StepG, core.StepA, core.StepB, core.StepC, core.StepD, core.StepE, core.StepF}
	for _, c := range cmds {
		if _, err := sess.Dispatch(c); err != nil {
			t.Fatalf("initial command %s failed: %v", c.CommandType(), err)
		}
	}
	applied := 4

	snap := sess.Snapshot()
	m0 := snap.MeasureMap[0].MeasureID
	v0 := snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID
	res, err := sess.Dispatch(core.PutEventCommand{
		MeasureID: m0, VoiceID: v0, Offset: core.MustFraction(0, 1), Kind: core.KindNote,
		Duration: core.MustFraction(1, 8), PitchInput: &core.PitchInput{Step: core.StepG},
	})
	if err != nil {
		t.Fatalf("PutEvent in pickup failed: %v", err)
	}
	applied++
	ev0 := core.NodeID(res.CreatedEventID)

	// Test SetEventPitch, TransposeEvent, SetEventAccidental, SetEventDuration, DeleteEvent, AppendMeasure, AppendMeasureAndPutEvent, DeleteMeasure.
	extra := []core.Command{
		core.SetEventPitchCommand{MeasureID: m0, VoiceID: v0, EventID: ev0, Pitch: core.Pitch{Step: core.StepG, Alter: 0, Octave: 4}},
		core.TransposeEventCommand{MeasureID: m0, VoiceID: v0, EventID: ev0, DiatonicSteps: 1},
		core.SetEventAccidentalCommand{MeasureID: m0, VoiceID: v0, EventID: ev0, Alter: 1},
		core.SetEventDurationCommand{MeasureID: m0, VoiceID: v0, EventID: ev0, Duration: core.MustFraction(1, 4)},
		core.DeleteEventCommand{MeasureID: m0, VoiceID: v0, EventID: ev0},
		core.AppendMeasureCommand{AfterMeasureID: m0},
	}
	for _, c := range extra {
		if _, err := sess.Dispatch(c); err != nil {
			t.Fatalf("extra cmd %s failed: %v", c.CommandType(), err)
		}
		applied++
	}

	// Fill up to 50 commands total.
	for applied < 50 {
		switch applied % 4 {
		case 0:
			_, err := sess.Dispatch(core.AppendMeasureAndPutEventCommand{
				Kind:       core.KindNote,
				Duration:   core.MustFraction(1, 4),
				PitchInput: &core.PitchInput{Step: steps[applied%len(steps)]},
			})
			if err != nil {
				t.Fatalf("AppendMeasureAndPutEvent failed at %d: %v", applied, err)
			}
		case 1:
			cur := sess.Snapshot()
			last := cur.MeasureMap[len(cur.MeasureMap)-1]
			v := cur.Parts[0].Staves[0].Measures[len(cur.MeasureMap)-1].Voices[0]
			_, err := sess.Dispatch(core.PutEventCommand{
				MeasureID:  last.MeasureID,
				VoiceID:    v.VoiceID,
				Offset:     core.MustFraction(1, 4),
				Kind:       core.KindNote,
				Duration:   core.MustFraction(1, 4),
				PitchInput: &core.PitchInput{Step: steps[(applied+1)%len(steps)]},
			})
			if err != nil {
				t.Fatalf("PutEvent failed at %d: %v", applied, err)
			}
		case 2:
			cur := sess.Snapshot()
			last := cur.MeasureMap[len(cur.MeasureMap)-1]
			v := cur.Parts[0].Staves[0].Measures[len(cur.MeasureMap)-1].Voices[0]
			_, err := sess.Dispatch(core.TransposeEventCommand{
				MeasureID:     last.MeasureID,
				VoiceID:       v.VoiceID,
				EventID:       v.Events[0].EventID,
				DiatonicSteps: 1,
			})
			if err != nil {
				t.Fatalf("TransposeEvent failed at %d: %v", applied, err)
			}
		case 3:
			if applied == 47 {
				cur := sess.Snapshot()
				last := cur.MeasureMap[len(cur.MeasureMap)-1]
				_, err := sess.Dispatch(core.DeleteMeasureCommand{MeasureID: last.MeasureID})
				if err != nil {
					t.Fatalf("DeleteMeasure failed at %d: %v", applied, err)
				}
			} else {
				_, err := sess.Dispatch(core.SetTempoCommand{BPM: 100 + (applied % 40)})
				if err != nil {
					t.Fatalf("SetTempo failed at %d: %v", applied, err)
				}
			}
		}
		applied++
	}

	post50Bytes, err := codec.EncodeScore(sess.Snapshot())
	if err != nil {
		t.Fatalf("EncodeScore failed: %v", err)
	}

	// Undo 50 times (back to clean state where SetMetadata was applied -> wait: SetMetadata was applied BEFORE the 50!).
	for range 50 {
		if _, err := sess.Undo(); err != nil {
			t.Fatalf("Undo failed: %v", err)
		}
	}
	// MarkClean here and test dirty tracking across undo/redo.
	sess.MarkClean()
	if sess.HistoryMeta().IsDirty {
		t.Fatalf("expected IsDirty == false right after MarkClean")
	}

	// Redo 50 times -> must be byte-for-byte identical!
	for range 50 {
		if _, err := sess.Redo(); err != nil {
			t.Fatalf("Redo failed: %v", err)
		}
	}
	if !sess.HistoryMeta().IsDirty {
		t.Fatalf("expected IsDirty == true after 50 redos")
	}
	afterRedoBytes, err := codec.EncodeScore(sess.Snapshot())
	if err != nil {
		t.Fatalf("EncodeScore after redo failed: %v", err)
	}
	if string(post50Bytes) != string(afterRedoBytes) {
		t.Fatalf("AC-8 byte equivalence failed after 50 undos + 50 redos")
	}

	// Undo back to cleanRevision -> IsDirty must become false again!
	for range 50 {
		if _, err := sess.Undo(); err != nil {
			t.Fatalf("Undo back to clean failed: %v", err)
		}
	}
	if sess.HistoryMeta().IsDirty {
		t.Fatalf("expected IsDirty == false after undoing back to cleanRevision")
	}

	// Branch truncation check: edit after partial undo clears redoStack and avoids cleanRevision collision.
	if _, err := sess.Redo(); err != nil {
		t.Fatalf("Redo 1 failed: %v", err)
	}
	if _, err := sess.Undo(); err != nil {
		t.Fatalf("Undo 1 failed: %v", err)
	}
	if !sess.HistoryMeta().CanRedo {
		t.Fatalf("expected CanRedo == true before branch edit")
	}
	if _, err := sess.Dispatch(core.SetTempoCommand{BPM: 132}); err != nil {
		t.Fatalf("branch SetTempo failed: %v", err)
	}
	if sess.HistoryMeta().CanRedo {
		t.Fatalf("expected CanRedo == false after branch truncation")
	}
	if !sess.HistoryMeta().IsDirty {
		t.Fatalf("expected IsDirty == true after branch edit")
	}

	// DeleteMeasure on sole remaining measure returns ErrMinMeasures with undoDepthDelta == 0.
	singleSess := core.NewSessionFromScore(core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{Measures: 1}))
	metaBefore := singleSess.HistoryMeta()
	_, err = singleSess.Dispatch(core.DeleteMeasureCommand{MeasureID: singleSess.Snapshot().MeasureMap[0].MeasureID})
	var domErr *core.DomainError
	if !errors.As(err, &domErr) || domErr.Code != core.ErrMinMeasures {
		t.Fatalf("expected ErrMinMeasures, got %v", err)
	}
	if singleSess.HistoryMeta() != metaBefore {
		t.Fatalf("HistoryMeta changed on ErrMinMeasures")
	}
}

func TestPropertyBarCapacityInvariant(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	spec := core.NewScoreInvariantSpec()

	meters := []struct {
		ts     core.TimeSignature
		pickup *core.Fraction
		units  []core.Fraction
	}{
		{core.TimeSignature{Beats: 4, BeatType: 4}, nil, []core.Fraction{core.MustFraction(1, 4), core.MustFraction(1, 8), core.MustFraction(1, 16)}},
		{core.TimeSignature{Beats: 3, BeatType: 4}, ptrFrac(1, 4), []core.Fraction{core.MustFraction(1, 4), core.MustFraction(1, 8)}},
		{core.TimeSignature{Beats: 2, BeatType: 4}, nil, []core.Fraction{core.MustFraction(1, 4), core.MustFraction(1, 8)}},
		{core.TimeSignature{Beats: 6, BeatType: 8}, nil, []core.Fraction{core.MustFraction(1, 8), core.MustFraction(1, 4)}},
		{core.TimeSignature{Beats: 7, BeatType: 8}, nil, []core.Fraction{core.MustFraction(1, 8), core.MustFraction(1, 4)}},
		{core.TimeSignature{Beats: 5, BeatType: 10}, nil, []core.Fraction{core.MustFraction(1, 10), core.MustFraction(1, 5)}},
		{core.TimeSignature{Beats: 8, BeatType: 10}, nil, []core.Fraction{core.MustFraction(1, 10), core.MustFraction(2, 5)}},
	}
	steps := []core.PitchStep{core.StepC, core.StepD, core.StepE, core.StepF, core.StepG, core.StepA, core.StepB}

	// Execute 1,000 randomized command/undo/redo sequences across all 7 meter configurations.
	for seq := range 1000 {
		mCfg := meters[seq%len(meters)]
		score := core.ScoreFactory{}.NewScoreWithConfig(core.ScoreConfig{
			Measures:       2,
			TimeSignature:  mCfg.ts,
			PickupDuration: mCfg.pickup,
		})
		sess := core.NewSessionFromScore(score)

		for step := range 12 {
			snap := sess.Snapshot()
			mIdx := rng.Intn(len(snap.MeasureMap))
			mID := snap.MeasureMap[mIdx].MeasureID
			voice := snap.Parts[0].Staves[0].Measures[mIdx].Voices[0]
			cap := snap.EffectiveCapacity(mIdx)

			switch rng.Intn(7) {
			case 0, 1: // PutEvent (note or rest) at random valid grid offset
				unit := mCfg.units[rng.Intn(len(mCfg.units))]
				off := core.MustFraction(0, 1)
				if len(voice.Events) > 0 {
					evIdx := rng.Intn(len(voice.Events))
					off, _, _ = voice.OffsetOf(voice.Events[evIdx].EventID)
				}
				rem, _ := cap.Sub(off)
				if unit.Cmp(rem) <= 0 {
					kind := core.KindNote
					var pi *core.PitchInput
					if rng.Intn(4) == 0 {
						kind = core.KindRest
					} else {
						pi = &core.PitchInput{Step: steps[rng.Intn(len(steps))]}
					}
					_, _ = sess.Dispatch(core.PutEventCommand{
						MeasureID:  mID,
						VoiceID:    voice.VoiceID,
						Offset:     off,
						Kind:       kind,
						Duration:   unit,
						PitchInput: pi,
					})
				}
			case 2: // DeleteEvent
				ev := voice.Events[rng.Intn(len(voice.Events))]
				_, _ = sess.Dispatch(core.DeleteEventCommand{
					MeasureID: mID,
					VoiceID:   voice.VoiceID,
					EventID:   ev.EventID,
				})
			case 3: // TransposeEvent
				ev := voice.Events[rng.Intn(len(voice.Events))]
				if ev.IsNote() {
					_, _ = sess.Dispatch(core.TransposeEventCommand{
						MeasureID:     mID,
						VoiceID:       voice.VoiceID,
						EventID:       ev.EventID,
						DiatonicSteps: rng.Intn(3) - 1,
						Octaves:       rng.Intn(3) - 1,
					})
				}
			case 4: // AppendMeasure or DeleteMeasure
				if rng.Intn(2) == 0 || len(snap.MeasureMap) <= 1 {
					_, _ = sess.Dispatch(core.AppendMeasureCommand{AfterMeasureID: mID})
				} else {
					_, _ = sess.Dispatch(core.DeleteMeasureCommand{MeasureID: mID})
				}
			case 5: // Undo
				if sess.HistoryMeta().CanUndo {
					if _, err := sess.Undo(); err != nil {
						t.Fatalf("seq %d step %d Undo failed: %v", seq, step, err)
					}
				}
			case 6: // Redo
				if sess.HistoryMeta().CanRedo {
					if _, err := sess.Redo(); err != nil {
						t.Fatalf("seq %d step %d Redo failed: %v", seq, step, err)
					}
				}
			}

			if err := spec.IsSatisfiedBy(sess.Snapshot()); err != nil {
				t.Fatalf("invariant violated at seq=%d step=%d: %v", seq, step, err)
			}
		}
	}
}

func ptrFrac(n, d int64) *core.Fraction {
	f := core.MustFraction(n, d)
	return &f
}
