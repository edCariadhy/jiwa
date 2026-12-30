package main

import (
	"encoding/json"
	"fmt"
	"strings"
	"sync"

	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/mcp"
)

const mcpDisposedMessage = "mcp wasm bridge disposed"

// MCPPayloadPolicy enforces bounded byte and UTF-16 code-unit lengths at the JS<->WASM MCP boundary.
type MCPPayloadPolicy struct {
	MaxBytes int
}

// DefaultMCPPayloadPolicy returns the shared 32 MiB MCP JSON-RPC payload ceiling.
func DefaultMCPPayloadPolicy() MCPPayloadPolicy {
	return MCPPayloadPolicy{MaxBytes: mcp.MaxMCPMessageBytes}
}

// NewMCPPayloadPolicy constructs a policy, normalizing non-positive ceilings to mcp.MaxMCPMessageBytes.
func NewMCPPayloadPolicy(maxBytes int) MCPPayloadPolicy {
	if maxBytes <= 0 {
		return DefaultMCPPayloadPolicy()
	}
	return MCPPayloadPolicy{MaxBytes: maxBytes}
}

// Max returns the effective positive payload ceiling in bytes / UTF-16 code units.
func (p MCPPayloadPolicy) Max() int {
	if p.MaxBytes <= 0 {
		return mcp.MaxMCPMessageBytes
	}
	return p.MaxBytes
}

// ValidateLength rejects negative lengths or lengths strictly exceeding Max().
// Zero is explicitly permitted so empty requests classify as -32700 Parse Error downstream.
func (p MCPPayloadPolicy) ValidateLength(n int) error {
	limit := p.Max()
	if n < 0 {
		return score.NewDomainError(score.ErrPayloadTooLarge, fmt.Sprintf("mcp payload length %d must not be negative", n))
	}
	if n > limit {
		return score.NewDomainError(
			score.ErrPayloadTooLarge,
			fmt.Sprintf("mcp payload size %d exceeds %d byte limit", n, limit),
		)
	}
	return nil
}

// ValidateString validates the UTF-8 byte length of raw against the policy cap.
func (p MCPPayloadPolicy) ValidateString(raw string) error {
	return p.ValidateLength(len(raw))
}

// ValidateBytes validates the byte length of raw against the policy cap.
func (p MCPPayloadPolicy) ValidateBytes(raw []byte) error {
	return p.ValidateLength(len(raw))
}

type mcpRPCError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type mcpRPCErrorResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Error   mcpRPCError     `json:"error"`
}

func mcpErrorJSON(code int, message string) string {
	return marshalCompact(mcpRPCErrorResponse{
		JSONRPC: "2.0",
		ID:      json.RawMessage("null"),
		Error: mcpRPCError{
			Code:    code,
			Message: message,
		},
	})
}

func mcpDisposedErrorJSON() string {
	return mcpErrorJSON(mcp.CodeInternalError, mcpDisposedMessage)
}

// MCPBridgeHandler is the host-testable, stateless, concurrency-safe WASM adapter for pkg/mcp.
// It holds zero references to BridgeHandler, session.Session, or RulePackSessionState.
type MCPBridgeHandler struct {
	mu       sync.RWMutex
	handler  mcp.RequestHandler
	policy   MCPPayloadPolicy
	disposed bool
}

// NewMCPBridgeHandler constructs a handler wired to the canonical stateless mcp.Router and 32 MiB policy.
func NewMCPBridgeHandler() *MCPBridgeHandler {
	return NewMCPBridgeHandlerWithConfig(mcp.NewRouter(), DefaultMCPPayloadPolicy())
}

// NewMCPBridgeHandlerWithConfig injects a custom RequestHandler and payload policy (defaulting nil/non-positive values).
func NewMCPBridgeHandlerWithConfig(handler mcp.RequestHandler, policy MCPPayloadPolicy) *MCPBridgeHandler {
	if handler == nil {
		handler = mcp.NewRouter()
	}
	return &MCPBridgeHandler{
		handler: handler,
		policy:  NewMCPPayloadPolicy(policy.MaxBytes),
	}
}

// HandleRequest validates payload bounds and dispatches one JSON-RPC 2.0 frame to pkg/mcp.
// Valid notifications return the empty string "". Disposed handlers return -32603.
func (h *MCPBridgeHandler) HandleRequest(raw string) string {
	if h == nil {
		return mcpDisposedErrorJSON()
	}
	h.mu.RLock()
	defer h.mu.RUnlock()

	if h.disposed || h.handler == nil {
		return mcpDisposedErrorJSON()
	}
	if err := h.policy.ValidateString(raw); err != nil {
		return mcpErrorJSON(mcp.CodeInvalidRequest, err.Error())
	}
	if strings.TrimSpace(raw) == "" {
		return mcpErrorJSON(mcp.CodeParseError, "empty JSON-RPC request")
	}
	resp, emit := h.handler.HandleRequest([]byte(raw))
	if !emit {
		return ""
	}
	return string(resp)
}

// Dispose idempotently marks the bridge disposed and releases the underlying RequestHandler reference.
func (h *MCPBridgeHandler) Dispose() {
	if h == nil {
		return
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	h.disposed = true
	h.handler = nil
}

// IsDisposed reports whether the bridge has been disposed (or is nil).
func (h *MCPBridgeHandler) IsDisposed() bool {
	if h == nil {
		return true
	}
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.disposed
}

// Policy returns the immutable payload policy for pre-copy JS-boundary length checks.
func (h *MCPBridgeHandler) Policy() MCPPayloadPolicy {
	if h == nil {
		return DefaultMCPPayloadPolicy()
	}
	return h.policy
}

// RejectInvalidRequest formats a canonical compact JSON-RPC 2.0 -32600 error envelope with id:null.
func (h *MCPBridgeHandler) RejectInvalidRequest(reason string) string {
	return mcpErrorJSON(mcp.CodeInvalidRequest, reason)
}
