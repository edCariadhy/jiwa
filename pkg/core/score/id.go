package score

import (
	"fmt"
	"strconv"
	"strings"
)

// Canonical node ID prefixes minted monotonically from Score.NextID.
const (
	PrefixMeasure = "m"
	PrefixPart    = "p"
	PrefixStaff   = "s"
	PrefixVoice   = "v"
	PrefixEvent   = "e"
	PrefixTie     = "t"
	PrefixSlur    = "sl"
	PrefixDynamic = "dyn"
	PrefixHairpin = "hp"
	PrefixTuplet       = "tup"
	PrefixVolta        = "vol"
	PrefixDirection    = "dir"
	PrefixDirectorNote = "dn"
)

// NodeID is a validated structural identifier matching ^[a-z]+_[1-9][0-9]*$.
type NodeID string

// FormatNodeID formats a positive monotonic counter with a lowercase prefix.
func FormatNodeID(prefix string, num uint64) (NodeID, error) {
	if num == 0 {
		return "", NewDomainError(ErrInvalidScore, "node id numeric suffix must be >= 1")
	}
	if !isLowerAlpha(prefix) {
		return "", NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid node id prefix %q", prefix))
	}
	return NodeID(prefix + "_" + strconv.FormatUint(num, 10)), nil
}

// Validate checks ^[a-z]+_[1-9][0-9]*$ without allocations or regex compilation.
func (id NodeID) Validate() error {
	s := string(id)
	sep := strings.IndexByte(s, '_')
	if sep <= 0 || sep == len(s)-1 {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("malformed node id %q", s))
	}
	prefix := s[:sep]
	suffix := s[sep+1:]
	if !isLowerAlpha(prefix) {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid prefix in node id %q", s))
	}
	if suffix[0] < '1' || suffix[0] > '9' {
		return NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid numeric suffix in node id %q", s))
	}
	for i := 1; i < len(suffix); i++ {
		if suffix[i] < '0' || suffix[i] > '9' {
			return NewDomainError(ErrInvalidScore, fmt.Sprintf("non-digit suffix in node id %q", s))
		}
	}
	return nil
}

// Prefix returns the lowercase prefix before '_'.
func (id NodeID) Prefix() string {
	s := string(id)
	sep := strings.IndexByte(s, '_')
	if sep <= 0 {
		return ""
	}
	return s[:sep]
}

// NumericSuffix parses the strictly positive integer suffix after '_'.
func (id NodeID) NumericSuffix() (uint64, error) {
	if err := id.Validate(); err != nil {
		return 0, err
	}
	s := string(id)
	sep := strings.IndexByte(s, '_')
	n, err := strconv.ParseUint(s[sep+1:], 10, 64)
	if err != nil {
		return 0, NewDomainError(ErrInvalidScore, fmt.Sprintf("invalid numeric suffix in node id %q: %v", s, err))
	}
	return n, nil
}

// String returns the string representation of the NodeID.
func (id NodeID) String() string {
	return string(id)
}

func isLowerAlpha(s string) bool {
	if len(s) == 0 {
		return false
	}
	for i := 0; i < len(s); i++ {
		if s[i] < 'a' || s[i] > 'z' {
			return false
		}
	}
	return true
}
