package score

import "fmt"

// Repeat, volta, and barline command identifiers.
const (
	CmdSetBarline   CommandKind = "SetBarline"
	CmdToggleRepeat CommandKind = "ToggleRepeat"
	CmdSetVolta     CommandKind = "SetVolta"
	CmdClearVolta   CommandKind = "ClearVolta"
)

// SetBarlineCommand updates left/right barline styles and/or repeat pass count on a measure.
// Pointer fields distinguish omitted (leave untouched) from explicit zero/empty (clear to regular/default).
type SetBarlineCommand struct {
	MeasureID    NodeID        `json:"measureId"`
	BarlineLeft  *BarlineStyle `json:"barlineLeft,omitempty"`
	BarlineRight *BarlineStyle `json:"barlineRight,omitempty"`
	RepeatTimes  *int          `json:"repeatTimes,omitempty"`
}

func (c SetBarlineCommand) CommandType() CommandKind { return CmdSetBarline }

func (c SetBarlineCommand) Validate() error {
	if c.MeasureID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid measureId for SetBarline")
	}
	if c.BarlineLeft == nil && c.BarlineRight == nil && c.RepeatTimes == nil {
		return NewDomainError(ErrInvalidTarget, "SetBarline requires at least one of barlineLeft, barlineRight, or repeatTimes")
	}
	if c.BarlineLeft != nil && !c.BarlineLeft.IsValidLeft() {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid barlineLeft %q", *c.BarlineLeft))
	}
	if c.BarlineRight != nil && !c.BarlineRight.IsValidRight() {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid barlineRight %q", *c.BarlineRight))
	}
	if c.RepeatTimes != nil {
		if err := validateRepeatTimesArg(*c.RepeatTimes); err != nil {
			return err
		}
		if *c.RepeatTimes != 0 && c.BarlineRight != nil && !c.BarlineRight.IsRepeatEnd() {
			return NewDomainError(ErrInvalidTarget, "repeatTimes requires repeat-end or repeat-both barlineRight")
		}
	}
	return nil
}

// ToggleRepeatCommand toggles a start or end repeat barline on a measure.
type ToggleRepeatCommand struct {
	MeasureID NodeID     `json:"measureId"`
	Side      RepeatSide `json:"side"`
	Times     *int       `json:"times,omitempty"`
}

func (c ToggleRepeatCommand) CommandType() CommandKind { return CmdToggleRepeat }

func (c ToggleRepeatCommand) Validate() error {
	if c.MeasureID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid measureId for ToggleRepeat")
	}
	if !c.Side.IsValid() {
		return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid repeat side %q", c.Side))
	}
	if c.Times != nil {
		if c.Side == RepeatSideStart {
			return NewDomainError(ErrInvalidTarget, "ToggleRepeat times is only valid for side \"end\"")
		}
		if err := validateRepeatTimesArg(*c.Times); err != nil {
			return err
		}
	}
	return nil
}

// SetVoltaCommand assigns a contiguous volta ending group across one or more measures.
type SetVoltaCommand struct {
	MeasureIDs []NodeID `json:"measureIds"`
	Numbers    []int    `json:"numbers"`
	Text       string   `json:"text,omitempty"`
	OpenRight  bool     `json:"openRight,omitempty"`
}

func (c SetVoltaCommand) CommandType() CommandKind { return CmdSetVolta }

func (c SetVoltaCommand) Validate() error {
	if len(c.MeasureIDs) == 0 {
		return NewDomainError(ErrInvalidTarget, "SetVolta requires at least one measureId")
	}
	seen := make(map[NodeID]struct{}, len(c.MeasureIDs))
	for _, id := range c.MeasureIDs {
		if id.Validate() != nil {
			return NewDomainError(ErrInvalidTarget, fmt.Sprintf("invalid measureId %q for SetVolta", id))
		}
		if _, dup := seen[id]; dup {
			return NewDomainError(ErrInvalidTarget, fmt.Sprintf("duplicate measureId %q in SetVolta", id))
		}
		seen[id] = struct{}{}
	}
	return validateVoltaNumbers(c.Numbers, ErrInvalidTarget)
}

// ClearVoltaCommand removes a volta ending from a single measure or its entire contiguous group.
type ClearVoltaCommand struct {
	MeasureID  NodeID `json:"measureId"`
	WholeGroup bool   `json:"wholeGroup,omitempty"`
}

func (c ClearVoltaCommand) CommandType() CommandKind { return CmdClearVolta }

func (c ClearVoltaCommand) Validate() error {
	if c.MeasureID.Validate() != nil {
		return NewDomainError(ErrInvalidTarget, "invalid measureId for ClearVolta")
	}
	return nil
}

func validateRepeatTimesArg(times int) error {
	if times == 0 {
		return nil
	}
	if times < MinRepeatTimes || times > MaxRepeatTimes {
		return NewDomainError(ErrOutOfRange, fmt.Sprintf("repeat times %d must be 0 or in [%d..%d]", times, MinRepeatTimes, MaxRepeatTimes))
	}
	return nil
}
