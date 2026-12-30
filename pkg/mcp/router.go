package mcp

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"strings"
)

type initializeResult struct {
	ProtocolVersion string                 `json:"protocolVersion"`
	Capabilities    initializeCapabilities `json:"capabilities"`
	ServerInfo      serverInfoPayload      `json:"serverInfo"`
}

type initializeCapabilities struct {
	Tools toolCapabilities `json:"tools"`
}

type toolCapabilities struct {
	ListChanged bool `json:"listChanged"`
}

type serverInfoPayload struct {
	Name    string `json:"name"`
	Version string `json:"version"`
}

type toolsListResult struct {
	Tools []ToolDefinition `json:"tools"`
}

type toolCallParams struct {
	Name      *string         `json:"name"`
	Arguments json.RawMessage `json:"arguments"`
	Meta      json.RawMessage `json:"_meta"`
}

// Router is an immutable, stateless MCP 2024-11-05 JSON-RPC 2.0 request router.
type Router struct {
	tools  []Tool
	byName map[string]Tool
	defs   []ToolDefinition
}

// NewRouter constructs an immutable Router with all 7 canonical score tools registered.
func NewRouter() *Router {
	tools := canonicalTools()
	byName := make(map[string]Tool, len(tools))
	defs := make([]ToolDefinition, len(tools))
	for i, tool := range tools {
		def := tool.Definition()
		defs[i] = def
		byName[def.Name] = tool
	}
	return &Router{
		tools:  tools,
		byName: byName,
		defs:   defs,
	}
}

// ToolDefinitions returns a defensive copy of the canonical 7-tool definition list.
func (r *Router) ToolDefinitions() []ToolDefinition {
	if r == nil {
		return []ToolDefinition{}
	}
	out := make([]ToolDefinition, len(r.defs))
	for i, def := range r.defs {
		out[i] = ToolDefinition{
			Name:        def.Name,
			Description: def.Description,
			InputSchema: append(json.RawMessage(nil), def.InputSchema...),
		}
	}
	return out
}

// HandleRequest parses, validates, and routes one raw JSON-RPC 2.0 frame.
// Notifications return (nil, false). Recovered panics return a compact -32603 frame.
func (r *Router) HandleRequest(raw []byte) (resp []byte, emit bool) {
	respID := append(json.RawMessage(nil), jsonNull...)
	defer func() {
		if rec := recover(); rec != nil {
			resp = MarshalErrorResponse(respID, CodeInternalError, fmt.Sprintf("internal error: %v", rec))
			emit = true
		}
	}()

	if r == nil {
		return MarshalErrorResponse(respID, CodeInternalError, "router is nil"), true
	}
	req, parseErr, errID := parseRPCFrame(raw)
	if parseErr != nil {
		return MarshalErrorResponse(errID, parseErr.Code, parseErr.Message), true
	}
	if req.IsNotification() {
		return nil, false
	}
	respID = req.EffectiveResponseID()
	if rpcErr := validateOptionalObjectParams(req.Params); rpcErr != nil {
		return MarshalErrorResponse(respID, rpcErr.Code, rpcErr.Message), true
	}
	result, rpcErr := r.dispatch(req)
	if rpcErr != nil {
		return MarshalErrorResponse(respID, rpcErr.Code, rpcErr.Message), true
	}
	out, err := (RPCResponse{JSONRPC: "2.0", ID: respID, Result: result}).MarshalCompact()
	if err != nil {
		return MarshalErrorResponse(respID, CodeInternalError, fmt.Sprintf("failed to encode response: %v", err)), true
	}
	return out, true
}

func (r *Router) dispatch(req RPCRequest) (any, *RPCError) {
	switch req.Method {
	case "initialize":
		return initializeResult{
			ProtocolVersion: ProtocolVersion,
			Capabilities: initializeCapabilities{
				Tools: toolCapabilities{ListChanged: false},
			},
			ServerInfo: serverInfoPayload{
				Name:    ServerName,
				Version: ServerVersion,
			},
		}, nil
	case "ping":
		return struct{}{}, nil
	case "tools/list":
		return toolsListResult{Tools: r.ToolDefinitions()}, nil
	case "tools/call":
		return r.handleToolCall(req.Params)
	default:
		return nil, newRPCError(CodeMethodNotFound, fmt.Sprintf("method not found: %s", req.Method))
	}
}

func (r *Router) handleToolCall(rawParams json.RawMessage) (any, *RPCError) {
	params, rpcErr := decodeToolCallParams(rawParams)
	if rpcErr != nil {
		return nil, rpcErr
	}
	tool, ok := r.byName[*params.Name]
	if !ok {
		return nil, newRPCError(CodeInvalidParams, fmt.Sprintf("unknown tool: %s", *params.Name))
	}
	res, callErr := tool.Execute(params.Arguments)
	if callErr != nil {
		return nil, callErr
	}
	return res, nil
}

func decodeToolCallParams(raw json.RawMessage) (toolCallParams, *RPCError) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || isJSONNull(trimmed) {
		return toolCallParams{}, newRPCError(CodeInvalidParams, "tools/call params must be a JSON object")
	}
	if !isJSONObject(trimmed) {
		return toolCallParams{}, newRPCError(CodeInvalidParams, "tools/call params must be a JSON object")
	}
	var params toolCallParams
	dec := json.NewDecoder(bytes.NewReader(trimmed))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&params); err != nil {
		return toolCallParams{}, newRPCError(CodeInvalidParams, fmt.Sprintf("invalid tools/call params: %v", err))
	}
	if _, err := dec.Token(); err != io.EOF {
		return toolCallParams{}, newRPCError(CodeInvalidParams, "unexpected trailing token in tools/call params")
	}
	if params.Name == nil || strings.TrimSpace(*params.Name) == "" {
		return toolCallParams{}, newRPCError(CodeInvalidParams, "tools/call requires non-empty tool name")
	}
	if rpcErr := validateOptionalObjectField(params.Arguments, "arguments"); rpcErr != nil {
		return toolCallParams{}, rpcErr
	}
	if rpcErr := validateOptionalObjectField(params.Meta, "_meta"); rpcErr != nil {
		return toolCallParams{}, rpcErr
	}
	return params, nil
}

func validateOptionalObjectParams(raw json.RawMessage) *RPCError {
	return validateOptionalObjectField(raw, "params")
}

func validateOptionalObjectField(raw json.RawMessage, name string) *RPCError {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || isJSONNull(trimmed) {
		return nil
	}
	if !isJSONObject(trimmed) {
		return newRPCError(CodeInvalidParams, fmt.Sprintf("%s must be a JSON object", name))
	}
	return nil
}
