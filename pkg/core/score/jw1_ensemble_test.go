package score

import (
	"errors"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/note"
)

func TestJW1EnsemblePartTranspositionRoundTrip(t *testing.T) {
	// Untransposed legacy score stays strictly 5-column P\t.
	legacy, err := NewPreset(PresetSATBChoir, Config{Measures: 1})
	if err != nil {
		t.Fatal(err)
	}
	legacyJW1 := serializeJW1(legacy)
	for _, line := range strings.Split(legacyJW1, "\n") {
		if strings.HasPrefix(line, "P\t") {
			if cols := strings.Split(line, "\t"); len(cols) != 5 {
				t.Fatalf("expected legacy 5-column P line, got %d cols: %q", len(cols), line)
			}
		}
	}
	codec := RehearsalLinkCodec{}
	encLegacy, err := codec.Encode(legacy, RehearsalLinkParams{Mode: "rehearse", Focus: "all"})
	if err != nil {
		t.Fatalf("Encode legacy failed: %v", err)
	}
	decLegacy, err := codec.Decode(encLegacy.Hash)
	if err != nil {
		t.Fatalf("Decode legacy failed: %v", err)
	}
	reEncLegacy, err := codec.Encode(decLegacy.Score, decLegacy.Params)
	if err != nil || reEncLegacy.Hash != encLegacy.Hash {
		t.Fatalf("legacy #s=1. hash not byte-identical: err=%v got=%q want=%q", err, reEncLegacy.Hash, encLegacy.Hash)
	}

	// PresetClarinetPiano emits 6-column P\t on Bb Clarinet and 5-column P\t on Concert C Piano.
	cp, err := NewPreset(PresetClarinetPiano, Config{
		Measures:     2,
		KeySignature: note.KeySignature{Fifths: -3, Mode: "major"},
	})
	if err != nil {
		t.Fatal(err)
	}
	cpJW1 := serializeJW1(cp)
	var sawClarinet, sawPiano bool
	for _, line := range strings.Split(cpJW1, "\n") {
		if !strings.HasPrefix(line, "P\t") {
			continue
		}
		cols := strings.Split(line, "\t")
		switch PartRole(cols[1]) {
		case RoleClarinet:
			sawClarinet = true
			if len(cols) != 6 || cols[5] != "tr=-1:-2:0" {
				t.Fatalf("expected 6-col clarinet with tr=-1:-2:0, got %q", line)
			}
		case RolePiano:
			sawPiano = true
			if len(cols) != 5 {
				t.Fatalf("expected 5-col concert piano, got %q", line)
			}
		}
	}
	if !sawClarinet || !sawPiano {
		t.Fatalf("missing expected P lines: clarinet=%v piano=%v", sawClarinet, sawPiano)
	}

	encCP, err := codec.Encode(cp, RehearsalLinkParams{Mode: "rehearse", Focus: "clarinet"})
	if err != nil {
		t.Fatalf("Encode Clarinet+Piano failed: %v", err)
	}
	decCP, err := codec.Decode(encCP.Hash)
	if err != nil {
		t.Fatalf("Decode Clarinet+Piano failed: %v", err)
	}
	wantBb := &PartTransposition{Diatonic: -1, Chromatic: -2, OctaveChange: 0}
	if !decCP.Score.Parts[0].Transpose.Equal(wantBb) || decCP.Score.Parts[1].Transpose != nil {
		t.Fatalf("decoded transpose mismatch: p0=%+v p1=%+v", decCP.Score.Parts[0].Transpose, decCP.Score.Parts[1].Transpose)
	}

	// String Quartet round-trips cleanly through RehearsalLinkCodec.
	sq, err := NewPreset(PresetStringQuartet, Config{Measures: 2})
	if err != nil {
		t.Fatal(err)
	}
	encSQ, err := codec.Encode(sq, RehearsalLinkParams{Mode: "rehearse", Focus: "cello"})
	if err != nil {
		t.Fatalf("Encode String Quartet failed: %v", err)
	}
	decSQ, err := codec.Decode(encSQ.Hash)
	if err != nil || len(decSQ.Score.Parts) != 4 {
		t.Fatalf("Decode String Quartet failed: err=%v", err)
	}
}

func TestRehearsalLinkParamsAcceptsAll12Roles(t *testing.T) {
	allRoles := []string{
		"", "all", "s", "a", "t", "b", "pno",
		"soprano", "alto", "tenor", "bass", "piano", "melody",
		"violin", "viola", "cello", "clarinet", "horn", "organ",
	}
	for _, f := range allRoles {
		if err := (RehearsalLinkParams{Focus: f}).Validate(4); err != nil {
			t.Fatalf("expected focus %q to validate, got %v", f, err)
		}
	}
	err := (RehearsalLinkParams{Focus: "kazoo"}).Validate(4)
	var domErr *DomainError
	if !errors.As(err, &domErr) || domErr.Code != ErrInvalidTarget {
		t.Fatalf("expected ErrInvalidTarget for unknown focus, got %v", err)
	}
}

func TestJW1EnsembleMalformedTransposeRejected(t *testing.T) {
	cases := []struct {
		col      string
		wantCode DomainErrorCode
	}{
		{"tr=bad", ErrInvalidScore},
		{"tr=0:0:0", ErrInvalidScore},
		{"tr=1:2", ErrInvalidScore},
		{"foo=1:2:0", ErrInvalidScore},
		{"tr=0:0:9", ErrOutOfRange},
		{"tr=1:10:0", ErrInvalidScore},
	}
	for _, tc := range cases {
		_, err := parseJW1PartTranspose(tc.col)
		if err == nil {
			t.Fatalf("expected error for %q, got nil", tc.col)
		}
		var domErr *DomainError
		if !errors.As(err, &domErr) || domErr.Code != tc.wantCode {
			t.Fatalf("col %q: expected %s, got %v", tc.col, tc.wantCode, err)
		}
	}
}
