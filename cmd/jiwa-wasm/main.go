//go:build js && wasm

package main

import (
	"fmt"
	"sync"
	"syscall/js"

	"github.com/jiwa/jiwa/pkg/core/score"
)

func extractImportBytes(arg, uint8ArrayCtor, objectCtor js.Value, policy ImportPayloadPolicy) ([]byte, error) {
	if arg.Type() == js.TypeObject && !arg.IsNull() && arg.InstanceOf(uint8ArrayCtor) {
		byteLen := arg.Get("byteLength").Int()
		if err := policy.ValidateLength(byteLen); err != nil {
			return nil, err
		}
		buf := make([]byte, byteLen)
		if copied := js.CopyBytesToGo(buf, arg); copied != byteLen {
			return nil, score.NewDomainError(
				score.ErrUnsupportedMusicXML,
				fmt.Sprintf("short Uint8Array copy: got %d of %d bytes", copied, byteLen),
			)
		}
		return buf, nil
	}
	if arg.Type() == js.TypeString {
		// Box string via Object(arg) because syscall/js panics on Value.Length/Value.Get for primitive strings.
		// This reads UTF-16 length in O(1) under strict CSP before calling arg.String() to copy bytes into Go.
		strLen := objectCtor.Invoke(arg).Get("length").Int()
		if err := policy.ValidateLength(strLen); err != nil {
			return nil, err
		}
		raw := []byte(arg.String())
		if err := policy.ValidateBytes(raw); err != nil {
			return nil, err
		}
		return raw, nil
	}
	return nil, score.NewDomainError(score.ErrUnsupportedMusicXML, "importMusicXml expects string or Uint8Array")
}

func extractBoundedString(arg, objectCtor js.Value, policy RulePackPayloadPolicy) (string, error) {
	if arg.Type() != js.TypeString {
		return "", score.NewDomainError(score.ErrInvalidScore, "expected string argument")
	}
	// Box string via Object(arg) because syscall/js panics on Value.Length/Value.Get for primitive strings.
	strLen := objectCtor.Invoke(arg).Get("length").Int()
	if err := policy.ValidateLength(strLen); err != nil {
		return "", err
	}
	raw := arg.String()
	if err := policy.ValidateLength(len(raw)); err != nil {
		return "", err
	}
	return raw, nil
}

func extractBoundedMCPRequest(arg, objectCtor js.Value, policy MCPPayloadPolicy) (string, error) {
	if arg.Type() != js.TypeString {
		return "", score.NewDomainError(score.ErrInvalidScore, "expected string JSON-RPC request argument")
	}
	// Box string via Object(arg) because syscall/js panics on Value.Length/Value.Get for primitive strings.
	// UTF-16 code-unit length <= UTF-8 byte length for all valid Unicode, so rejecting > MaxBytes here is O(1) and zero-copy.
	strLen := objectCtor.Invoke(arg).Get("length").Int()
	if err := policy.ValidateLength(strLen); err != nil {
		return "", err
	}
	raw := arg.String()
	if err := policy.ValidateString(raw); err != nil {
		return "", err
	}
	return raw, nil
}

