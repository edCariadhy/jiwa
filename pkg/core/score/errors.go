// Package score owns the canonical notation-agnostic musical AST,
// monotonic structural NodeIDs, validated mutation commands, invertible
// state diffs (Patch/Delta), canonical .jiwa.json codec, and wire errors.
package score

import (
	"errors"
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
)

// DomainErrorCode enumerates the frozen error codes returned by score-core.
type DomainErrorCode string

const (
	ErrBarOverflow          DomainErrorCode = "ErrBarOverflow"
	ErrMinMeasures          DomainErrorCode = "ErrMinMeasures"
	ErrInvalidDuration      DomainErrorCode = "ErrInvalidDuration"
	ErrInvalidTimeSignature DomainErrorCode = "ErrInvalidTimeSignature"
	ErrInvalidPickup        DomainErrorCode = "ErrInvalidPickup"
	ErrInvalidKeySignature  DomainErrorCode = "ErrInvalidKeySignature"
	ErrInvalidTempo         DomainErrorCode = "ErrInvalidTempo"
	ErrOutOfRange           DomainErrorCode = "ErrOutOfRange"
	ErrInvalidTarget        DomainErrorCode = "ErrInvalidTarget"
	ErrSchemaVersion        DomainErrorCode = "ErrSchemaVersion"
	ErrInvalidScore         DomainErrorCode = "ErrInvalidScore"
	ErrInvalidSpan          DomainErrorCode = "ErrInvalidSpan"
	ErrInvalidClef          DomainErrorCode = "ErrInvalidClef"
	ErrDslSyntax            DomainErrorCode = "ErrDslSyntax"
	ErrPayloadTooLarge      DomainErrorCode = "ErrPayloadTooLarge"
	ErrUnsupportedMusicXML  DomainErrorCode = "ErrUnsupportedMusicXML"
)

// BarOverflowDetails carries exact rational capacity context on ErrBarOverflow.
type BarOverflowDetails struct {
	MeasureID         string           `json:"measureId"`
	VoiceID           string           `json:"voiceId"`
	Offset            measure.Fraction `json:"offset"`
	AttemptedDuration measure.Fraction `json:"attemptedDuration"`
	RemainingCapacity measure.Fraction `json:"remainingCapacity"`
}

// DomainError is the typed domain error returned by pure score operations.
type DomainError struct {
	Code     DomainErrorCode     `json:"code"`
	Message  string              `json:"message"`
	Overflow *BarOverflowDetails `json:"overflow,omitempty"`
}

// Error implements the standard error interface.
func (e *DomainError) Error() string {
	if e == nil {
		return ""
	}
	if e.Message == "" {
		return string(e.Code)
	}
	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

// Is supports errors.Is comparisons by DomainErrorCode.
func (e *DomainError) Is(target error) bool {
	t, ok := target.(*DomainError)
	if !ok || e == nil || t == nil {
		return false
	}
	return e.Code == t.Code
}

// NewDomainError constructs a typed DomainError with the given code and message.
func NewDomainError(code DomainErrorCode, msg string) *DomainError {
	return &DomainError{
		Code:    code,
		Message: msg,
	}
}

// NewBarOverflowError constructs an ErrBarOverflow error with exact rational details.
func NewBarOverflowError(msg string, details BarOverflowDetails) *DomainError {
	d := details
	return &DomainError{
		Code:     ErrBarOverflow,
		Message:  msg,
		Overflow: &d,
	}
}

// ToDomainError maps sentinel errors from lower-level measure/note domains
// into a typed *DomainError preserving the frozen wire error contract.
func ToDomainError(err error) *DomainError {
	if err == nil {
		return nil
	}
	var domErr *DomainError
	if errors.As(err, &domErr) {
		return domErr
	}
	switch {
	case errors.Is(err, measure.ErrInvalidDuration):
		return NewDomainError(ErrInvalidDuration, err.Error())
	case errors.Is(err, measure.ErrInvalidTimeSignature):
		return NewDomainError(ErrInvalidTimeSignature, err.Error())
	case errors.Is(err, note.ErrOutOfRange):
		return NewDomainError(ErrOutOfRange, err.Error())
	case errors.Is(err, note.ErrInvalidKeySignature):
		return NewDomainError(ErrInvalidKeySignature, err.Error())
	case errors.Is(err, note.ErrInvalidTarget):
		return NewDomainError(ErrInvalidTarget, err.Error())
	case errors.Is(err, note.ErrBarOverflow):
		return NewDomainError(ErrBarOverflow, err.Error())
	default:
		return NewDomainError(ErrInvalidScore, err.Error())
	}
}

// wrapDomainError returns untyped nil when err == nil, avoiding Go's typed-nil error pitfall.
func wrapDomainError(err error) error {
	if err == nil {
		return nil
	}
	return ToDomainError(err)
}
