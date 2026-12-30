// Package mcp implements Jiwa's stateless, stdlib-only MCP 2024-11-05
// JSON-RPC 2.0 router, canonical tool catalog, and bounded stdio framing adapter.
package mcp

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/score"
)

const (
	// ProtocolVersion is the MCP protocol version advertised by initialize.
	ProtocolVersion = "2024-11-05"
	// ServerName is the canonical MCP serverInfo.name value.
	ServerName = "jiwa-mcp"
	// ServerVersion is the canonical MCP serverInfo.version value.
	ServerVersion = "0.1.0"

	// MaxMCPMessageBytes is the shared 32 MiB JSON-RPC frame ceiling for CLI and WASM.
	MaxMCPMessageBytes = 32 << 20
	// MaxDispatchCommands caps the batch size accepted by dispatch_commands.
	MaxDispatchCommands = 1024
	// MaxMusicXMLBytes caps plain MusicXML payloads accepted by import_musicxml.
	MaxMusicXMLBytes = 32 << 20
	// MaxMXLDecodedBytes caps decoded .mxl archive payloads accepted by import_musicxml.
	MaxMXLDecodedBytes = 16 << 20

	// CodeParseError indicates malformed JSON or trailing tokens.
	CodeParseError = -32700
	// CodeInvalidRequest indicates a valid JSON value that violates JSON-RPC 2.0 framing.
	CodeInvalidRequest = -32600
	// CodeMethodNotFound indicates an unknown request method.
	CodeMethodNotFound = -32601
	// CodeInvalidParams indicates invalid method params, unknown tool, or schema mismatch.
	CodeInvalidParams = -32602
	// CodeInternalError indicates an unexpected internal failure or recovered panic.
	CodeInternalError = -32603
)

var jsonNull = json.RawMessage("null")

// RequestHandler is the 1-method ISP port consumed by stdio and WASM adapters.
type RequestHandler interface {
	HandleRequest(raw []byte) (resp []byte, emit bool)
}

// RequestID distinguishes an omitted id (notification) from an explicit JSON null.
type RequestID struct {
	Raw     json.RawMessage
	Present bool
}

// UnmarshalJSON records Present=true and clones trimmed bytes for deferred validation.
func (id *RequestID) UnmarshalJSON(data []byte) error {
	trimmed := bytes.TrimSpace(data)
	cp := make(json.RawMessage, len(trimmed))
	copy(cp, trimmed)
	id.Raw = cp
	id.Present = true
	return nil
}

// MarshalJSON emits the raw JSON-RPC ID token, or null when absent/empty.
func (id RequestID) MarshalJSON() ([]byte, error) {
	if !id.Present || len(id.Raw) == 0 {
		return []byte("null"), nil
	}
	return id.Raw, nil
}

// IsNull reports whether the ID is present and equal to literal JSON null.
func (id RequestID) IsNull() bool {
	return id.Present && bytes.Equal(bytes.TrimSpace(id.Raw), jsonNull)
}

// ResponseRaw returns the ID raw token for response envelopes, defaulting to null.
func (id RequestID) ResponseRaw() json.RawMessage {
	if !id.Present || len(id.Raw) == 0 {
		return append(json.RawMessage(nil), jsonNull...)
	}
	return append(json.RawMessage(nil), bytes.TrimSpace(id.Raw)...)
}

// Validate enforces that a present ID is a JSON string, finite JSON number, or null.
func (id RequestID) Validate() error {
	if !id.Present {
		return nil
	}
	trimmed := bytes.TrimSpace(id.Raw)
	if len(trimmed) == 0 {
		return errors.New("empty request id")
	}
	if bytes.Equal(trimmed, jsonNull) {
		return nil
	}
	switch trimmed[0] {
	case '"':
		var s string
		return decodeSingleJSON(trimmed, &s)
	case '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9':
		var n json.Number
		return decodeSingleJSONNumber(trimmed, &n)
	default:
		return errors.New("request id must be string, number, or null")
	}
}

// RPCError represents a Tier 1 JSON-RPC 2.0 protocol error object.
type RPCError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    any    `json:"data,omitempty"`
}

// Error implements the standard error interface.
func (e RPCError) Error() string {
	return fmt.Sprintf("jsonrpc error %d: %s", e.Code, e.Message)
}

