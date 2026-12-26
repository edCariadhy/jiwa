package score

import (
	"fmt"
	"sort"
)

func findMeasureMetaIndex(s *Score, id NodeID) (int, error) {
	for i := range s.MeasureMap {
		if s.MeasureMap[i].MeasureID == id {
			return i, nil
		}
	}
	return -1, NewDomainError(ErrInvalidTarget, fmt.Sprintf("measure %s not found", id))
}

func (s *Score) applySetBarline(c SetBarlineCommand) (*Score, Patch, []string, string, bool, error) {
	mIdx, err := findMeasureMetaIndex(s, c.MeasureID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	beforeMeta := s.MeasureMap[mIdx]
	nextMeta := beforeMeta.Clone()
	if c.BarlineLeft != nil {
		nextMeta.BarlineLeft = *c.BarlineLeft
	}
	if c.BarlineRight != nil {
		nextMeta.BarlineRight = *c.BarlineRight
	}
	if !nextMeta.BarlineRight.IsRepeatEnd() {
		if c.RepeatTimes != nil && *c.RepeatTimes != 0 {
			return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, "repeatTimes requires repeat-end or repeat-both barlineRight")
		}
		nextMeta.RepeatTimes = 0
	} else if c.RepeatTimes != nil {
		nextMeta.RepeatTimes = *c.RepeatTimes
	}
	if measureMetaEqual(beforeMeta, nextMeta) {
		return s, Patch{}, []string{}, "", false, nil
	}
	next := s.Clone()
	next.MeasureMap[mIdx] = nextMeta
	patch := buildMeasureMetaPatch(s, next, []int{mIdx})
	return next, patch, []string{string(c.MeasureID)}, "", true, nil
}

func (s *Score) applyToggleRepeat(c ToggleRepeatCommand) (*Score, Patch, []string, string, bool, error) {
	mIdx, err := findMeasureMetaIndex(s, c.MeasureID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	next := s.Clone()
	meta := &next.MeasureMap[mIdx]
	if c.Side == RepeatSideStart {
		if meta.BarlineLeft == BarlineRepeatStart {
			meta.BarlineLeft = BarlineRegular
		} else {
			meta.BarlineLeft = BarlineRepeatStart
		}
	} else {
		if meta.BarlineRight.IsRepeatEnd() {
			meta.BarlineRight = BarlineRegular
			meta.RepeatTimes = 0
		} else {
			meta.BarlineRight = BarlineRepeatEnd
			if c.Times != nil {
				meta.RepeatTimes = *c.Times
			}
		}
	}
	patch := buildMeasureMetaPatch(s, next, []int{mIdx})
	return next, patch, []string{string(c.MeasureID)}, "", true, nil
}

func (s *Score) applySetVolta(c SetVoltaCommand) (*Score, Patch, []string, string, bool, error) {
	idxs := make([]int, len(c.MeasureIDs))
	for i, id := range c.MeasureIDs {
		idx, err := findMeasureMetaIndex(s, id)
		if err != nil {
			return nil, Patch{}, nil, "", false, err
		}
		idxs[i] = idx
	}
	sort.Ints(idxs)
	for i := 1; i < len(idxs); i++ {
		if idxs[i] != idxs[i-1]+1 {
			return nil, Patch{}, nil, "", false, NewDomainError(ErrInvalidTarget, "SetVolta measureIds must be contiguous")
		}
	}
	next := s.Clone()
	groupID := string(next.MintID(PrefixVolta))
	template := &VoltaMeta{
		GroupID:   groupID,
		Numbers:   c.Numbers,
		Text:      c.Text,
		OpenRight: c.OpenRight,
	}
	touched := make([]int, 0, len(idxs))
	for _, idx := range idxs {
		next.MeasureMap[idx].Volta = template.Clone()
		touched = append(touched, idx)
	}
	healed := healSplitVoltaAfterRange(s, next, idxs[0], idxs[len(idxs)-1])
	touched = append(touched, healed...)
	sort.Ints(touched)
	affected := make([]string, len(touched))
	for i, idx := range touched {
		affected[i] = string(next.MeasureMap[idx].MeasureID)
	}
	patch := buildMeasureMetaPatch(s, next, touched)
	return next, patch, affected, groupID, true, nil
}

func (s *Score) applyClearVolta(c ClearVoltaCommand) (*Score, Patch, []string, string, bool, error) {
	mIdx, err := findMeasureMetaIndex(s, c.MeasureID)
	if err != nil {
		return nil, Patch{}, nil, "", false, err
	}
	if s.MeasureMap[mIdx].Volta == nil {
		return s, Patch{}, []string{}, "", false, nil
	}
	next := s.Clone()
	var touched []int
	if c.WholeGroup {
		targetGroupID := s.MeasureMap[mIdx].Volta.GroupID
		for i := range next.MeasureMap {
			if next.MeasureMap[i].Volta != nil && next.MeasureMap[i].Volta.GroupID == targetGroupID {
				next.MeasureMap[i].Volta = nil
				touched = append(touched, i)
			}
		}
	} else {
		next.MeasureMap[mIdx].Volta = nil
		touched = append(touched, mIdx)
		healed := healSplitVoltaAfterRange(s, next, mIdx, mIdx)
		touched = append(touched, healed...)
		sort.Ints(touched)
	}
	affected := make([]string, len(touched))
	for i, idx := range touched {
		affected[i] = string(next.MeasureMap[idx].MeasureID)
	}
	patch := buildMeasureMetaPatch(s, next, touched)
	return next, patch, affected, "", true, nil
}

func healSplitVoltaAfterRange(before, next *Score, firstIdx, lastIdx int) []int {
	if firstIdx <= 0 || lastIdx+1 >= len(before.MeasureMap) {
		return nil
	}
	left := before.MeasureMap[firstIdx-1].Volta
	right := before.MeasureMap[lastIdx+1].Volta
	if left == nil || right == nil || left.GroupID != right.GroupID {
		return nil
	}
	oldGroupID := left.GroupID
	newGroupID := string(next.MintID(PrefixVolta))
	var healed []int
	for i := lastIdx + 1; i < len(before.MeasureMap); i++ {
		if before.MeasureMap[i].Volta == nil || before.MeasureMap[i].Volta.GroupID != oldGroupID {
			break
		}
		cp := before.MeasureMap[i].Volta.Clone()
		cp.GroupID = newGroupID
		next.MeasureMap[i].Volta = cp
		healed = append(healed, i)
	}
	return healed
}
