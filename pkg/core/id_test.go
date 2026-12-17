package core_test

import (
	"testing"

	"github.com/jiwa/jiwa/pkg/core"
)

func TestDeterministicIDs(t *testing.T) {
	valid := []struct {
		id     core.NodeID
		prefix string
		num    uint64
	}{
		{"m_1", core.PrefixMeasure, 1},
		{"p_2", core.PrefixPart, 2},
		{"s_3", core.PrefixStaff, 3},
		{"v_10", core.PrefixVoice, 10},
		{"e_999", core.PrefixEvent, 999},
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
		minted, err := core.FormatNodeID(tc.prefix, tc.num)
		if err != nil || minted != tc.id {
			t.Fatalf("FormatNodeID(%q, %d) = %q, %v; want %q", tc.prefix, tc.num, minted, err, tc.id)
		}
	}

	invalid := []core.NodeID{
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

	if _, err := core.FormatNodeID(core.PrefixEvent, 0); err == nil {
		t.Fatalf("expected FormatNodeID(..., 0) to fail")
	}
}
