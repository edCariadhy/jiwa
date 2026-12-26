package score

import (
	"fmt"
	"strconv"
	"strings"
)

func appendJW1MeasureRepeats(segs []string, mm MeasureMeta) []string {
	if mm.BarlineLeft != BarlineRegular {
		segs = append(segs, "bl="+string(mm.BarlineLeft))
	}
	if mm.BarlineRight != BarlineRegular {
		segs = append(segs, "br="+string(mm.BarlineRight))
	}
	if mm.RepeatTimes > 0 {
		segs = append(segs, fmt.Sprintf("rt=%d", mm.RepeatTimes))
	}
	if mm.Volta != nil {
		segs = append(segs, "vo="+encodeJW1Volta(mm.Volta))
	}
	return segs
}

func encodeJW1Volta(v *VoltaMeta) string {
	numStrs := make([]string, len(v.Numbers))
	for i, n := range v.Numbers {
		numStrs[i] = strconv.Itoa(n)
	}
	openFlag := "0"
	if v.OpenRight {
		openFlag = "1"
	}
	return fmt.Sprintf("%s:%s:%s:%s", percentEscape(v.GroupID), strings.Join(numStrs, "+"), openFlag, percentEscape(v.Text))
}

func parseJW1MeasureRepeatKV(mm *MeasureMeta, k, v string) (bool, error) {
	switch k {
	case "bl":
		mm.BarlineLeft = BarlineStyle(v)
		return true, nil
	case "br":
		mm.BarlineRight = BarlineStyle(v)
		return true, nil
	case "rt":
		n, err := strconv.Atoi(v)
		if err != nil {
			return true, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid JW1 repeatTimes %q", v))
		}
		mm.RepeatTimes = n
		return true, nil
	case "vo":
		vm, err := parseJW1Volta(v)
		if err != nil {
			return true, err
		}
		mm.Volta = vm
		return true, nil
	default:
		return false, nil
	}
}

func parseJW1Volta(raw string) (*VoltaMeta, error) {
	parts := strings.Split(raw, ":")
	if len(parts) != 4 {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid JW1 volta token %q", raw))
	}
	groupID := percentUnescape(parts[0])
	if parts[1] == "" {
		return nil, NewDomainError(ErrInvalidScore, "invalid JW1 volta numbers")
	}
	rawNums := strings.Split(parts[1], "+")
	nums := make([]int, len(rawNums))
	for i, rn := range rawNums {
		n, err := strconv.Atoi(rn)
		if err != nil {
			return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid JW1 volta number %q", rn))
		}
		nums[i] = n
	}
	var openRight bool
	switch parts[2] {
	case "0":
		openRight = false
	case "1":
		openRight = true
	default:
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid JW1 volta openRight flag %q", parts[2]))
	}
	return &VoltaMeta{
		GroupID:   groupID,
		Numbers:   nums,
		Text:      percentUnescape(parts[3]),
		OpenRight: openRight,
	}, nil
}
