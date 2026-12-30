package mcp

import (
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
	"sync"
	"testing"
)

type envelope struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  json.RawMessage `json:"result"`
	Error   *RPCError       `json:"error"`
}

func decodeEnvelope(t *testing.T, raw []byte) envelope {
	t.Helper()
	var env envelope
	if err := json.Unmarshal(raw, &env); err != nil {
		t.Fatalf("failed to unmarshal envelope %q: %v", string(raw), err)
	}
	return env
}

func assertNoHTMLEscaping(t *testing.T, raw []byte) {
	t.Helper()
	s := string(raw)
	for _, esc := range []string{`\u0026`, `\u003c`, `\u003e`} {
		if strings.Contains(s, esc) {
			t.Fatalf("unexpected HTML escape %q in wire response: %s", esc, s)
		}
	}
}

func TestRouterFraming(t *testing.T) {
	r := NewRouter()

	t.Run("AC1_valid_ids_and_notifications", func(t *testing.T) {
		validCases := []struct {
			name     string
			input    string
			wantEmit bool
			wantID   string
			wantRes  string
		}{
			{"AC1-01_int_id", `{"jsonrpc":"2.0","id":1,"method":"ping"}`, true, `1`, `{}`},
			{"AC1-02_string_id", `{"jsonrpc":"2.0","id":"req-abc","method":"ping"}`, true, `"req-abc"`, `{}`},
			{"AC1-03_null_id", `{"jsonrpc":"2.0","id":null,"method":"ping"}`, true, `null`, `{}`},
			{"AC1-04_initialized_notif", `{"jsonrpc":"2.0","method":"notifications/initialized"}`, false, "", ""},
			{"AC1-05_unknown_notif", `{"jsonrpc":"2.0","method":"notifications/unknown","params":{}}`, false, "", ""},
			{"AC1-06_idless_unknown", `{"jsonrpc":"2.0","method":"unknown/no-id"}`, false, "", ""},
		}
		for _, tc := range validCases {
			t.Run(tc.name, func(t *testing.T) {
				resp, emit := r.HandleRequest([]byte(tc.input))
				if emit != tc.wantEmit {
					t.Fatalf("emit=%v, want %v (resp=%s)", emit, tc.wantEmit, string(resp))
				}
				if !tc.wantEmit {
					if len(resp) != 0 {
						t.Fatalf("expected 0 bytes for notification, got %q", string(resp))
					}
					return
				}
				assertNoHTMLEscaping(t, resp)
				env := decodeEnvelope(t, resp)
				if env.JSONRPC != "2.0" {
					t.Fatalf("jsonrpc=%q, want 2.0", env.JSONRPC)
				}
				if string(bytes.TrimSpace(env.ID)) != tc.wantID {
					t.Fatalf("id=%s, want %s", string(env.ID), tc.wantID)
				}
				if env.Error != nil {
					t.Fatalf("unexpected error: %+v", env.Error)
				}
				if string(bytes.TrimSpace(env.Result)) != tc.wantRes {
					t.Fatalf("result=%s, want %s", string(env.Result), tc.wantRes)
				}
			})
		}
	})

	t.Run("AC1_errors_and_boundaries", func(t *testing.T) {
		errCases := []struct {
			name     string
			input    string
			wantCode int
			wantID   string
		}{
			{"AC1-07_method_not_found", `{"jsonrpc":"2.0","id":9,"method":"nonexistent/method"}`, CodeMethodNotFound, `9`},
			{"AC1-B01_batch_array", `[{"jsonrpc":"2.0","id":1,"method":"ping"}]`, CodeInvalidRequest, `null`},
			{"AC1-B02_bad_jsonrpc", `{"jsonrpc":"1.0","id":1,"method":"ping"}`, CodeInvalidRequest, `1`},
			{"AC1-B03_empty_method", `{"jsonrpc":"2.0","id":1,"method":""}`, CodeInvalidRequest, `1`},
			{"AC1-B04_bool_id", `{"jsonrpc":"2.0","id":true,"method":"ping"}`, CodeInvalidRequest, `null`},
			{"AC1-B05_array_id", `{"jsonrpc":"2.0","id":[1],"method":"ping"}`, CodeInvalidRequest, `null`},
			{"AC1-B06_object_id", `{"jsonrpc":"2.0","id":{"a":1},"method":"ping"}`, CodeInvalidRequest, `null`},
			{"AC1-B07_notif_with_id", `{"jsonrpc":"2.0","id":5,"method":"notifications/initialized"}`, CodeInvalidRequest, `5`},
			{"AC1-B08_truncated_json", `{"jsonrpc":"2.0","id":1,"method":"ping"`, CodeParseError, `null`},
			{"AC1-B09_trailing_tokens", `{"jsonrpc":"2.0","id":1,"method":"ping"}{"extra":1}`, CodeParseError, `null`},
			{"AC1-B10_empty_input", ``, CodeParseError, `null`},
			{"AC1-B10_whitespace_input", "   \t  ", CodeParseError, `null`},
			{"AC1-B11_number_root", `42`, CodeInvalidRequest, `null`},
			{"AC1-B11_string_root", `"hello"`, CodeInvalidRequest, `null`},
			{"AC1-B11_null_root", `null`, CodeInvalidRequest, `null`},
			{"numeric_jsonrpc_version", `{"jsonrpc":2,"id":1,"method":"ping"}`, CodeInvalidRequest, `1`},
			{"numeric_method_field", `{"jsonrpc":"2.0","id":1,"method":123}`, CodeInvalidRequest, `1`},
		}
		for _, tc := range errCases {
			t.Run(tc.name, func(t *testing.T) {
				resp, emit := r.HandleRequest([]byte(tc.input))
				if !emit {
					t.Fatalf("expected error response to be emitted")
				}
				assertNoHTMLEscaping(t, resp)
				env := decodeEnvelope(t, resp)
				if env.Error == nil {
					t.Fatalf("expected error %d, got result %s", tc.wantCode, string(env.Result))
				}
				if env.Error.Code != tc.wantCode {
					t.Fatalf("error.code=%d, want %d (msg=%s)", env.Error.Code, tc.wantCode, env.Error.Message)
				}
				if string(bytes.TrimSpace(env.ID)) != tc.wantID {
					t.Fatalf("id=%s, want %s", string(env.ID), tc.wantID)
				}
			})
		}
	})

	t.Run("value_object_methods_and_panic_recovery", func(t *testing.T) {
		id := RequestID{Raw: json.RawMessage("null"), Present: true}
		if !id.IsNull() {
			t.Fatalf("expected IsNull=true")
		}
		if marshaled, err := id.MarshalJSON(); err != nil || string(marshaled) != "null" {
			t.Fatalf("unexpected MarshalJSON: %q err=%v", string(marshaled), err)
		}
		if !(RPCError{Code: CodeInvalidParams}).IsProtocolError() {
			t.Fatalf("expected IsProtocolError=true")
		}
		if (RPCError{Code: -12345}).IsProtocolError() {
			t.Fatalf("expected IsProtocolError=false")
		}
		if !(RPCResponse{Error: newRPCError(CodeInternalError, "boom")}).IsError() {
			t.Fatalf("expected RPCResponse.IsError=true")
		}
		if err := (ToolContent{Type: "image"}).Validate(); err == nil {
			t.Fatalf("expected invalid content type error")
		}
		if err := (ToolCallResult{}).Validate(); err == nil {
			t.Fatalf("expected empty content error")
		}

		panicRouter := &Router{
			byName: map[string]Tool{"boom": panickingTool{}},
		}
		resp, emit := panicRouter.HandleRequest([]byte(`{"jsonrpc":"2.0","id":77,"method":"tools/call","params":{"name":"boom","arguments":{}}}`))
		if !emit {
			t.Fatalf("expected recovered panic response")
		}
		env := decodeEnvelope(t, resp)
		if env.Error == nil || env.Error.Code != CodeInternalError {
			t.Fatalf("expected -32603 on panic, got %s", string(resp))
		}
		if string(bytes.TrimSpace(env.ID)) != "77" {
			t.Fatalf("expected id=77 echoed on panic, got %s", string(env.ID))
		}
	})

	t.Run("concurrent_race_safety", func(t *testing.T) {
		expected, emit := r.HandleRequest([]byte(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
		if !emit {
			t.Fatalf("expected tools/list response")
		}
		var wg sync.WaitGroup
		errs := make(chan error, 32)
		for i := 0; i < 32; i++ {
			wg.Add(1)
			go func() {
				defer wg.Done()
				for j := 0; j < 20; j++ {
					got, ok := r.HandleRequest([]byte(`{"jsonrpc":"2.0","id":1,"method":"tools/list"}`))
					if !ok || !bytes.Equal(got, expected) {
						errs <- fmt.Errorf("non-deterministic tools/list response: ok=%v", ok)
						return
					}
				}
			}()
		}
		wg.Wait()
		close(errs)
		for err := range errs {
			t.Fatal(err)
		}
	})
}

type panickingTool struct{}

func (panickingTool) Definition() ToolDefinition {
	return ToolDefinition{Name: "boom", Description: "panics", InputSchema: json.RawMessage(`{"type":"object","properties":{},"additionalProperties":false}`)}
}

func (panickingTool) Execute(json.RawMessage) (ToolCallResult, *RPCError) {
	panic("boom")
}

func TestMCPDiscovery(t *testing.T) {
	r := NewRouter()

	t.Run("AC2-01_initialize_with_params", func(t *testing.T) {
		req := `{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"qa","version":"1.0"}}}`
		resp, emit := r.HandleRequest([]byte(req))
		if !emit {
			t.Fatalf("expected response")
		}
		env := decodeEnvelope(t, resp)
		if env.Error != nil {
			t.Fatalf("unexpected error: %+v", env.Error)
		}
		var res initializeResult
		if err := json.Unmarshal(env.Result, &res); err != nil {
			t.Fatalf("unmarshal initialize: %v", err)
		}
		if res.ProtocolVersion != ProtocolVersion {
			t.Fatalf("protocolVersion=%q, want %q", res.ProtocolVersion, ProtocolVersion)
		}
		if res.Capabilities.Tools.ListChanged {
			t.Fatalf("listChanged must be false")
		}
		if res.ServerInfo.Name == "" || res.ServerInfo.Version == "" {
			t.Fatalf("serverInfo must be populated: %+v", res.ServerInfo)
		}
	})

	t.Run("AC2-02_initialize_without_params", func(t *testing.T) {
		resp, emit := r.HandleRequest([]byte(`{"jsonrpc":"2.0","id":2,"method":"initialize"}`))
		if !emit {
			t.Fatalf("expected response")
		}
		env := decodeEnvelope(t, resp)
		if env.Error != nil {
			t.Fatalf("unexpected error: %+v", env.Error)
		}
	})

	t.Run("AC2-03_ping_without_initialize", func(t *testing.T) {
		resp, emit := r.HandleRequest([]byte(`{"jsonrpc":"2.0","id":3,"method":"ping"}`))
		if !emit {
			t.Fatalf("expected response")
		}
		env := decodeEnvelope(t, resp)
		if env.Error != nil || string(bytes.TrimSpace(env.Result)) != `{}` {
			t.Fatalf("unexpected ping response: %s", string(resp))
		}
	})

	t.Run("AC2-04_and_B01_B02_B04_tools_list", func(t *testing.T) {
		first, emit := r.HandleRequest([]byte(`{"jsonrpc":"2.0","id":4,"method":"tools/list"}`))
		if !emit {
			t.Fatalf("expected response")
		}
		second, emit := r.HandleRequest([]byte(`{"jsonrpc":"2.0","id":4,"method":"tools/list"}`))
		if !emit || !bytes.Equal(first, second) {
			t.Fatalf("tools/list must be byte-identical across repeated calls")
		}
		assertNoHTMLEscaping(t, first)

		var listRes toolsListResult
		env := decodeEnvelope(t, first)
		if err := json.Unmarshal(env.Result, &listRes); err != nil {
			t.Fatalf("unmarshal tools/list: %v", err)
		}
		wantOrder := []string{
			"validate_score",
			"lint_score",
			"dispatch_commands",
			"compile_playback",
			"encode_rehearsal_link",
			"import_musicxml",
			"export_musicxml",
		}
		if len(listRes.Tools) != len(wantOrder) {
			t.Fatalf("tools count=%d, want %d", len(listRes.Tools), len(wantOrder))
		}
		for i, want := range wantOrder {
			if listRes.Tools[i].Name != want {
				t.Fatalf("tools[%d].name=%q, want %q", i, listRes.Tools[i].Name, want)
			}
			if err := listRes.Tools[i].Validate(); err != nil {
				t.Fatalf("tools[%d] (%s) invalid definition: %v", i, want, err)
			}
		}

		// AC2-B04: optional cursor param does not panic or fail
		cursorResp, emit := r.HandleRequest([]byte(`{"jsonrpc":"2.0","id":5,"method":"tools/list","params":{"cursor":"invalid"}}`))
		if !emit || decodeEnvelope(t, cursorResp).Error != nil {
			t.Fatalf("tools/list with cursor failed: %s", string(cursorResp))
		}
	})

	t.Run("AC2-B03_tools_call_without_initialize", func(t *testing.T) {
		demo := loadDemoScoreRaw(t)
		req := fmt.Sprintf(`{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"validate_score","arguments":{"score":%s}}}`, string(demo))
		resp, emit := r.HandleRequest([]byte(req))
		if !emit {
			t.Fatalf("expected response")
		}
		env := decodeEnvelope(t, resp)
		if env.Error != nil {
			t.Fatalf("unexpected protocol error: %+v", env.Error)
		}
		res := decodeToolResult(t, env.Result)
		if res.IsError {
			t.Fatalf("unexpected domain error: %s", res.Content[0].Text)
		}
	})
}

func TestTwoTierErrors(t *testing.T) {
	r := NewRouter()
	demo := loadDemoScoreRaw(t)

	overLimitCmds := make([]string, MaxDispatchCommands+1)
	for i := range overLimitCmds {
		overLimitCmds[i] = `{"type":"SetTempo","bpm":96}`
	}

	tier1Cases := []struct {
		name  string
		input string
	}{
		{"AC3-01_non_object_params", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":"not-an-object"}`},
		{"AC3-02_unknown_tool", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"unknown_tool","arguments":{}}}`},
		{"AC3-03_non_object_arguments", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"validate_score","arguments":"bad"}}`},
		{"AC3-04_unknown_arg_key", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"validate_score","arguments":{"score":{},"bogus":1}}}`},
		{"AC3-05_missing_score", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"validate_score","arguments":{}}}`},
		{"AC3-06_null_score", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"validate_score","arguments":{"score":null}}}`},
		{"AC3-07_stringified_score", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"validate_score","arguments":{"score":"{\"a\":1}"}}}`},
		{"AC3-08_empty_commands", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"dispatch_commands","arguments":{"score":{},"commands":[]}}}`},
		{"AC3-09_1025_commands", fmt.Sprintf(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"dispatch_commands","arguments":{"score":{},"commands":[%s]}}}`, strings.Join(overLimitCmds, ","))},
		{"AC3-10_negative_revision", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"compile_playback","arguments":{"score":{},"revision":-1}}}`},
		{"AC3-11_pack_and_customJson", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"lint_score","arguments":{"score":{},"pack":"choral","customJson":"{}"}}}`},
		{"AC3-12_import_neither", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"import_musicxml","arguments":{}}}`},
		{"AC3-13_import_both", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"import_musicxml","arguments":{"xml":"<score-partwise/>","mxlBase64":"UEsDB"}}}`},
		{"non_integer_revision", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"compile_playback","arguments":{"score":{},"revision":1.5}}}`},
		{"non_number_rate", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"encode_rehearsal_link","arguments":{"score":{},"rate":"0.8"}}}`},
		{"unknown_params_key", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"validate_score","arguments":{},"extra":1}}`},
		{"non_object_meta", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"validate_score","arguments":{},"_meta":"bad"}}`},
	}
	for _, tc := range tier1Cases {
		t.Run(tc.name, func(t *testing.T) {
			resp, emit := r.HandleRequest([]byte(tc.input))
			if !emit {
				t.Fatalf("expected -32602 error response")
			}
			env := decodeEnvelope(t, resp)
			if env.Error == nil || env.Error.Code != CodeInvalidParams {
				t.Fatalf("expected -32602, got %s", string(resp))
			}
		})
	}

	tier2Cases := []struct {
		name  string
		input string
	}{
		{"AC3-D01_invalid_score_payload", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"validate_score","arguments":{"score":{"notAScore":true}}}}`},
		{"AC3-D02_unknown_pack", fmt.Sprintf(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"lint_score","arguments":{"score":%s,"pack":"does-not-exist"}}}`, string(demo))},
		{"AC3-D03_invalid_xml", `{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"import_musicxml","arguments":{"xml":"<invalid/>"}}}`},
	}
	for _, tc := range tier2Cases {
		t.Run(tc.name, func(t *testing.T) {
			resp, emit := r.HandleRequest([]byte(tc.input))
			if !emit {
				t.Fatalf("expected tool error result")
			}
			assertNoHTMLEscaping(t, resp)
			env := decodeEnvelope(t, resp)
			if env.Error != nil {
				t.Fatalf("expected Tier 2 isError:true, got protocol error: %+v", env.Error)
			}
			res := decodeToolResult(t, env.Result)
			if !res.IsError {
				t.Fatalf("expected isError:true, got %s", string(env.Result))
			}
			if len(res.Content) != 1 || res.Content[0].Type != "text" {
				t.Fatalf("unexpected content blocks: %+v", res.Content)
			}
			var dom map[string]any
			if err := json.Unmarshal([]byte(res.Content[0].Text), &dom); err != nil {
				t.Fatalf("expected DomainError JSON text, got %q: %v", res.Content[0].Text, err)
			}
			if dom["code"] == "" || dom["message"] == "" {
				t.Fatalf("DomainError JSON missing code/message: %v", dom)
			}
		})
	}
}
