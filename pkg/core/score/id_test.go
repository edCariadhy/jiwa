package score_test

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core/score"
)

func TestDeterministicIDs(t *testing.T) {
	valid := []struct {
		id     score.NodeID
		prefix string
		num    uint64
	}{
		{"m_1", score.PrefixMeasure, 1},
		{"p_2", score.PrefixPart, 2},
		{"s_3", score.PrefixStaff, 3},
		{"v_10", score.PrefixVoice, 10},
		{"e_999", score.PrefixEvent, 999},
	}

	for _, tc := range valid {
		if err := tc.id.Validate(); err != nil {
			t.Fatalf("expected %q to be valid, got %v", tc.id, err)
		}
		if got := tc.id.Prefix(); got != tc.prefix {
			t.Fatalf("id %q prefix: expected %q, got %q", tc.id, tc.prefix, got)
		}
		num, err := tc.id.NumericSuffix()
		if err != nil {
			t.Fatalf("id %q NumericSuffix failed: %v", tc.id, err)
		}
		if num != tc.num {
			t.Fatalf("id %q suffix: expected %d, got %d", tc.id, tc.num, num)
		}
		minted, err := score.FormatNodeID(tc.prefix, tc.num)
		if err != nil || minted != tc.id {
			t.Fatalf("FormatNodeID(%q, %d) = %q, %v; want %q", tc.prefix, tc.num, minted, err, tc.id)
		}
	}

	invalid := []score.NodeID{
		"",
		"_1",
		"m_",
		"m_0",
		"m_01",
		"M_1",
		"m1",
		"m_1_2",
		"m_-1",
		"1_1",
		"m_abc",
	}
	for _, id := range invalid {
		if err := id.Validate(); err == nil {
			t.Fatalf("expected %q to fail Validate()", id)
		}
	}

	if _, err := score.FormatNodeID(score.PrefixEvent, 0); err == nil {
		t.Fatalf("expected FormatNodeID(..., 0) to fail")
	}
}
