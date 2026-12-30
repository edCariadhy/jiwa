package mcp

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"

	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

var (
	zipLocalMagic   = []byte("PK\x03\x04")
	zipEmptyMagic   = []byte("PK\x05\x06")
	zipSpannedMagic = []byte("PK\x07\x08")
)

func canonicalTools() []Tool {
	defs := canonicalToolDefinitions()
	return []Tool{
		validateScoreTool{def: defs[0]},
		lintScoreTool{def: defs[1]},
		dispatchCommandsTool{def: defs[2]},
		compilePlaybackTool{def: defs[3]},
		encodeRehearsalLinkTool{def: defs[4]},
		importMusicXMLTool{def: defs[5]},
		exportMusicXMLTool{def: defs[6]},
	}
}

type validateScoreTool struct{ def ToolDefinition }

func (t validateScoreTool) Definition() ToolDefinition { return t.def }
func (t validateScoreTool) Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError) {
	var args struct {
		Score json.RawMessage `json:"score"`
	}
	if rpcErr := decodeStrictArgs(rawArgs, &args); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	if rpcErr := requireInlineScore(args.Score); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	s, err := score.DecodeJSON(args.Score)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	parts := make([]partSummary, len(s.Parts))
	for i, p := range s.Parts {
		parts[i] = partSummary{
			PartID:     string(p.PartID),
			Name:       p.Name,
			ShortName:  p.ShortName,
			Role:       string(p.Role),
			StaffCount: len(p.Staves),
		}
	}
	out := validateScoreOutput{
		Valid:         true,
		SchemaVersion: s.SchemaVersion,
		Title:         s.Metadata.Title,
		Composer:      s.Metadata.Composer,
		PartCount:     len(s.Parts),
		MeasureCount:  len(s.MeasureMap),
		TempoBPM:      s.ActiveTempo(0).BPM,
		TimeSignature: s.ActiveTimeSignature(0),
		KeySignature:  s.ActiveKeySignature(0),
		Parts:         parts,
	}
	return wrapToolSuccess(out)
}

type lintScoreTool struct{ def ToolDefinition }

func (t lintScoreTool) Definition() ToolDefinition { return t.def }
func (t lintScoreTool) Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError) {
	var args struct {
		Score      json.RawMessage `json:"score"`
		Pack       *string         `json:"pack"`
		CustomJSON *string         `json:"customJson"`
	}
	if rpcErr := decodeStrictArgs(rawArgs, &args); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	if rpcErr := requireInlineScore(args.Score); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	if args.Pack != nil && args.CustomJSON != nil {
		return ToolCallResult{}, newRPCError(CodeInvalidParams, "pack and customJson are mutually exclusive")
	}
	s, err := score.DecodeJSON(args.Score)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	pack, err := resolveRulePack(args.Pack, args.CustomJSON)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	diags := nonNilDiagnostics(lint.AnalyzeWithPack(s, pack))
	out := lintScoreOutput{
		PackID:          pack.ID,
		PackName:        pack.Name,
		BuiltIn:         pack.BuiltIn,
		DiagnosticCount: len(diags),
		Diagnostics:     diags,
	}
	return wrapToolSuccess(out)
}

type dispatchCommandsTool struct{ def ToolDefinition }

func (t dispatchCommandsTool) Definition() ToolDefinition { return t.def }
func (t dispatchCommandsTool) Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError) {
	var args struct {
		Score    json.RawMessage `json:"score"`
		Commands json.RawMessage `json:"commands"`
		Pack     *string         `json:"pack"`
	}
	if rpcErr := decodeStrictArgs(rawArgs, &args); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	if rpcErr := requireInlineScore(args.Score); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	rawCmds, rpcErr := decodeCommandObjects(args.Commands)
	if rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	s, err := score.DecodeJSON(args.Score)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	pack, err := resolveRulePack(args.Pack, nil)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	cmds, err := unmarshalCommands(rawCmds)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	out, err := applyCommandsAtomically(s, cmds, pack)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	return wrapToolSuccess(out)
}

