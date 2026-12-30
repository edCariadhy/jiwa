package mcp

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/measure"
	"github.com/jiwa/jiwa/pkg/core/note"
	"github.com/jiwa/jiwa/pkg/core/score"
)

// ToolDefinition describes one MCP tool exposed by tools/list.
type ToolDefinition struct {
	Name        string          `json:"name"`
	Description string          `json:"description"`
	InputSchema json.RawMessage `json:"inputSchema"`
}

// Validate checks name, description, and top-level object JSON Schema constraints.
func (d ToolDefinition) Validate() error {
	if strings.TrimSpace(d.Name) == "" {
		return errors.New("tool name must not be empty")
	}
	if strings.TrimSpace(d.Description) == "" {
		return fmt.Errorf("tool %q description must not be empty", d.Name)
	}
	if !isJSONObject(d.InputSchema) {
		return fmt.Errorf("tool %q inputSchema must be a JSON object", d.Name)
	}
	var schema struct {
		Type                 string `json:"type"`
		AdditionalProperties *bool  `json:"additionalProperties"`
	}
	if err := json.Unmarshal(d.InputSchema, &schema); err != nil {
		return fmt.Errorf("tool %q inputSchema invalid JSON: %w", d.Name, err)
	}
	if schema.Type != "object" {
		return fmt.Errorf("tool %q inputSchema type must be object, got %q", d.Name, schema.Type)
	}
	if schema.AdditionalProperties == nil || *schema.AdditionalProperties {
		return fmt.Errorf("tool %q inputSchema must set additionalProperties to false", d.Name)
	}
	return nil
}

// Tool is the 2-method Strategy port implemented by each stateless score tool.
type Tool interface {
	Definition() ToolDefinition
	Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError)
}

var (
	validateScoreSchema = json.RawMessage(`{"type":"object","properties":{"score":{"type":"object","description":"Inline Jiwa score JSON object (v1.0 or v2.0)."}},"required":["score"],"additionalProperties":false}`)

	lintScoreSchema = json.RawMessage(`{"type":"object","properties":{"score":{"type":"object","description":"Inline Jiwa score JSON object (v1.0 or v2.0)."},"pack":{"type":["string","null"],"description":"Built-in rule pack ID (default choral). Mutually exclusive with customJson."},"customJson":{"type":["string","null"],"description":"Custom rule pack JSON string. Mutually exclusive with pack."}},"required":["score"],"additionalProperties":false}`)

	dispatchCommandsSchema = json.RawMessage(`{"type":"object","properties":{"score":{"type":"object","description":"Inline Jiwa score JSON object (v1.0 or v2.0)."},"commands":{"type":"array","minItems":1,"maxItems":1024,"items":{"type":"object"},"description":"Ordered list of 1..1024 Jiwa score command objects applied atomically."},"pack":{"type":["string","null"],"description":"Rule pack ID used to lint the updated score (default choral)."}},"required":["score","commands"],"additionalProperties":false}`)

	compilePlaybackSchema = json.RawMessage(`{"type":"object","properties":{"score":{"type":"object","description":"Inline Jiwa score JSON object (v1.0 or v2.0)."},"humanize":{"type":["boolean","null"],"description":"Enable deterministic playback humanization (default true)."},"revision":{"type":["integer","null"],"minimum":0,"description":"Non-negative score revision stamped on the compiled plan (default 0)."}},"required":["score"],"additionalProperties":false}`)

	encodeRehearsalLinkSchema = json.RawMessage(`{"type":"object","properties":{"score":{"type":"object","description":"Inline Jiwa score JSON object (v1.0 or v2.0)."},"mode":{"type":["string","null"],"description":"Rehearsal hydration mode (default rehearse)."},"focus":{"type":["string","null"],"description":"Focused part or voice selector (default all)."},"loop":{"type":["object","null"],"properties":{"startBar":{"type":"integer","minimum":1},"endBar":{"type":"integer","minimum":1}},"required":["startBar","endBar"],"additionalProperties":false,"description":"Inclusive 1-based measure loop range."},"rate":{"type":["number","null"],"minimum":0.5,"maximum":1.25,"description":"Playback tempo multiplier in [0.5..1.25]."}},"required":["score"],"additionalProperties":false}`)

	importMusicXMLSchema = json.RawMessage(`{"type":"object","properties":{"xml":{"type":["string","null"],"description":"Plain MusicXML <score-partwise> string (<= 32 MiB). Mutually exclusive with mxlBase64."},"mxlBase64":{"type":["string","null"],"description":"Base64-encoded compressed .mxl ZIP archive (decoded <= 16 MiB). Mutually exclusive with xml."}},"required":[],"additionalProperties":false}`)

	exportMusicXMLSchema = json.RawMessage(`{"type":"object","properties":{"score":{"type":"object","description":"Inline Jiwa score JSON object (v1.0 or v2.0)."}},"required":["score"],"additionalProperties":false}`)
)

