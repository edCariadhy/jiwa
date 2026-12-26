package note

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/measure"
)

func TestExpressionNoteAndChordJSONRoundTrip_F01A(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4 := Pitch{Step: StepC, Alter: 0, Octave: 4}
	e4 := Pitch{Step: StepE, Alter: 0, Octave: 4}
	g4 := Pitch{Step: StepG, Alter: 0, Octave: 4}
	fm := FermataNormal

	evNote := NewNote("ev_expr_note", q, c4)
	evNote.Articulations = []ArticulationKind{ArticStaccato, ArticAccent, ArticMarcato, ArticTenuto}
	evNote.Fermata = &fm
	evNote.Ornaments = []OrnamentKind{OrnamentTrill, OrnamentTurn, OrnamentMordent}

	if err := evNote.Validate(); err != nil {
		t.Fatalf("F-01A note Validate failed: %v", err)
	}
	raw, err := json.Marshal(evNote)
	if err != nil {
		t.Fatalf("F-01A note Marshal failed: %v", err)
	}
	var gotNote Event
	if err := json.Unmarshal(raw, &gotNote); err != nil {
		t.Fatalf("F-01A note Unmarshal failed: %v", err)
	}
	if err := gotNote.Validate(); err != nil {
		t.Fatalf("F-01A decoded note Validate failed: %v", err)
	}
	if !evNote.EqualExpressions(gotNote) {
		t.Fatalf("F-01A note round-trip mismatch: want %+v, got %+v", evNote, gotNote)
	}

	evChord, err := NewChord("ev_expr_chord", q, []Pitch{c4, e4, g4})
	if err != nil {
		t.Fatal(err)
	}
	evChord.Articulations = []ArticulationKind{ArticStaccato, ArticAccent, ArticMarcato, ArticTenuto}
	evChord.Fermata = &fm
	evChord.Ornaments = []OrnamentKind{OrnamentTrill, OrnamentTurn, OrnamentMordent}
	if err := evChord.Validate(); err != nil {
		t.Fatalf("F-01A chord Validate failed: %v", err)
	}
	rawChord, err := json.Marshal(evChord)
	if err != nil {
		t.Fatalf("F-01A chord Marshal failed: %v", err)
	}
	var gotChord Event
	if err := json.Unmarshal(rawChord, &gotChord); err != nil {
		t.Fatalf("F-01A chord Unmarshal failed: %v", err)
	}
	if !evChord.EqualExpressions(gotChord) {
		t.Fatalf("F-01A chord round-trip mismatch: want %+v, got %+v", evChord, gotChord)
	}
}

func TestExpressionRestFermataAllShapes_F01B(t *testing.T) {
	w := measure.Fraction{Num: 1, Den: 1}
	for _, shape := range []FermataKind{FermataNormal, FermataAngled, FermataSquare} {
		sh := shape
		ev := NewRest("ev_rest_fermata", w)
		ev.Fermata = &sh
		if err := ev.Validate(); err != nil {
			t.Fatalf("F-01B rest fermata %q Validate failed: %v", shape, err)
		}
		if !ev.HasExpressions() {
			t.Fatalf("F-01B expected HasExpressions=true for rest with fermata %q", shape)
		}
		raw, err := json.Marshal(ev)
		if err != nil {
			t.Fatal(err)
		}
		var got Event
		if err := json.Unmarshal(raw, &got); err != nil {
			t.Fatal(err)
		}
		if got.Fermata == nil || *got.Fermata != shape {
			t.Fatalf("F-01B expected fermata %q after JSON round-trip, got %+v", shape, got.Fermata)
		}
	}
}