type compilePlaybackTool struct{ def ToolDefinition }

func (t compilePlaybackTool) Definition() ToolDefinition { return t.def }
func (t compilePlaybackTool) Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError) {
	var args struct {
		Score    json.RawMessage `json:"score"`
		Humanize *bool           `json:"humanize"`
		Revision *int            `json:"revision"`
	}
	if rpcErr := decodeStrictArgs(rawArgs, &args); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	if rpcErr := requireInlineScore(args.Score); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	rev := 0
	if args.Revision != nil {
		if *args.Revision < 0 {
			return ToolCallResult{}, newRPCError(CodeInvalidParams, "revision must be non-negative")
		}
		rev = *args.Revision
	}
	humanize := true
	if args.Humanize != nil {
		humanize = *args.Humanize
	}
	s, err := score.DecodeJSON(args.Score)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	plan, err := (playback.DefaultPlaybackCompiler{}).Compile(s, rev, playback.CompileOptions{Humanize: humanize})
	if err != nil {
		return NewToolDomainError(err), nil
	}
	raw, err := playback.MarshalPlan(plan)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	return NewToolRawSuccess(raw), nil
}

type encodeRehearsalLinkTool struct{ def ToolDefinition }

func (t encodeRehearsalLinkTool) Definition() ToolDefinition { return t.def }
func (t encodeRehearsalLinkTool) Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError) {
	var args struct {
		Score json.RawMessage `json:"score"`
		Mode  *string         `json:"mode"`
		Focus *string         `json:"focus"`
		Loop  json.RawMessage `json:"loop"`
		Rate  json.RawMessage `json:"rate"`
	}
	if rpcErr := decodeStrictArgs(rawArgs, &args); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	if rpcErr := requireInlineScore(args.Score); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	params, rpcErr, domErr := buildRehearsalParams(args.Mode, args.Focus, args.Loop, args.Rate)
	if rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	if domErr != nil {
		return NewToolDomainError(domErr), nil
	}
	s, err := score.DecodeJSON(args.Score)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	res, err := (score.RehearsalLinkCodec{}).Encode(s, params)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	return wrapToolSuccess(res)
}

type importMusicXMLTool struct{ def ToolDefinition }

func (t importMusicXMLTool) Definition() ToolDefinition { return t.def }
func (t importMusicXMLTool) Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError) {
	var args struct {
		XML       *string `json:"xml"`
		MXLBase64 *string `json:"mxlBase64"`
	}
	if rpcErr := decodeStrictArgs(rawArgs, &args); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	if (args.XML == nil) == (args.MXLBase64 == nil) {
		return ToolCallResult{}, newRPCError(CodeInvalidParams, "exactly one of xml or mxlBase64 is required")
	}
	payload, err := decodeMusicXMLPayload(args.XML, args.MXLBase64)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	res, err := (musicxml.MusicXMLCodec{}).Import(payload)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	if res.Warnings == nil {
		res.Warnings = []musicxml.Warning{}
	}
	return wrapToolSuccess(res)
}

type exportMusicXMLTool struct{ def ToolDefinition }

func (t exportMusicXMLTool) Definition() ToolDefinition { return t.def }
func (t exportMusicXMLTool) Execute(rawArgs json.RawMessage) (ToolCallResult, *RPCError) {
	var args struct {
		Score json.RawMessage `json:"score"`
	}
	if rpcErr := decodeStrictArgs(rawArgs, &args); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	if rpcErr := requireInlineScore(args.Score); rpcErr != nil {
		return ToolCallResult{}, rpcErr
	}
	s, err := score.DecodeJSON(args.Score)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	xmlBytes, err := (musicxml.MusicXMLCodec{}).Export(s)
	if err != nil {
		return NewToolDomainError(err), nil
	}
	return wrapToolSuccess(exportMusicXMLOutput{
		XML:        string(xmlBytes),
		ByteLength: len(xmlBytes),
	})
}

