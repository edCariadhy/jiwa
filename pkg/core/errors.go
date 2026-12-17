package core

import "fmt"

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
)

// BarOverflowDetails carries exact rational capacity context on ErrBarOverflow.
type BarOverflowDetails struct {
	MeasureID         string   `json:"measureId"`
	VoiceID           string   `json:"voiceId"`
	Offset            Fraction `json:"offset"`
	AttemptedDuration Fraction `json:"attemptedDuration"`
	RemainingCapacity Fraction `json:"remainingCapacity"`
}

// DomainError is the typed domain error returned by pure score-core operations.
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