func TestExpressionOmitEmptyJSON_F01C_M03(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4 := Pitch{Step: StepC, Alter: 0, Octave: 4}
	plainNote := NewNote("e_1", q, c4)
	plainRest := NewRest("e_2", q)

	for _, ev := range []Event{plainNote, plainRest} {
		if ev.HasExpressions() {
			t.Fatalf("F-01C expected HasExpressions=false for %s", ev.EventID)
		}
		raw, err := json.Marshal(ev)
		if err != nil {
			t.Fatal(err)
		}
		s := string(raw)
		for _, key := range []string{`"articulations"`, `"fermata"`, `"ornaments"`} {
			if strings.Contains(s, key) {
				t.Fatalf("F-01C/M-03 plain event JSON must omit %s, got %s", key, s)
			}
		}
	}

	// Emptying via toggle must reset slices to nil so JSON omits the keys again.
	toggled, err := plainNote.ToggleArticulation(ArticStaccato)
	if err != nil {
		t.Fatal(err)
	}
	emptied, err := toggled.ToggleArticulation(ArticStaccato)
	if err != nil {
		t.Fatal(err)
	}
	if emptied.Articulations != nil {
		t.Fatalf("expected nil Articulations after toggle off, got %#v", emptied.Articulations)
	}
	raw, err := json.Marshal(emptied)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), `"articulations"`) {
		t.Fatalf("M-03 expected omitted articulations after clearing, got %s", raw)
	}
}

func TestNormalizeExpressionsDedupAndOrder_F01D(t *testing.T) {
	if got, err := NormalizeArticulations(nil); err != nil || got != nil {
		t.Fatalf("expected nil, nil for empty articulations, got %v, %v", got, err)
	}
	if got, err := NormalizeOrnaments([]OrnamentKind{}); err != nil || got != nil {
		t.Fatalf("expected nil, nil for empty ornaments, got %v, %v", got, err)
	}

	inArtic := []ArticulationKind{ArticTenuto, ArticStaccato, ArticTenuto, ArticAccent}
	gotArtic, err := NormalizeArticulations(inArtic)
	if err != nil {
		t.Fatalf("NormalizeArticulations failed: %v", err)
	}
	wantArtic := []ArticulationKind{ArticStaccato, ArticAccent, ArticTenuto}
	if len(gotArtic) != len(wantArtic) {
		t.Fatalf("F-01D articulations length mismatch: want %v, got %v", wantArtic, gotArtic)
	}
	for i := range wantArtic {
		if gotArtic[i] != wantArtic[i] {
			t.Fatalf("F-01D articulations[%d]: want %q, got %q", i, wantArtic[i], gotArtic[i])
		}
	}
	// Caller slice must not be mutated.
	if inArtic[0] != ArticTenuto || inArtic[1] != ArticStaccato {
		t.Fatalf("NormalizeArticulations mutated caller slice: %v", inArtic)
	}

	inOrn := []OrnamentKind{OrnamentMordent, OrnamentTrill, OrnamentMordent}
	gotOrn, err := NormalizeOrnaments(inOrn)
	if err != nil {
		t.Fatalf("NormalizeOrnaments failed: %v", err)
	}
	wantOrn := []OrnamentKind{OrnamentTrill, OrnamentMordent}
	if len(gotOrn) != len(wantOrn) {
		t.Fatalf("F-01D ornaments length mismatch: want %v, got %v", wantOrn, gotOrn)
	}
	for i := range wantOrn {
		if gotOrn[i] != wantOrn[i] {
			t.Fatalf("F-01D ornaments[%d]: want %q, got %q", i, wantOrn[i], gotOrn[i])
		}
	}
	if inOrn[0] != OrnamentMordent || inOrn[1] != OrnamentTrill {
		t.Fatalf("NormalizeOrnaments mutated caller slice: %v", inOrn)
	}

	if _, err := NormalizeArticulations([]ArticulationKind{"staccatissimo"}); !errors.Is(err, ErrInvalidEvent) {
		t.Fatalf("expected ErrInvalidEvent for invalid articulation, got %v", err)
	}
	if _, err := NormalizeOrnaments([]OrnamentKind{"schleifer"}); !errors.Is(err, ErrInvalidEvent) {
		t.Fatalf("expected ErrInvalidEvent for invalid ornament, got %v", err)
	}
}