func decodeCommandObjects(raw json.RawMessage) ([]json.RawMessage, *RPCError) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || isJSONNull(trimmed) || trimmed[0] != '[' {
		return nil, newRPCError(CodeInvalidParams, "commands must be a non-empty JSON array")
	}
	var items []json.RawMessage
	if err := decodeSingleJSON(trimmed, &items); err != nil {
		return nil, newRPCError(CodeInvalidParams, fmt.Sprintf("invalid commands array: %v", err))
	}
	if len(items) == 0 || len(items) > MaxDispatchCommands {
		return nil, newRPCError(CodeInvalidParams, fmt.Sprintf("commands length %d must be in [1..%d]", len(items), MaxDispatchCommands))
	}
	for i, item := range items {
		if !isJSONObject(item) {
			return nil, newRPCError(CodeInvalidParams, fmt.Sprintf("commands[%d] must be a JSON object", i))
		}
	}
	return items, nil
}

func unmarshalCommands(rawCmds []json.RawMessage) ([]score.Command, error) {
	cmds := make([]score.Command, len(rawCmds))
	for i, raw := range rawCmds {
		cmd, err := score.UnmarshalCommand(raw)
		if err != nil {
			return nil, prefixCommandError(i, err)
		}
		cmds[i] = cmd
	}
	return cmds, nil
}

func applyCommandsAtomically(s *score.Score, cmds []score.Command, pack lint.RulePack) (dispatchCommandsOutput, error) {
	sess := session.NewFromScore(s)
	changed := false
	affected := []string{}
	seenMeasures := make(map[string]struct{})
	created := []string{}
	for i, cmd := range cmds {
		outcome, err := sess.Dispatch(cmd)
		if err != nil {
			return dispatchCommandsOutput{}, prefixCommandError(i, err)
		}
		if outcome.Changed {
			changed = true
		}
		for _, mID := range outcome.AffectedMeasures {
			if _, exists := seenMeasures[mID]; !exists {
				seenMeasures[mID] = struct{}{}
				affected = append(affected, mID)
			}
		}
		if outcome.CreatedEventID != "" {
			created = append(created, outcome.CreatedEventID)
		}
	}
	finalScore := sess.Snapshot()
	return dispatchCommandsOutput{
		Score:              finalScore,
		Changed:            changed,
		AppliedCount:       len(cmds),
		AffectedMeasureIDs: affected,
		CreatedEventIDs:    created,
		Diagnostics:        nonNilDiagnostics(lint.AnalyzeWithPack(finalScore, pack)),
	}, nil
}

func resolveRulePack(packID, customJSON *string) (lint.RulePack, error) {
	if customJSON != nil {
		return lint.ParseRulePackJSON([]byte(*customJSON))
	}
	id := lint.PackIDChoral
	if packID != nil {
		id = *packID
	}
	pack, ok := lint.DefaultRulePackRegistry().Get(id)
	if !ok {
		return lint.RulePack{}, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("unknown rule pack %q", id))
	}
	return pack, nil
}

func buildRehearsalParams(mode, focus *string, rawLoop, rawRate json.RawMessage) (score.RehearsalLinkParams, *RPCError, error) {
	var params score.RehearsalLinkParams
	if mode != nil {
		params.Mode = *mode
	}
	if focus != nil {
		params.Focus = *focus
	}
	loop, rpcErr := decodeLoopArg(rawLoop)
	if rpcErr != nil {
		return params, rpcErr, nil
	}
	params.Loop = loop
	bps, rpcErr, domErr := parseRateArg(rawRate)
	if rpcErr != nil || domErr != nil {
		return params, rpcErr, domErr
	}
	params.RateBps = bps
	return params, nil, nil
}

