//go:build js && wasm

package main

import (
	"sync"
	"syscall/js"
)

func main() {
	handler := NewBridgeHandler()
	var funcs []js.Func
	var disposeOnce sync.Once
	done := make(chan struct{})

	register := func(obj js.Value, name string, fn func(this js.Value, args []js.Value) any) {
		jf := js.FuncOf(fn)
		funcs = append(funcs, jf)
		obj.Set(name, jf)
	}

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
	register(bridge, "lint", func(_ js.Value, _ []js.Value) any {
		if handler == nil {
			return "[]"
		}
		return handler.Lint()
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
		if handler == nil || len(args) < 1 {
			return `{"ok":false,"error":{"code":"ErrUnsupportedMusicXML","message":"missing xml argument"}}`
		}
		return handler.ImportMusicXML(args[0].String())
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
			js.Global().Delete("__jiwaCore")
			for _, jf := range funcs {
				jf.Release()
			}
			funcs = nil
			close(done)
		})
		return nil
	})

	js.Global().Set("__jiwaCore", bridge)
	<-done
}