func TestExpressionValidationNegatives_F01N1_F01N2_F01N3_M01_M02(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4 := Pitch{Step: StepC, Alter: 0, Octave: 4}

	// F-01N1: invalid enum values.
	badArtic := ArticulationKind("staccatissimo")
	badFerm := FermataKind("inverted")
	badOrn := OrnamentKind("schleifer")
	if badArtic.IsValid() || badFerm.IsValid() || badOrn.IsValid() {
		t.Fatalf("F-01N1 invalid expression kinds must report IsValid() == false")
	}
	nBadA := NewNote("e_1", q, c4)
	nBadA.Articulations = []ArticulationKind{badArtic}
	if !errors.Is(nBadA.Validate(), ErrInvalidEvent) {
		t.Fatalf("F-01N1 expected ErrInvalidEvent for invalid articulation, got %v", nBadA.Validate())
	}
	nBadF := NewNote("e_2", q, c4)
	nBadF.Fermata = &badFerm
	if !errors.Is(nBadF.Validate(), ErrInvalidEvent) {
		t.Fatalf("F-01N1 expected ErrInvalidEvent for invalid fermata, got %v", nBadF.Validate())
	}
	rBadF := NewRest("e_3", q)
	rBadF.Fermata = &badFerm
	if !errors.Is(rBadF.Validate(), ErrInvalidEvent) {
		t.Fatalf("F-01N1 expected ErrInvalidEvent for invalid rest fermata, got %v", rBadF.Validate())
	}
	nBadO := NewNote("e_4", q, c4)
	nBadO.Ornaments = []OrnamentKind{badOrn}
	if !errors.Is(nBadO.Validate(), ErrInvalidEvent) {
		t.Fatalf("F-01N1 expected ErrInvalidEvent for invalid ornament, got %v", nBadO.Validate())
	}

	// F-01N2 / M-01: disallowed articulations or ornaments on KindRest.
	rArtic := NewRest("r_1", q)
	rArtic.Articulations = []ArticulationKind{ArticStaccato}
	if !errors.Is(rArtic.Validate(), ErrInvalidEvent) {
		t.Fatalf("F-01N2/M-01 expected ErrInvalidEvent for rest articulation, got %v", rArtic.Validate())
	}
	rOrn := NewRest("r_2", q)
	rOrn.Ornaments = []OrnamentKind{OrnamentTrill}
	if !errors.Is(rOrn.Validate(), ErrInvalidEvent) {
		t.Fatalf("F-01N2/M-01 expected ErrInvalidEvent for rest ornament, got %v", rOrn.Validate())
	}

	// F-01N3 / M-02: unsorted or duplicate Articulations / Ornaments.
	for _, sl := range [][]ArticulationKind{
		{ArticAccent, ArticStaccato},
		{ArticStaccato, ArticStaccato},
	} {
		ev := NewNote("e_unsorted_a", q, c4)
		ev.Articulations = sl
		if !errors.Is(ev.Validate(), ErrInvalidEvent) {
			t.Fatalf("F-01N3/M-02 expected ErrInvalidEvent for articulations %v, got %v", sl, ev.Validate())
		}
	}
	for _, sl := range [][]OrnamentKind{
		{OrnamentTurn, OrnamentTrill},
		{OrnamentMordent, OrnamentMordent},
	} {
		ev := NewNote("e_unsorted_o", q, c4)
		ev.Ornaments = sl
		if !errors.Is(ev.Validate(), ErrInvalidEvent) {
			t.Fatalf("F-01N3/M-02 expected ErrInvalidEvent for ornaments %v, got %v", sl, ev.Validate())
		}
	}
}