func canonicalToolDefinitions() []ToolDefinition {
	return []ToolDefinition{
		{
			Name:        "validate_score",
			Description: "Validate an inline Jiwa score (upgrading v1.0 to v2.0) and return structural metadata.",
			InputSchema: append(json.RawMessage(nil), validateScoreSchema...),
		},
		{
			Name:        "lint_score",
			Description: "Lint an inline Jiwa score using a built-in rule pack or customJson rule pack.",
			InputSchema: append(json.RawMessage(nil), lintScoreSchema...),
		},
		{
			Name:        "dispatch_commands",
			Description: "Apply 1..1024 score commands atomically to an inline score and return the updated v2.0 score with diagnostics.",
			InputSchema: append(json.RawMessage(nil), dispatchCommandsSchema...),
		},
		{
			Name:        "compile_playback",
			Description: "Compile an inline Jiwa score into a deterministic timed-event playback plan.",
			InputSchema: append(json.RawMessage(nil), compilePlaybackSchema...),
		},
		{
			Name:        "encode_rehearsal_link",
			Description: "Encode an inline Jiwa score into a compact #s=1... rehearsal URL hash.",
			InputSchema: append(json.RawMessage(nil), encodeRehearsalLinkSchema...),
		},
		{
			Name:        "import_musicxml",
			Description: "Import a MusicXML <score-partwise> string or base64-encoded .mxl archive into a v2.0 Jiwa score.",
			InputSchema: append(json.RawMessage(nil), importMusicXMLSchema...),
		},
		{
			Name:        "export_musicxml",
			Description: "Export an inline Jiwa score as canonical MusicXML <score-partwise> XML.",
			InputSchema: append(json.RawMessage(nil), exportMusicXMLSchema...),
		},
	}
}

type partSummary struct {
	PartID     string `json:"partId"`
	Name       string `json:"name"`
	ShortName  string `json:"shortName"`
	Role       string `json:"role"`
	StaffCount int    `json:"staffCount"`
}

type validateScoreOutput struct {
	Valid         bool                  `json:"valid"`
	SchemaVersion string                `json:"schemaVersion"`
	Title         string                `json:"title"`
	Composer      string                `json:"composer"`
	PartCount     int                   `json:"partCount"`
	MeasureCount  int                   `json:"measureCount"`
	TempoBPM      int                   `json:"tempoBpm"`
	TimeSignature measure.TimeSignature `json:"timeSignature"`
	KeySignature  note.KeySignature     `json:"keySignature"`
	Parts         []partSummary         `json:"parts"`
}

type lintScoreOutput struct {
	PackID          string            `json:"packId"`
	PackName        string            `json:"packName"`
	BuiltIn         bool              `json:"builtIn"`
	DiagnosticCount int               `json:"diagnosticCount"`
	Diagnostics     []lint.Diagnostic `json:"diagnostics"`
}

type dispatchCommandsOutput struct {
	Score              *score.Score      `json:"score"`
	Changed            bool              `json:"changed"`
	AppliedCount       int               `json:"appliedCount"`
	AffectedMeasureIDs []string          `json:"affectedMeasureIds"`
	CreatedEventIDs    []string          `json:"createdEventIds"`
	Diagnostics        []lint.Diagnostic `json:"diagnostics"`
}

type exportMusicXMLOutput struct {
	XML        string `json:"xml"`
	ByteLength int    `json:"byteLength"`
}

type rehearsalLoopArg struct {
	StartBar *int `json:"startBar"`
	EndBar   *int `json:"endBar"`
}

func decodeStrictArgs[T any](raw json.RawMessage, target *T) *RPCError {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || isJSONNull(trimmed) {
		return nil
	}
	if !isJSONObject(trimmed) {
		return newRPCError(CodeInvalidParams, "tool arguments must be a JSON object")
	}
	dec := json.NewDecoder(bytes.NewReader(trimmed))
	dec.DisallowUnknownFields()
	if err := dec.Decode(target); err != nil {
		return newRPCError(CodeInvalidParams, fmt.Sprintf("invalid tool arguments: %v", err))
	}
	if _, err := dec.Token(); err != io.EOF {
		return newRPCError(CodeInvalidParams, "unexpected trailing token in tool arguments")
	}
	return nil
}

func requireInlineScore(raw json.RawMessage) *RPCError {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || isJSONNull(trimmed) {
		return newRPCError(CodeInvalidParams, "score is required and must be a JSON object")
	}
	if !isJSONObject(trimmed) {
		return newRPCError(CodeInvalidParams, "score must be an inline JSON object")
	}
	return nil
}
