package session_test

import (
	"errors"
	"math/rand"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

func TestUndoRedoByteEquivalence(t *testing.T) {
	sess := session.New()

	title1 := "Etude No. 1"
	comp1 := "Raka"
	if _, err := sess.Dispatch(score.SetMetadataCommand{Title: &title1, Composer: &comp1}); err != nil {
		t.Fatalf("SetMetadata failed: %v", err)
	}

	cmds := []score.Command{
		score.SetTimeSignatureCommand{Beats: 3, BeatType: 4},
		score.SetPickupDurationCommand{CapacityOverride: ptrFrac(1, 4)},
		score.SetKeySignatureCommand{Fifths: 1, Mode: "major"},
		score.SetTempoCommand{BPM: 108},
	}

	steps := []note.PitchStep{note.StepG, note.StepA, note.StepB, note.StepC, note.StepD, note.StepE, note.StepF}
	for _, c := range cmds {
		if _, err := sess.Dispatch(c); err != nil {
			t.Fatalf("initial command %s failed: %v", c.CommandType(), err)
		}
	}
	applied := 4

	snap := sess.Snapshot()
	m0 := snap.MeasureMap[0].MeasureID
	v0 := score.NodeID(snap.Parts[0].Staves[0].Measures[0].Voices[0].VoiceID)
	res, err := sess.Dispatch(score.PutEventCommand{
		MeasureID: m0, VoiceID: v0, Offset: measure.MustFraction(0, 1), Kind: note.KindNote,
		Duration: measure.MustFraction(1, 8), PitchInput: &note.PitchInput{Step: note.StepG},
	})
	if err != nil {
		t.Fatalf("PutEvent in pickup failed: %v", err)
	}
	applied++
	ev0 := score.NodeID(res.CreatedEventID)

	extra := []score.Command{
		score.SetEventPitchCommand{MeasureID: m0, VoiceID: v0, EventID: ev0, Pitch: note.Pitch{Step: note.StepG, Alter: 0, Octave: 4}},
		score.TransposeEventCommand{MeasureID: m0, VoiceID: v0, EventID: ev0, DiatonicSteps: 1},
		score.SetEventAccidentalCommand{MeasureID: m0, VoiceID: v0, EventID: ev0, Alter: 1},
		score.SetEventDurationCommand{MeasureID: m0, VoiceID: v0, EventID: ev0, Duration: measure.MustFraction(1, 4)},
		score.DeleteEventCommand{MeasureID: m0, VoiceID: v0, EventID: ev0},
		score.AppendMeasureCommand{AfterMeasureID: m0},
	}
	for _, c := range extra {
		if _, err := sess.Dispatch(c); err != nil {
			t.Fatalf("extra cmd %s failed: %v", c.CommandType(), err)
		}
		applied++
	}

	for applied < 50 {
		switch applied % 4 {
		case 0:
			_, err := sess.Dispatch(score.AppendMeasureAndPutEventCommand{
				Kind:       note.KindNote,
				Duration:   measure.MustFraction(1, 4),
				PitchInput: &note.PitchInput{Step: steps[applied%len(steps)]},
			})
			if err != nil {
				t.Fatalf("AppendMeasureAndPutEvent failed at %d: %v", applied, err)
			}
		case 1:
			cur := sess.Snapshot()
			last := cur.MeasureMap[len(cur.MeasureMap)-1]
			v := cur.Parts[0].Staves[0].Measures[len(cur.MeasureMap)-1].Voices[0]
			_, err := sess.Dispatch(score.PutEventCommand{
				MeasureID:  last.MeasureID,
				VoiceID:    score.NodeID(v.VoiceID),
				Offset:     measure.MustFraction(1, 4),
				Kind:       note.KindNote,
				Duration:   measure.MustFraction(1, 4),
				PitchInput: &note.PitchInput{Step: steps[(applied+1)%len(steps)]},
			})
			if err != nil {
				t.Fatalf("PutEvent failed at %d: %v", applied, err)
			}
		case 2:
			cur := sess.Snapshot()
			last := cur.MeasureMap[len(cur.MeasureMap)-1]
			v := cur.Parts[0].Staves[0].Measures[len(cur.MeasureMap)-1].Voices[0]
			_, err := sess.Dispatch(score.TransposeEventCommand{
				MeasureID:     last.MeasureID,
				VoiceID:       score.NodeID(v.VoiceID),
				EventID:       score.NodeID(v.Events[0].EventID),
				DiatonicSteps: 1,
			})
			if err != nil {
				t.Fatalf("TransposeEvent failed at %d: %v", applied, err)
			}
		case 3:
			if applied == 47 {
				cur := sess.Snapshot()
				last := cur.MeasureMap[len(cur.MeasureMap)-1]
				_, err := sess.Dispatch(score.DeleteMeasureCommand{MeasureID: last.MeasureID})
				if err != nil {
					t.Fatalf("DeleteMeasure failed at %d: %v", applied, err)
				}
			} else {
				_, err := sess.Dispatch(score.SetTempoCommand{BPM: 100 + (applied % 40)})
				if err != nil {
					t.Fatalf("SetTempo failed at %d: %v", applied, err)
				}
			}
		}
		applied++
	}

	post50Bytes, err := score.EncodeJSON(sess.Snapshot())
	if err != nil {
		t.Fatalf("EncodeJSON failed: %v", err)
	}

	for range 50 {
		if _, err := sess.Undo(); err != nil {
			t.Fatalf("Undo failed: %v", err)
		}
	}
	sess.MarkClean()
	if sess.HistoryMeta().IsDirty {
		t.Fatalf("expected IsDirty == false right after MarkClean")
	}

	for range 50 {
		if _, err := sess.Redo(); err != nil {
			t.Fatalf("Redo failed: %v", err)
		}
	}
	if !sess.HistoryMeta().IsDirty {
		t.Fatalf("expected IsDirty == true after 50 redos")
	}
	afterRedoBytes, err := score.EncodeJSON(sess.Snapshot())
	if err != nil {
		t.Fatalf("EncodeJSON after redo failed: %v", err)
	}
	if string(post50Bytes) != string(afterRedoBytes) {
		t.Fatalf("AC-8 byte equivalence failed after 50 undos + 50 redos")
	}

	for range 50 {
		if _, err := sess.Undo(); err != nil {
			t.Fatalf("Undo back to clean failed: %v", err)
		}
	}
	if sess.HistoryMeta().IsDirty {
		t.Fatalf("expected IsDirty == false after undoing back to cleanRevision")
	}

	if _, err := sess.Redo(); err != nil {
		t.Fatalf("Redo 1 failed: %v", err)
	}
	if _, err := sess.Undo(); err != nil {
		t.Fatalf("Undo 1 failed: %v", err)
	}
	if !sess.HistoryMeta().CanRedo {
		t.Fatalf("expected CanRedo == true before branch edit")
	}
	if _, err := sess.Dispatch(score.SetTempoCommand{BPM: 132}); err != nil {
		t.Fatalf("branch SetTempo failed: %v", err)
	}
	if sess.HistoryMeta().CanRedo {
		t.Fatalf("expected CanRedo == false after branch truncation")
	}
	if !sess.HistoryMeta().IsDirty {
		t.Fatalf("expected IsDirty == true after branch edit")
	}

	singleSess := session.NewFromScore(score.New(score.Config{Measures: 1}))
	metaBefore := singleSess.HistoryMeta()
	_, err = singleSess.Dispatch(score.DeleteMeasureCommand{MeasureID: singleSess.Snapshot().MeasureMap[0].MeasureID})
	var domErr *score.DomainError
	if !errors.As(err, &domErr) || domErr.Code != score.ErrMinMeasures {
		t.Fatalf("expected ErrMinMeasures, got %v", err)
	}
	if singleSess.HistoryMeta() != metaBefore {
		t.Fatalf("HistoryMeta changed on ErrMinMeasures")
	}
}

func TestPropertyBarCapacityInvariant(t *testing.T) {
	rng := rand.New(rand.NewSource(42))

	meters := []struct {
		ts     measure.TimeSignature
		pickup *measure.Fraction
		units  []measure.Fraction
	}{
		{measure.TimeSignature{Beats: 4, BeatType: 4}, nil, []measure.Fraction{measure.MustFraction(1, 4), measure.MustFraction(1, 8), measure.MustFraction(1, 16)}},
		{measure.TimeSignature{Beats: 3, BeatType: 4}, ptrFrac(1, 4), []measure.Fraction{measure.MustFraction(1, 4), measure.MustFraction(1, 8)}},
		{measure.TimeSignature{Beats: 2, BeatType: 4}, nil, []measure.Fraction{measure.MustFraction(1, 4), measure.MustFraction(1, 8)}},
		{measure.TimeSignature{Beats: 6, BeatType: 8}, nil, []measure.Fraction{measure.MustFraction(1, 8), measure.MustFraction(1, 4)}},
		{measure.TimeSignature{Beats: 7, BeatType: 8}, nil, []measure.Fraction{measure.MustFraction(1, 8), measure.MustFraction(1, 4)}},
		{measure.TimeSignature{Beats: 5, BeatType: 10}, nil, []measure.Fraction{measure.MustFraction(1, 10), measure.MustFraction(1, 5)}},
		{measure.TimeSignature{Beats: 8, BeatType: 10}, nil, []measure.Fraction{measure.MustFraction(1, 10), measure.MustFraction(2, 5)}},
	}
	steps := []note.PitchStep{note.StepC, note.StepD, note.StepE, note.StepF, note.StepG, note.StepA, note.StepB}

	for seq := range 1000 {
		mCfg := meters[seq%len(meters)]
		s := score.New(score.Config{
			Measures:       2,
			TimeSignature:  mCfg.ts,
			PickupDuration: mCfg.pickup,
		})
		sess := session.NewFromScore(s)

		for step := range 12 {
			snap := sess.Snapshot()
			mIdx := rng.Intn(len(snap.MeasureMap))
			mID := snap.MeasureMap[mIdx].MeasureID
			voice := snap.Parts[0].Staves[0].Measures[mIdx].Voices[0]
			cap := snap.EffectiveCapacity(mIdx)

			switch rng.Intn(7) {
			case 0, 1:
				unit := mCfg.units[rng.Intn(len(mCfg.units))]
				off := measure.MustFraction(0, 1)
				if len(voice.Events) > 0 {
					evIdx := rng.Intn(len(voice.Events))
					off, _, _ = voice.OffsetOf(voice.Events[evIdx].EventID)
				}
				rem, _ := cap.Sub(off)
				if unit.Cmp(rem) <= 0 {
					kind := note.KindNote
					var pi *note.PitchInput
					if rng.Intn(4) == 0 {
						kind = note.KindRest
					} else {
						pi = &note.PitchInput{Step: steps[rng.Intn(len(steps))]}
					}
					_, _ = sess.Dispatch(score.PutEventCommand{
						MeasureID:  mID,
						VoiceID:    score.NodeID(voice.VoiceID),
						Offset:     off,
						Kind:       kind,
						Duration:   unit,
						PitchInput: pi,
					})
				}
			case 2:
				ev := voice.Events[rng.Intn(len(voice.Events))]
				_, _ = sess.Dispatch(score.DeleteEventCommand{
					MeasureID: mID,
					VoiceID:   score.NodeID(voice.VoiceID),
					EventID:   score.NodeID(ev.EventID),
				})
			case 3:
				ev := voice.Events[rng.Intn(len(voice.Events))]
				if ev.IsNote() {
					_, _ = sess.Dispatch(score.TransposeEventCommand{
						MeasureID:     mID,
						VoiceID:       score.NodeID(voice.VoiceID),
						EventID:       score.NodeID(ev.EventID),
						DiatonicSteps: rng.Intn(3) - 1,
						Octaves:       rng.Intn(3) - 1,
					})
				}
			case 4:
				if rng.Intn(2) == 0 || len(snap.MeasureMap) <= 1 {
					_, _ = sess.Dispatch(score.AppendMeasureCommand{AfterMeasureID: mID})
				} else {
					_, _ = sess.Dispatch(score.DeleteMeasureCommand{MeasureID: mID})
				}
			case 5:
				if sess.HistoryMeta().CanUndo {
					if _, err := sess.Undo(); err != nil {
						t.Fatalf("seq %d step %d Undo failed: %v", seq, step, err)
					}
				}
			case 6:
				if sess.HistoryMeta().CanRedo {
					if _, err := sess.Redo(); err != nil {
						t.Fatalf("seq %d step %d Redo failed: %v", seq, step, err)
					}
				}
			}

			if err := sess.Snapshot().Validate(); err != nil {
				t.Fatalf("invariant violated at seq=%d step=%d: %v", seq, step, err)
			}
		}
	}
}

func ptrFrac(n, d int64) *measure.Fraction {
	f := measure.MustFraction(n, d)
	return &f
}
