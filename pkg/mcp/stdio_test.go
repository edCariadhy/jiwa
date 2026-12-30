package mcp

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"strings"
	"testing"
	"time"
)

type failingWriter struct {
	err error
}

func (f failingWriter) Write([]byte) (int, error) {
	return 0, f.err
}

type splitChunkReader struct {
	chunks [][]byte
	idx    int
}

func (r *splitChunkReader) Read(p []byte) (int, error) {
	if r.idx >= len(r.chunks) {
		return 0, io.EOF
	}
	c := r.chunks[r.idx]
	r.idx++
	n := copy(p, c)
	if n < len(c) {
		r.chunks[r.idx-1] = c[n:]
		r.idx--
	}
	return n, nil
}

func TestStdioFraming(t *testing.T) {
	router := NewRouter()

	t.Run("AC7-01_large_musicxml_payload_over_64KiB", func(t *testing.T) {
		xmlBytes, err := os.ReadFile("../../testdata/corpus/chamber/corelli-op3no1-grave.xml")
		if err != nil {
			t.Fatalf("read corelli fixture: %v", err)
		}
		xmlJSON, err := json.Marshal(string(xmlBytes))
		if err != nil {
			t.Fatalf("marshal xml: %v", err)
		}
		line := fmt.Sprintf(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"import_musicxml","arguments":{"xml":%s}}}`+"\n", string(xmlJSON))
		if len(line) <= 64*1024 {
			t.Fatalf("expected payload > 64 KiB, got %d", len(line))
		}
		var out bytes.Buffer
		if err := ServeStdio(strings.NewReader(line), &out, router); err != nil {
			t.Fatalf("ServeStdio failed: %v", err)
		}
		lines := strings.Split(strings.TrimSuffix(out.String(), "\n"), "\n")
		if len(lines) != 1 {
			t.Fatalf("expected 1 response line, got %d", len(lines))
		}
		env := decodeEnvelope(t, []byte(lines[0]))
		if env.Error != nil {
			t.Fatalf("unexpected protocol error: %+v", env.Error)
		}
		res := decodeToolResult(t, env.Result)
		if res.IsError {
			t.Fatalf("import_musicxml failed: %s", res.Content[0].Text)
		}
	})

	t.Run("AC7-02_crlf_including_split_boundary", func(t *testing.T) {
		req := `{"jsonrpc":"2.0","id":2,"method":"ping"}`
		in := &splitChunkReader{
			chunks: [][]byte{
				[]byte(req + "\r"),
				[]byte("\n"),
			},
		}
		var out bytes.Buffer
		if err := ServeStdio(in, &out, router); err != nil {
			t.Fatalf("ServeStdio failed: %v", err)
		}
		want := `{"jsonrpc":"2.0","id":2,"result":{}}` + "\n"
		if out.String() != want {
			t.Fatalf("got %q, want %q", out.String(), want)
		}
	})

	t.Run("AC7-03_blank_and_whitespace_lines_skipped", func(t *testing.T) {
		in := "\n   \t\r\n" + `{"jsonrpc":"2.0","id":3,"method":"ping"}` + "\n\n"
		var out bytes.Buffer
		if err := ServeStdio(strings.NewReader(in), &out, router); err != nil {
			t.Fatalf("ServeStdio failed: %v", err)
		}
		want := `{"jsonrpc":"2.0","id":3,"result":{}}` + "\n"
		if out.String() != want {
			t.Fatalf("got %q, want %q", out.String(), want)
		}
	})

	t.Run("AC7-04_final_frame_without_trailing_newline", func(t *testing.T) {
		in := `{"jsonrpc":"2.0","id":4,"method":"ping"}`
		var out bytes.Buffer
		if err := ServeStdio(strings.NewReader(in), &out, router); err != nil {
			t.Fatalf("ServeStdio failed: %v", err)
		}
		want := `{"jsonrpc":"2.0","id":4,"result":{}}` + "\n"
		if out.String() != want {
			t.Fatalf("got %q, want %q", out.String(), want)
		}
	})

	t.Run("AC7-05_interactive_io_pipe_flush_and_silent_notification", func(t *testing.T) {
		inR, inW := io.Pipe()
		outR, outW := io.Pipe()
		done := make(chan error, 1)
		go func() {
			err := ServeStdio(inR, outW, router)
			_ = outW.Close()
			done <- err
		}()

		if _, err := io.WriteString(inW, `{"jsonrpc":"2.0","method":"notifications/initialized"}`+"\n"); err != nil {
			t.Fatalf("write notif: %v", err)
		}
		if _, err := io.WriteString(inW, `{"jsonrpc":"2.0","id":5,"method":"ping"}`+"\n"); err != nil {
			t.Fatalf("write ping: %v", err)
		}

		lineCh := make(chan string, 1)
		errCh := make(chan error, 1)
		go func() {
			line, err := bufio.NewReader(outR).ReadString('\n')
			if err != nil {
				errCh <- err
				return
			}
			lineCh <- line
		}()

		select {
		case err := <-errCh:
			t.Fatalf("pipe read failed: %v", err)
		case line := <-lineCh:
			want := `{"jsonrpc":"2.0","id":5,"result":{}}` + "\n"
			if line != want {
				t.Fatalf("got %q, want %q", line, want)
			}
		case <-time.After(3 * time.Second):
			t.Fatalf("timed out waiting for flushed ping response on open pipe")
		}

		_ = inW.Close()
		if err := <-done; err != nil {
			t.Fatalf("ServeStdio returned error: %v", err)
		}
	})

	t.Run("AC7-06_oversized_drain_and_recovery", func(t *testing.T) {
		oversized := strings.Repeat("x", 70*1024) + "\n"
		ping := `{"jsonrpc":"2.0","id":6,"method":"ping"}` + "\n"
		var out bytes.Buffer
		err := ServeStdioWithOptions(strings.NewReader(oversized+ping), &out, router, StdioOptions{MaxMessageBytes: 1024})
		if err != nil {
			t.Fatalf("ServeStdioWithOptions failed: %v", err)
		}
		lines := strings.Split(strings.TrimSuffix(out.String(), "\n"), "\n")
		if len(lines) != 2 {
			t.Fatalf("expected 2 lines (error + ping), got %d: %q", len(lines), out.String())
		}
		errEnv := decodeEnvelope(t, []byte(lines[0]))
		if errEnv.Error == nil || errEnv.Error.Code != CodeInvalidRequest || string(bytes.TrimSpace(errEnv.ID)) != "null" {
			t.Fatalf("expected -32600 id:null for oversized frame, got %s", lines[0])
		}
		pingEnv := decodeEnvelope(t, []byte(lines[1]))
		if pingEnv.Error != nil || string(bytes.TrimSpace(pingEnv.ID)) != "6" {
			t.Fatalf("expected recovered ping id:6, got %s", lines[1])
		}
	})

	t.Run("AC7-06_exact_maxBytes_with_crlf_succeeds", func(t *testing.T) {
		base := `{"jsonrpc":"2.0","id":9,"method":"ping"}`
		padded := base + strings.Repeat(" ", 1024-len(base))
		in := &splitChunkReader{
			chunks: [][]byte{
				[]byte(padded + "\r"),
				[]byte("\n"),
			},
		}
		var out bytes.Buffer
		err := ServeStdioWithOptions(in, &out, router, StdioOptions{MaxMessageBytes: 1024})
		if err != nil {
			t.Fatalf("exact maxBytes+CRLF failed: %v", err)
		}
		want := `{"jsonrpc":"2.0","id":9,"result":{}}` + "\n"
		if out.String() != want {
			t.Fatalf("got %q, want %q", out.String(), want)
		}
	})

	t.Run("AC7-07_write_error_propagates", func(t *testing.T) {
		in := strings.NewReader(`{"jsonrpc":"2.0","id":7,"method":"ping"}` + "\n")
		err := ServeStdio(in, failingWriter{err: io.ErrClosedPipe}, router)
		if !errors.Is(err, io.ErrClosedPipe) {
			t.Fatalf("expected io.ErrClosedPipe, got %v", err)
		}
	})

	t.Run("nil_args_and_invalid_options", func(t *testing.T) {
		if err := ServeStdio(nil, &bytes.Buffer{}, router); err == nil {
			t.Fatalf("expected error for nil reader")
		}
		if err := ServeStdio(strings.NewReader(""), nil, router); err == nil {
			t.Fatalf("expected error for nil writer")
		}
		if err := ServeStdio(strings.NewReader(""), &bytes.Buffer{}, nil); err == nil {
			t.Fatalf("expected error for nil handler")
		}
		if err := (StdioOptions{MaxMessageBytes: MaxMCPMessageBytes + 1}).Validate(); err == nil {
			t.Fatalf("expected error for MaxMessageBytes > MaxMCPMessageBytes")
		}
		if (StdioOptions{}).EffectiveMaxBytes() != MaxMCPMessageBytes {
			t.Fatalf("expected default MaxMCPMessageBytes")
		}
	})
}
