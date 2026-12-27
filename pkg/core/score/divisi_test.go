package score_test

import (
	"errors"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

type expectedPartSpec struct {
	name      string
	shortName string
	role      score.PartRole
	clef      string
}

var wantSSAATTBBParts = []expectedPartSpec{
	{name: "Soprano 1", shortName: "S1", role: score.RoleSoprano, clef: string(score.ClefTreble)},
	{name: "Soprano 2", shortName: "S2", role: score.RoleSoprano, clef: string(score.ClefTreble)},
	{name: "Alto 1", shortName: "A1", role: score.RoleAlto, clef: string(score.ClefTreble)},
	{name: "Alto 2", shortName: "A2", role: score.RoleAlto, clef: string(score.ClefTreble)},
	{name: "Tenor 1", shortName: "T1", role: score.RoleTenor, clef: string(score.ClefTreble8vb)},
	{name: "Tenor 2", shortName: "T2", role: score.RoleTenor, clef: string(score.ClefTreble8vb)},
	{name: "Bass 1", shortName: "B1", role: score.RoleBass, clef: string(score.ClefBass)},
	{name: "Bass 2", shortName: "B2", role: score.RoleBass, clef: string(score.ClefBass)},
}

func assertSSAATTBBParts(t *testing.T, s *score.Score) {
	t.Helper()
	if len(s.Parts) != len(wantSSAATTBBParts) {
		t.Fatalf("parts len=%d, want %d", len(s.Parts), len(wantSSAATTBBParts))
	}
	seenIDs := make(map[score.NodeID]bool, len(s.Parts))
	for i, want := range wantSSAATTBBParts {
		got := s.Parts[i]
		if got.Name != want.name || got.ShortName != want.shortName || got.Role != want.role {
			t.Fatalf("part[%d] got=(name=%q short=%q role=%q), want=(%q %q %q)",
				i, got.Name, got.ShortName, got.Role, want.name, want.shortName, want.role)
		}
		if len(got.Staves) != 1 || got.Staves[0].Clef != want.clef {
			t.Fatalf("part[%d] staves=%+v, want 1 staff with clef %q", i, got.Staves, want.clef)
		}
		if got.PartID.Prefix() != score.PrefixPart || got.PartID.Validate() != nil {
			t.Fatalf("part[%d] invalid canonical PartID %q", i, got.PartID)
		}
		if seenIDs[got.PartID] {
			t.Fatalf("duplicate PartID %q", got.PartID)
		}
		seenIDs[got.PartID] = true
	}
}

func TestSSAATTBBPresetInvariants(t *testing.T) {
	s, err := score.NewPreset(score.PresetSSAATTBBChoir, score.Config{})
	if err != nil {
		t.Fatalf("NewPreset(ssaattbb-choir): %v", err)
	}
	if err := s.Validate(); err != nil {
		t.Fatalf("Score.Validate(): %v", err)
	}
	assertSSAATTBBParts(t, s)

	plan, err := (playback.DefaultPlaybackCompiler{}).Compile(s, 0, playback.CompileOptions{Humanize: false})
	if err != nil {
		t.Fatalf("Compile playback: %v", err)
	}
	if plan.TotalDurationSec != 8.0 {
		t.Fatalf("TotalDurationSec=%v, want 8.0", plan.TotalDurationSec)
	}
	if len(plan.MeasureSpans) != 4 {
		t.Fatalf("len(MeasureSpans)=%d, want 4", len(plan.MeasureSpans))
	}
}

func TestSSAATTBBInitEnsemblePresetCommandUndoRedo(t *testing.T) {
	sess := session.New()
	if got := len(sess.Snapshot().Parts); got != 1 {
		t.Fatalf("initial default parts=%d, want 1", got)
	}

	out, err := sess.Dispatch(score.InitEnsemblePresetCommand{Preset: score.PresetSSAATTBBChoir})
	if err != nil {
		t.Fatalf("Dispatch InitEnsemblePresetCommand: %v", err)
	}
	if !out.Changed {
		t.Fatalf("expected Changed=true")
	}
	assertSSAATTBBParts(t, sess.Snapshot())

	if _, err := sess.Undo(); err != nil {
		t.Fatalf("Undo: %v", err)
	}
	afterUndo := sess.Snapshot()
	if len(afterUndo.Parts) != 1 || afterUndo.Parts[0].Role != score.RoleMelody {
		t.Fatalf("Undo expected 1-part default melody, got %+v", afterUndo.Parts)
	}

	if _, err := sess.Redo(); err != nil {
		t.Fatalf("Redo: %v", err)
	}
	assertSSAATTBBParts(t, sess.Snapshot())
}

func TestRehearsalLinkDivisiAndPartFocusValidation(t *testing.T) {
	validCases := []string{
		"", "all", "s", "a", "t", "b", "pno",
		"soprano", "alto", "tenor", "bass",
		"s1", "s2", "a1", "a2", "t1", "t2", "b1", "b2",
		"part:p_1", "part:p_5", "part:p_42",
	}
	for _, focus := range validCases {
		t.Run("valid_"+focus, func(t *testing.T) {
			p := score.RehearsalLinkParams{Mode: "rehearse", Focus: focus}
			if err := p.Validate(4); err != nil {
				t.Fatalf("Validate(focus=%q) unexpected error: %v", focus, err)
			}
		})
	}

	invalidCases := []string{
		"part:", "part:p_", "part:p_0",
		"part:m_1", "part:s_1", "part:v_1", "part:e_1",
		"part:foo", "part:p_1 extra", "part:P_1",
		"s0", "s3", "a3", "t0", "b9", "S1", "T2", "kazoo",
	}
	for _, focus := range invalidCases {
		t.Run("invalid_"+focus, func(t *testing.T) {
			p := score.RehearsalLinkParams{Mode: "rehearse", Focus: focus}
			err := p.Validate(4)
			var domErr *score.DomainError
			if !errors.As(err, &domErr) || domErr.Code != score.ErrInvalidTarget {
				t.Fatalf("Validate(focus=%q) want *DomainError(%s), got %v", focus, score.ErrInvalidTarget, err)
			}
		})
	}
}

func TestRehearsalLinkSSAATTBBRoundTrip(t *testing.T) {
	s, err := score.NewPreset(score.PresetSSAATTBBChoir, score.Config{})
	if err != nil {
		t.Fatalf("NewPreset: %v", err)
	}
	codec := score.RehearsalLinkCodec{}

	focuses := []string{
		"s2", "t2", "b2",
		"part:" + string(s.Parts[1].PartID),
	}
	for _, focus := range focuses {
		t.Run("focus_"+focus, func(t *testing.T) {
			enc, err := codec.Encode(s, score.RehearsalLinkParams{
				Mode:    "rehearse",
				Focus:   focus,
				Loop:    &score.RehearsalLoop{StartBar: 1, EndBar: 4},
				RateBps: 8500,
			})
			if err != nil || !enc.Ok {
				t.Fatalf("Encode(%q) failed: res=%+v err=%v", focus, enc, err)
			}
			if enc.CharLength > score.MaxRehearsalHashChars {
				t.Fatalf("Encode(%q) CharLength=%d > %d", focus, enc.CharLength, score.MaxRehearsalHashChars)
			}

			dec, err := codec.Decode(enc.Hash)
			if err != nil || !dec.Ok {
				t.Fatalf("Decode(%q) failed: res=%+v err=%v", focus, dec, err)
			}
			if dec.Params.Focus != focus {
				t.Fatalf("decoded Focus=%q, want %q", dec.Params.Focus, focus)
			}
			assertSSAATTBBParts(t, dec.Score)
		})
	}

	t.Run("percent_escaped_part_focus", func(t *testing.T) {
		enc, err := codec.Encode(s, score.RehearsalLinkParams{
			Mode:  "rehearse",
			Focus: "part:p_5",
		})
		if err != nil || !enc.Ok {
			t.Fatalf("Encode(part:p_5) failed: res=%+v err=%v", enc, err)
		}
		escaped := strings.Replace(enc.Hash, "focus=part:p_5", "focus=part%3Ap_5", 1)
		if escaped == enc.Hash {
			t.Fatalf("expected hash to contain focus=part:p_5, got %s", enc.Hash)
		}
		dec, err := codec.Decode(escaped)
		if err != nil || !dec.Ok {
			t.Fatalf("Decode percent-escaped hash failed: res=%+v err=%v", dec, err)
		}
		if dec.Params.Focus != "part:p_5" {
			t.Fatalf("decoded Focus=%q, want %q", dec.Params.Focus, "part:p_5")
		}
		assertSSAATTBBParts(t, dec.Score)
	})
}