func decodeLoopArg(raw json.RawMessage) (*score.RehearsalLoop, *RPCError) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || isJSONNull(trimmed) {
		return nil, nil
	}
	var arg rehearsalLoopArg
	if rpcErr := decodeStrictArgs(trimmed, &arg); rpcErr != nil {
		return nil, rpcErr
	}
	if arg.StartBar == nil || arg.EndBar == nil {
		return nil, newRPCError(CodeInvalidParams, "loop requires startBar and endBar integers")
	}
	return &score.RehearsalLoop{StartBar: *arg.StartBar, EndBar: *arg.EndBar}, nil
}

func parseRateArg(raw json.RawMessage) (int, *RPCError, error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || isJSONNull(trimmed) {
		return 0, nil, nil
	}
	if !isJSONNumber(trimmed) {
		return 0, newRPCError(CodeInvalidParams, "rate must be a JSON number"), nil
	}
	var tmp score.RehearsalLinkParams
	payload := append(append([]byte(`{"rate":`), trimmed...), '}')
	if err := json.Unmarshal(payload, &tmp); err != nil {
		return 0, nil, score.NewDomainError(score.ErrInvalidTempo, err.Error())
	}
	if tmp.RateBps < 5000 || tmp.RateBps > 12500 {
		return 0, nil, score.NewDomainError(score.ErrInvalidTempo, fmt.Sprintf("rehearsal rateBps %d out of range [5000..12500]", tmp.RateBps))
	}
	return tmp.RateBps, nil, nil
}

func decodeMusicXMLPayload(xmlText, mxlBase64 *string) ([]byte, error) {
	if xmlText != nil {
		if len(*xmlText) > MaxMusicXMLBytes {
			return nil, score.NewDomainError(score.ErrPayloadTooLarge, fmt.Sprintf("MusicXML length %d exceeds %d bytes", len(*xmlText), MaxMusicXMLBytes))
		}
		raw := []byte(*xmlText)
		if hasZipMagic(raw) {
			return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "binary ZIP payload is not allowed in xml; use mxlBase64")
		}
		return raw, nil
	}
	if exceedsMXLBase64Limit(*mxlBase64) {
		return nil, score.NewDomainError(score.ErrPayloadTooLarge, fmt.Sprintf(".mxl base64 payload exceeds %d decoded bytes", MaxMXLDecodedBytes))
	}
	decoded, err := base64.StdEncoding.DecodeString(*mxlBase64)
	if err != nil {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, fmt.Sprintf("invalid mxlBase64 encoding: %v", err))
	}
	if len(decoded) > MaxMXLDecodedBytes {
		return nil, score.NewDomainError(score.ErrPayloadTooLarge, fmt.Sprintf(".mxl decoded size %d exceeds %d bytes", len(decoded), MaxMXLDecodedBytes))
	}
	if !bytes.HasPrefix(decoded, zipLocalMagic) {
		return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "decoded mxlBase64 payload is not a valid ZIP archive")
	}
	return decoded, nil
}

func hasZipMagic(raw []byte) bool {
	return bytes.HasPrefix(raw, zipLocalMagic) || bytes.HasPrefix(raw, zipEmptyMagic) || bytes.HasPrefix(raw, zipSpannedMagic)
}

func exceedsMXLBase64Limit(encoded string) bool {
	return len(encoded) > base64.StdEncoding.EncodedLen(MaxMXLDecodedBytes)
}

func prefixCommandError(index int, err error) *score.DomainError {
	dom := score.ToDomainError(err)
	cp := *dom
	cp.Message = fmt.Sprintf("command[%d]: %s", index, dom.Message)
	return &cp
}

func nonNilDiagnostics(diags []lint.Diagnostic) []lint.Diagnostic {
	if diags == nil {
		return []lint.Diagnostic{}
	}
	return diags
}

func wrapToolSuccess(payload any) (ToolCallResult, *RPCError) {
	res, err := NewToolSuccess(payload)
	if err != nil {
		return ToolCallResult{}, newRPCError(CodeInternalError, fmt.Sprintf("failed to encode tool result: %v", err))
	}
	return res, nil
}