func TestExpressionCloneIsolationAndEquality_F01N4_F01N5(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4 := Pitch{Step: StepC, Alter: 0, Octave: 4}
	fm := FermataNormal

	orig := NewNote("e_1", q, c4)
	orig.Articulations = []ArticulationKind{ArticStaccato, ArticTenuto}
	orig.Fermata = &fm
	orig.Ornaments = []OrnamentKind{OrnamentTrill}

	cloned := orig.Clone()
	if !orig.EqualExpressions(cloned) {
		t.Fatalf("expected EqualExpressions=true for clone")
	}

	// F-01N4: mutating clone must not affect original.
	cloned.Articulations[0] = ArticAccent
	*cloned.Fermata = FermataAngled
	cloned.Ornaments[0] = OrnamentTurn

	if orig.Articulations[0] != ArticStaccato || *orig.Fermata != FermataNormal || orig.Ornaments[0] != OrnamentTrill {
		t.Fatalf("F-01N4 Clone aliased expression storage: orig=%+v cloned=%+v", orig, cloned)
	}

	// F-01N5: EqualExpressions sensitivity.
	diffA := orig.Clone()
	diffA.Articulations = []ArticulationKind{ArticStaccato}
	if orig.EqualExpressions(diffA) {
		t.Fatalf("F-01N5 expected false for different articulations")
	}
	diffF := orig.Clone()
	ang := FermataAngled
	diffF.Fermata = &ang
	if orig.EqualExpressions(diffF) {
		t.Fatalf("F-01N5 expected false for different fermata shape")
	}
	nilF := orig.Clone()
	nilF.Fermata = nil
	if orig.EqualExpressions(nilF) {
		t.Fatalf("F-01N5 expected false for nil vs non-nil fermata")
	}
	diffO := orig.Clone()
	diffO.Ornaments = []OrnamentKind{OrnamentMordent}
	if orig.EqualExpressions(diffO) {
		t.Fatalf("F-01N5 expected false for different ornaments")
	}
}

func TestExpressionEventMutatorsAndGuards(t *testing.T) {
	q := measure.Fraction{Num: 1, Den: 4}
	c4 := Pitch{Step: StepC, Alter: 0, Octave: 4}
	rest := NewRest("r_1", q)
	noteEv := NewNote("e_1", q, c4)

	if _, err := rest.ToggleArticulation(ArticStaccato); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("expected ErrInvalidTarget toggling articulation on rest, got %v", err)
	}
	if _, err := rest.ToggleOrnament(OrnamentTrill); !errors.Is(err, ErrInvalidTarget) {
		t.Fatalf("expected ErrInvalidTarget toggling ornament on rest, got %v", err)
	}
	if _, err := noteEv.ToggleArticulation("invalid"); !errors.Is(err, ErrInvalidEvent) {
		t.Fatalf("expected ErrInvalidEvent toggling invalid articulation, got %v", err)
	}
	if _, err := noteEv.ToggleOrnament("invalid"); !errors.Is(err, ErrInvalidEvent) {
		t.Fatalf("expected ErrInvalidEvent toggling invalid ornament, got %v", err)
	}
	badF := FermataKind("invalid")
	if _, _, err := noteEv.WithFermata(&badF); !errors.Is(err, ErrInvalidEvent) {
		t.Fatalf("expected ErrInvalidEvent for invalid fermata, got %v", err)
	}

	// Idempotent fermata transitions and pointer non-aliasing.
	if _, changed, err := noteEv.WithFermata(nil); err != nil || changed {
		t.Fatalf("expected nil->nil no-op, got changed=%v err=%v", changed, err)
	}
	shape := FermataNormal
	withF, changed, err := noteEv.WithFermata(&shape)
	if err != nil || !changed || withF.Fermata == nil || *withF.Fermata != FermataNormal {
		t.Fatalf("WithFermata failed: changed=%v err=%v ev=%+v", changed, err, withF)
	}
	shape = FermataSquare
	if *withF.Fermata != FermataNormal {
		t.Fatalf("WithFermata aliased caller pointer")
	}
	same := FermataNormal
	if _, changed, err := withF.WithFermata(&same); err != nil || changed {
		t.Fatalf("expected normal->normal no-op, got changed=%v err=%v", changed, err)
	}
	cleared, changed, err := withF.WithFermata(nil)
	if err != nil || !changed || cleared.Fermata != nil {
		t.Fatalf("expected normal->nil clear, got changed=%v err=%v fermata=%v", changed, err, cleared.Fermata)
	}
	// Rest fermata allowed.
	rWithF, changed, err := rest.WithFermata(&same)
	if err != nil || !changed || rWithF.Fermata == nil || *rWithF.Fermata != FermataNormal {
		t.Fatalf("expected rest WithFermata to succeed, got changed=%v err=%v", changed, err)
	}
}
