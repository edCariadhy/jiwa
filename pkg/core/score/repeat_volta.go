package score

import (
	"fmt"
	"strings"
)

// Repeat pass and volta ending number bounds.
const (
	MinRepeatTimes = 2
	MaxRepeatTimes = 16
	MinVoltaNumber = 1
	MaxVoltaNumber = 16
)

// BarlineStyle identifies the structural barline style on the left or right edge of a measure.
type BarlineStyle string

const (
	BarlineRegular     BarlineStyle = ""
	BarlineDouble      BarlineStyle = "double"
	BarlineFinal       BarlineStyle = "final"
	BarlineRepeatStart BarlineStyle = "repeat-start"
	BarlineRepeatEnd   BarlineStyle = "repeat-end"
	BarlineRepeatBoth  BarlineStyle = "repeat-both"
)

// IsValidLeft reports whether b is legal on the left edge of a measure.
func (b BarlineStyle) IsValidLeft() bool {
	switch b {
	case BarlineRegular, BarlineRepeatStart, BarlineDouble:
		return true
	default:
		return false
	}
}

// IsValidRight reports whether b is legal on the right edge of a measure.
func (b BarlineStyle) IsValidRight() bool {
	switch b {
	case BarlineRegular, BarlineDouble, BarlineFinal, BarlineRepeatEnd, BarlineRepeatBoth:
		return true
	default:
		return false
	}
}

// IsRepeatEnd reports whether b closes a repeated section on the right edge.
func (b BarlineStyle) IsRepeatEnd() bool {
	return b == BarlineRepeatEnd || b == BarlineRepeatBoth
}

// RepeatSide selects which barline edge ToggleRepeatCommand modifies.
type RepeatSide string

const (
	RepeatSideStart RepeatSide = "start"
	RepeatSideEnd   RepeatSide = "end"
)

// IsValid reports whether s is a supported RepeatSide.
func (s RepeatSide) IsValid() bool {
	return s == RepeatSideStart || s == RepeatSideEnd
}

// VoltaMeta declares a measure's membership in a contiguous volta ending bracket.
type VoltaMeta struct {
	GroupID   string `json:"groupId"`
	Numbers   []int  `json:"numbers"`
	Text      string `json:"text,omitempty"`
	OpenRight bool   `json:"openRight,omitempty"`
}

// Validate checks GroupID presence and strictly ascending unique Numbers in [1..16].
func (v *VoltaMeta) Validate() error {
	if v == nil {
		return nil
	}
	if strings.TrimSpace(v.GroupID) == "" {
		return NewDomainError(ErrInvalidScore, "volta groupId must be non-empty")
	}
	return validateVoltaNumbers(v.Numbers, ErrInvalidScore)
}

// Clone returns a nil-safe deep copy of v with a freshly allocated Numbers slice.
func (v *VoltaMeta) Clone() *VoltaMeta {
	if v == nil {
		return nil
	}
	nums := make([]int, len(v.Numbers))
	copy(nums, v.Numbers)
	return &VoltaMeta{
		GroupID:   v.GroupID,
		Numbers:   nums,
		Text:      v.Text,
		OpenRight: v.OpenRight,
	}
}

// Equal performs a nil-safe deep comparison across all VoltaMeta fields.
func (v *VoltaMeta) Equal(other *VoltaMeta) bool {
	if v == nil || other == nil {
		return v == other
	}
	return v.GroupID == other.GroupID && v.SameDefinition(other)
}

// SameDefinition compares Text, OpenRight, and element-wise Numbers ignoring GroupID.
func (v *VoltaMeta) SameDefinition(other *VoltaMeta) bool {
	if v == nil || other == nil {
		return v == other
	}
	if v.Text != other.Text || v.OpenRight != other.OpenRight || len(v.Numbers) != len(other.Numbers) {
		return false
	}
	for i := range v.Numbers {
		if v.Numbers[i] != other.Numbers[i] {
			return false
		}
	}
	return true
}

// ContainsPass reports whether pass is listed in Numbers.
func (v *VoltaMeta) ContainsPass(pass int) bool {
	if v == nil {
		return false
	}
	for _, n := range v.Numbers {
		if n == pass {
			return true
		}
	}
	return false
}

// MaxNumber returns the highest ending number in Numbers, or 0 when nil/empty.
func (v *VoltaMeta) MaxNumber() int {
	if v == nil || len(v.Numbers) == 0 {
		return 0
	}
	maxVal := v.Numbers[0]
	for _, n := range v.Numbers[1:] {
		if n > maxVal {
			maxVal = n
		}
	}
	return maxVal
}

func validateVoltaNumbers(nums []int, code DomainErrorCode) error {
	if len(nums) == 0 {
		return NewDomainError(code, "volta numbers must be non-empty")
	}
	for i, n := range nums {
		if n < MinVoltaNumber || n > MaxVoltaNumber {
			return NewDomainError(code, fmt.Sprintf("volta number %d must be in [%d..%d]", n, MinVoltaNumber, MaxVoltaNumber))
		}
		if i > 0 && n <= nums[i-1] {
			return NewDomainError(code, fmt.Sprintf("volta numbers must be strictly ascending and unique (got %d after %d)", n, nums[i-1]))
		}
	}
	return nil
}

func validateMeasureMapRepeatsAndVoltas(mm []MeasureMeta) error {
	closed := make(map[string]bool)
	activeID := ""
	var activeVolta *VoltaMeta
	for i, meta := range mm {
		if err := meta.ValidateBarlines(); err != nil {
			return err
		}
		if meta.Volta == nil {
			if activeID != "" {
				closed[activeID] = true
				activeID = ""
				activeVolta = nil
			}
			continue
		}
		if meta.Volta.GroupID == activeID {
			if !activeVolta.SameDefinition(meta.Volta) {
				return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %d volta group %q has mismatched definition", i, activeID))
			}
			continue
		}
		if activeID != "" {
			closed[activeID] = true
		}
		if closed[meta.Volta.GroupID] {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("measure %d volta group %q is not contiguous", i, meta.Volta.GroupID))
		}
		activeID = meta.Volta.GroupID
		activeVolta = meta.Volta
	}
	return nil
}