// IsProtocolError reports whether Code is a standard JSON-RPC 2.0 error code.
func (e RPCError) IsProtocolError() bool {
	switch e.Code {
	case CodeParseError, CodeInvalidRequest, CodeMethodNotFound, CodeInvalidParams, CodeInternalError:
		return true
	default:
		return false
	}
}

func newRPCError(code int, msg string) *RPCError {
	return &RPCError{Code: code, Message: msg}
}

// RPCRequest holds a parsed JSON-RPC 2.0 request or notification envelope.
type RPCRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      RequestID       `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

// IsNotification reports whether the frame omits the JSON-RPC id member.
func (r RPCRequest) IsNotification() bool {
	return !r.ID.Present
}

// EffectiveResponseID returns the valid ID raw JSON, or null if absent/invalid.
func (r RPCRequest) EffectiveResponseID() json.RawMessage {
	if !r.ID.Present || r.ID.Validate() != nil {
		return append(json.RawMessage(nil), jsonNull...)
	}
	return r.ID.ResponseRaw()
}

// Validate checks JSON-RPC 2.0 envelope invariants on an extracted request.
func (r RPCRequest) Validate() *RPCError {
	if err := r.ID.Validate(); err != nil {
		return newRPCError(CodeInvalidRequest, err.Error())
	}
	if r.JSONRPC != "2.0" {
		return newRPCError(CodeInvalidRequest, `jsonrpc must be "2.0"`)
	}
	if r.Method == "" {
		return newRPCError(CodeInvalidRequest, "method must be a non-empty string")
	}
	if r.ID.Present && strings.HasPrefix(r.Method, "notifications/") {
		return newRPCError(CodeInvalidRequest, "notifications must not include an id")
	}
	return nil
}

// RPCResponse represents a JSON-RPC 2.0 success or error response frame.
type RPCResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *RPCError       `json:"error,omitempty"`
}

// IsError reports whether this response carries a Tier 1 JSON-RPC error object.
func (r RPCResponse) IsError() bool {
	return r.Error != nil
}

// MarshalCompact encodes the response on one line with zero HTML escaping.
func (r RPCResponse) MarshalCompact() ([]byte, error) {
	if r.JSONRPC == "" {
		r.JSONRPC = "2.0"
	}
	if len(bytes.TrimSpace(r.ID)) == 0 {
		r.ID = append(json.RawMessage(nil), jsonNull...)
	}
	return MarshalCompact(r)
}

// ToolContent holds a single content block inside an MCP tool call result.
type ToolContent struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

// Validate ensures the content block carries a supported type.
func (c ToolContent) Validate() error {
	if c.Type != "text" {
		return fmt.Errorf("unsupported tool content type %q", c.Type)
	}
	return nil
}

// ToolCallResult is the MCP tools/call result payload. IsError is never omitempty.
type ToolCallResult struct {
	Content []ToolContent `json:"content"`
	IsError bool          `json:"isError"`
}

// Validate checks that every content block is valid and non-empty.
func (r ToolCallResult) Validate() error {
	if len(r.Content) == 0 {
		return errors.New("tool call result must include at least one content item")
	}
	for _, item := range r.Content {
		if err := item.Validate(); err != nil {
			return err
		}
	}
	return nil
}

// NewToolSuccess wraps payload JSON inside a successful ToolCallResult (isError: false).
func NewToolSuccess(payload any) (ToolCallResult, error) {
	raw, err := MarshalCompact(payload)
	if err != nil {
		return ToolCallResult{}, err
	}
	return NewToolRawSuccess(raw), nil
}

// NewToolRawSuccess wraps pre-serialized compact JSON inside a successful ToolCallResult.
func NewToolRawSuccess(rawJSON []byte) ToolCallResult {
	return ToolCallResult{
		Content: []ToolContent{{Type: "text", Text: string(rawJSON)}},
		IsError: false,
	}
}

// NewToolDomainError wraps a score.DomainError as an MCP Tier 2 tool error (isError: true).
func NewToolDomainError(err error) ToolCallResult {
	domErr := score.ToDomainError(err)
	if domErr == nil {
		domErr = score.NewDomainError(score.ErrInvalidScore, "unknown tool error")
	}
	raw, marshalErr := MarshalCompact(domErr)
	if marshalErr != nil {
		raw = []byte(`{"code":"ErrInvalidScore","message":"failed to encode domain error"}`)
	}
	return ToolCallResult{
		Content: []ToolContent{{Type: "text", Text: string(raw)}},
		IsError: true,
	}
}

// MarshalCompact encodes v as compact single-line JSON with SetEscapeHTML(false).
func MarshalCompact(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	out := buf.Bytes()
	if len(out) > 0 && out[len(out)-1] == '\n' {
		out = out[:len(out)-1]
	}
	return out, nil
}

// MarshalErrorResponse encodes a compact JSON-RPC 2.0 error response frame.
func MarshalErrorResponse(id json.RawMessage, code int, msg string) []byte {
	respID := bytes.TrimSpace(id)
	if len(respID) == 0 {
		respID = jsonNull
	}
	resp := RPCResponse{
		JSONRPC: "2.0",
		ID:      append(json.RawMessage(nil), respID...),
		Error:   newRPCError(code, msg),
	}
	out, err := resp.MarshalCompact()
	if err != nil {
		return []byte(`{"jsonrpc":"2.0","id":null,"error":{"code":-32603,"message":"failed to encode error response"}}`)
	}
	return out
}

func parseRPCFrame(raw []byte) (RPCRequest, *RPCError, json.RawMessage) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return RPCRequest{}, newRPCError(CodeParseError, "empty JSON-RPC message"), jsonNull
	}
	var root json.RawMessage
	if err := decodeSingleJSON(trimmed, &root); err != nil {
		return RPCRequest{}, newRPCError(CodeParseError, fmt.Sprintf("parse error: %v", err)), jsonNull
	}
	if !isJSONObject(root) {
		return RPCRequest{}, newRPCError(CodeInvalidRequest, "JSON-RPC message must be a single object"), jsonNull
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(root, &fields); err != nil {
		return RPCRequest{}, newRPCError(CodeParseError, fmt.Sprintf("parse error: %v", err)), jsonNull
	}
	return buildRPCRequest(fields)
}

func buildRPCRequest(fields map[string]json.RawMessage) (RPCRequest, *RPCError, json.RawMessage) {
	var req RPCRequest
	if rawID, ok := fields["id"]; ok {
		_ = req.ID.UnmarshalJSON(rawID)
		if err := req.ID.Validate(); err != nil {
			return RPCRequest{}, newRPCError(CodeInvalidRequest, err.Error()), jsonNull
		}
	}
	errID := req.EffectiveResponseID()
	if rawVer, ok := fields["jsonrpc"]; !ok || decodeSingleJSON(rawVer, &req.JSONRPC) != nil {
		return RPCRequest{}, newRPCError(CodeInvalidRequest, `jsonrpc must be "2.0"`), errID
	}
	if rawMethod, ok := fields["method"]; !ok || decodeSingleJSON(rawMethod, &req.Method) != nil {
		return RPCRequest{}, newRPCError(CodeInvalidRequest, "method must be a non-empty string"), errID
	}
	if rawParams, ok := fields["params"]; ok {
		req.Params = bytes.TrimSpace(rawParams)
	}
	if rpcErr := req.Validate(); rpcErr != nil {
		return RPCRequest{}, rpcErr, errID
	}
	return req, nil, errID
}

func decodeSingleJSON(raw []byte, dst any) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	if err := dec.Decode(dst); err != nil {
		return err
	}
	if _, err := dec.Token(); err != io.EOF {
		return errors.New("unexpected trailing JSON token")
	}
	return nil
}

func decodeSingleJSONNumber(raw []byte, dst *json.Number) error {
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.UseNumber()
	if err := dec.Decode(dst); err != nil {
		return err
	}
	if _, err := dec.Token(); err != io.EOF {
		return errors.New("unexpected trailing JSON token")
	}
	return nil
}

func isJSONObject(raw []byte) bool {
	trimmed := bytes.TrimSpace(raw)
	return len(trimmed) > 0 && trimmed[0] == '{'
}

func isJSONNull(raw []byte) bool {
	return bytes.Equal(bytes.TrimSpace(raw), jsonNull)
}

func isJSONNumber(raw []byte) bool {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return false
	}
	switch trimmed[0] {
	case '-', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9':
		var n json.Number
		return decodeSingleJSONNumber(trimmed, &n) == nil
	default:
		return false
	}
}