func main() {
	handler := NewBridgeHandler()
	mcpHandler := NewMCPBridgeHandler()
	uint8ArrayCtor := js.Global().Get("Uint8Array")
	objectCtor := js.Global().Get("Object")
	var funcs []js.Func
	var disposeOnce sync.Once
	done := make(chan struct{})

	register := func(obj js.Value, name string, fn func(this js.Value, args []js.Value) any) {
		jf := js.FuncOf(fn)
		funcs = append(funcs, jf)
		obj.Set(name, jf)
	}

	mcpBridge := objectCtor.New()
	register(mcpBridge, "handleMcpRequest", func(_ js.Value, args []js.Value) any {
		if mcpHandler == nil || mcpHandler.IsDisposed() {
			return mcpDisposedErrorJSON()
		}
		if len(args) < 1 {
			return mcpHandler.RejectInvalidRequest("missing JSON-RPC request argument")
		}
		raw, err := extractBoundedMCPRequest(args[0], objectCtor, mcpHandler.Policy())
		if err != nil {
			return mcpHandler.RejectInvalidRequest(err.Error())
		}
		return mcpHandler.HandleRequest(raw)
	})

	bridge := js.Global().Get("Object").New()
	disposedErr := `{"ok":false,"error":{"code":"ErrInvalidScore","message":"wasm bridge disposed"}}`

	register(bridge, "newSession", func(_ js.Value, _ []js.Value) any {
		if handler == nil {
			return disposedErr
		}
		return handler.NewSession()
	})
	register(bridge, "newPreset", func(_ js.Value, args []js.Value) any {
		if handler == nil || len(args) < 1 {
			return `{"ok":false,"error":{"code":"ErrInvalidTarget","message":"missing preset argument"}}`
		}
		return handler.NewPreset(args[0].String())
	})
	register(bridge, "dispatch", func(_ js.Value, args []js.Value) any {
		if handler == nil || len(args) < 1 {
			return `{"ok":false,"error":{"code":"ErrInvalidTarget","message":"missing command argument"}}`
		}
		return handler.Dispatch(args[0].String())
	})
	register(bridge, "parseDslAndApply", func(_ js.Value, args []js.Value) any {
		if handler == nil || len(args) < 1 {
			return `{"ok":false,"error":{"code":"ErrDslSyntax","message":"missing dsl request argument"}}`
		}
		return handler.ParseDslAndApply(args[0].String())
	})
	register(bridge, "undo", func(_ js.Value, _ []js.Value) any {
		if handler == nil {
			return disposedErr
		}
		return handler.Undo()
	})
	register(bridge, "redo", func(_ js.Value, _ []js.Value) any {
		if handler == nil {
			return disposedErr
		}
		return handler.Redo()
	})
	register(bridge, "listRulePacks", func(_ js.Value, _ []js.Value) any {
		if handler == nil {
			return "[]"
		}
		return handler.ListRulePacks()
	})
	register(bridge, "setRulePack", func(_ js.Value, args []js.Value) any {
		if handler == nil {
			return disposedErr
		}
		if len(args) < 1 || args[0].Type() == js.TypeUndefined || args[0].Type() == js.TypeNull {
			return handler.RejectRulePack(score.NewDomainError(score.ErrInvalidScore, "missing rule pack request"))
		}
		reqJSON, err := extractBoundedString(args[0], objectCtor, handler.rulePackPolicy)
		if err != nil {
			return handler.RejectRulePack(err)
		}
		return handler.SetRulePack(reqJSON)
	})
	register(bridge, "lint", func(_ js.Value, args []js.Value) any {
		if handler == nil {
			return "[]"
		}
		if len(args) < 1 || args[0].Type() == js.TypeUndefined || args[0].Type() == js.TypeNull {
			return handler.Lint()
		}
		optPack, err := extractBoundedString(args[0], objectCtor, handler.rulePackPolicy)
		if err != nil {
			return handler.errorResponse(err)
		}
		return handler.Lint(optPack)
	})
	register(bridge, "compilePlayback", func(_ js.Value, args []js.Value) any {
		if handler == nil {
			return disposedErr
		}
		opts := ""
		if len(args) >= 1 && args[0].Type() == js.TypeString {
			opts = args[0].String()
		}
		return handler.CompilePlayback(opts)
	})
	register(bridge, "exportJson", func(_ js.Value, _ []js.Value) any {
		if handler == nil {
			return ""
		}
		return handler.ExportJSON()
	})
	register(bridge, "loadJson", func(_ js.Value, args []js.Value) any {
		if handler == nil || len(args) < 1 {
			return `{"ok":false,"error":{"code":"ErrInvalidScore","message":"missing json argument"}}`
		}
		return handler.LoadJSON(args[0].String())
	})
	register(bridge, "importMusicXml", func(_ js.Value, args []js.Value) any {
		if handler == nil {
			return `{"ok":false,"error":{"code":"ErrUnsupportedMusicXML","message":"wasm bridge disposed"}}`
		}
		if len(args) < 1 {
			return handler.RejectImport("missing musicxml payload")
		}
		raw, err := extractImportBytes(args[0], uint8ArrayCtor, objectCtor, handler.importPolicy)
		if err != nil {
			return handler.RejectImport(err.Error())
		}
		return handler.ImportMusicXMLBytes(raw)
	})
	register(bridge, "exportMusicXml", func(_ js.Value, _ []js.Value) any {
		if handler == nil {
			return ""
		}
		return handler.ExportMusicXML()
	})
	register(bridge, "encodeRehearsalLink", func(_ js.Value, args []js.Value) any {
		if handler == nil {
			return disposedErr
		}
		params := ""
		if len(args) >= 1 && args[0].Type() == js.TypeString {
			params = args[0].String()
		}
		return handler.EncodeRehearsalLink(params)
	})
	register(bridge, "decodeRehearsalLink", func(_ js.Value, args []js.Value) any {
		if handler == nil || len(args) < 1 {
			return `{"ok":false,"error":{"code":"ErrInvalidScore","message":"missing hash argument"}}`
		}
		return handler.DecodeRehearsalLink(args[0].String())
	})
	register(bridge, "markClean", func(_ js.Value, _ []js.Value) any {
		if handler == nil {
			return "{}"
		}
		return handler.MarkClean()
	})
	register(bridge, "dispose", func(_ js.Value, _ []js.Value) any {
		disposeOnce.Do(func() {
			handler = nil
			if mcpHandler != nil {
				mcpHandler.Dispose()
				mcpHandler = nil
			}
			js.Global().Delete("__jiwaMcp")
			js.Global().Delete("__jiwaCore")
			for _, jf := range funcs {
				jf.Release()
			}
			funcs = nil
			close(done)
		})
		return nil
	})

	// Mount __jiwaMcp strictly BEFORE __jiwaCore so callers polling __jiwaCore always observe __jiwaMcp ready.
	js.Global().Set("__jiwaMcp", mcpBridge)
	js.Global().Set("__jiwaCore", bridge)
	<-done
}
