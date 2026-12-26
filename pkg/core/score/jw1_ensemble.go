package score

import (
	"fmt"
	"strconv"
	"strings"
)

func formatJW1PartTranspose(tr *PartTransposition) string {
	if tr == nil {
		return ""
	}
	return fmt.Sprintf("\ttr=%d:%d:%d", tr.Diatonic, tr.Chromatic, tr.OctaveChange)
}

func parseJW1PartTranspose(col string) (*PartTransposition, error) {
	raw, ok := strings.CutPrefix(col, "tr=")
	if !ok {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid JW1 part transpose column %q", col))
	}
	parts := strings.Split(raw, ":")
	if len(parts) != 3 {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid JW1 part transpose tuple %q", col))
	}
	d, errD := strconv.Atoi(parts[0])
	c, errC := strconv.Atoi(parts[1])
	o, errO := strconv.Atoi(parts[2])
	if errD != nil || errC != nil || errO != nil {
		return nil, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid JW1 part transpose integer in %q", col))
	}
	tr := &PartTransposition{
		Diatonic:     d,
		Chromatic:    c,
		OctaveChange: o,
	}
	if err := tr.Validate(); err != nil {
		return nil, err
	}
	return tr, nil
}
