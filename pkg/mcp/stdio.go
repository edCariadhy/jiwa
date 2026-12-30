package mcp

import (
	"bufio"
	"bytes"
	"errors"
	"fmt"
	"io"
)

const stdioBufferSize = 64 * 1024

// StdioOptions configures bounded newline-delimited JSON-RPC stdio framing.
type StdioOptions struct {
	MaxMessageBytes int
}

// EffectiveMaxBytes returns MaxMessageBytes when positive, else MaxMCPMessageBytes.
func (o StdioOptions) EffectiveMaxBytes() int {
	if o.MaxMessageBytes <= 0 {
		return MaxMCPMessageBytes
	}
	return o.MaxMessageBytes
}

// Validate checks that the effective stdio message ceiling lies in [1..MaxMCPMessageBytes].
func (o StdioOptions) Validate() error {
	maxBytes := o.EffectiveMaxBytes()
	if maxBytes > MaxMCPMessageBytes {
		return fmt.Errorf("stdio max message bytes %d exceeds limit %d", maxBytes, MaxMCPMessageBytes)
	}
	return nil
}

// ServeStdio serves newline-delimited JSON-RPC 2.0 frames using default 32 MiB bounds.
func ServeStdio(in io.Reader, out io.Writer, handler RequestHandler) error {
	return ServeStdioWithOptions(in, out, handler, StdioOptions{})
}

// ServeStdioWithOptions serves newline-delimited JSON-RPC 2.0 frames with O(1) oversized drain.
func ServeStdioWithOptions(in io.Reader, out io.Writer, handler RequestHandler, opts StdioOptions) error {
	if in == nil || out == nil || handler == nil {
		return errors.New("stdio reader, writer, and handler must be non-nil")
	}
	if err := opts.Validate(); err != nil {
		return err
	}
	maxBytes := opts.EffectiveMaxBytes()
	br := bufio.NewReaderSize(in, stdioBufferSize)
	bw := bufio.NewWriterSize(out, stdioBufferSize)

	for {
		line, oversized, eof, err := readBoundedLine(br, maxBytes)
		if err != nil {
			return err
		}
		if err := handleStdioFrame(bw, handler, line, oversized); err != nil {
			return err
		}
		if eof {
			return nil
		}
	}
}

func handleStdioFrame(bw *bufio.Writer, handler RequestHandler, line []byte, oversized bool) error {
	if oversized {
		errFrame := MarshalErrorResponse(nil, CodeInvalidRequest, "JSON-RPC frame exceeds maximum message size")
		return writeAndFlushLine(bw, errFrame)
	}
	if len(bytes.TrimSpace(line)) == 0 {
		return nil
	}
	resp, emit := handler.HandleRequest(line)
	if !emit || len(resp) == 0 {
		return nil
	}
	return writeAndFlushLine(bw, resp)
}

func writeAndFlushLine(bw *bufio.Writer, frame []byte) error {
	if _, err := bw.Write(frame); err != nil {
		return err
	}
	if err := bw.WriteByte('\n'); err != nil {
		return err
	}
	return bw.Flush()
}

func readBoundedLine(br *bufio.Reader, maxBytes int) ([]byte, bool, bool, error) {
	rawLimit := maxBytes + 2
	var buf []byte

	for {
		chunk, err := br.ReadSlice('\n')
		if err == bufio.ErrBufferFull {
			if len(buf)+len(chunk) > rawLimit {
				buf = nil
				eof, drainErr := drainToNewline(br)
				return nil, true, eof, drainErr
			}
			buf = append(buf, chunk...)
			continue
		}
		if err != nil && err != io.EOF {
			return nil, false, false, err
		}
		eof := err == io.EOF
		if len(buf) == 0 && len(chunk) == 0 && eof {
			return nil, false, true, nil
		}
		if len(buf)+len(chunk) > rawLimit {
			return nil, true, eof, nil
		}
		line := chunk
		if len(buf) > 0 {
			line = append(buf, chunk...)
		}
		line = trimLineEnding(line)
		if len(line) > maxBytes {
			return nil, true, eof, nil
		}
		return line, false, eof, nil
	}
}

func drainToNewline(br *bufio.Reader) (bool, error) {
	for {
		_, err := br.ReadSlice('\n')
		if err == bufio.ErrBufferFull {
			continue
		}
		if err == io.EOF {
			return true, nil
		}
		if err != nil {
			return false, err
		}
		return false, nil
	}
}

func trimLineEnding(line []byte) []byte {
	if len(line) > 0 && line[len(line)-1] == '\n' {
		line = line[:len(line)-1]
	}
	if len(line) > 0 && line[len(line)-1] == '\r' {
		line = line[:len(line)-1]
	}
	return line
}
