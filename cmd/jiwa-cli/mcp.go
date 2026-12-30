package main

import (
	"fmt"
	"io"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/mcp"
)

// MCPCLIOptions captures validated configuration for `jiwa-cli mcp`.
type MCPCLIOptions struct {
	extraArgs       []string
	maxMessageBytes int
}

// Validate enforces the zero-argument fail-closed contract and positive frame limit.
func (o MCPCLIOptions) Validate() error {
	if len(o.extraArgs) > 0 {
		return score.NewDomainError(
			score.ErrInvalidTarget,
			fmt.Sprintf("mcp accepts no arguments, got %q", o.extraArgs[0]),
		)
	}
	if o.maxMessageBytes <= 0 {
		return score.NewDomainError(
			score.ErrInvalidTarget,
			"mcp max message bytes must be positive",
		)
	}
	return nil
}

// StdioOptions projects validated limits into pkg/mcp stdio framing options.
func (o MCPCLIOptions) StdioOptions() mcp.StdioOptions {
	return mcp.StdioOptions{MaxMessageBytes: o.maxMessageBytes}
}

func parseMCPArgs(args []string) (MCPCLIOptions, error) {
	copied := make([]string, len(args))
	copy(copied, args)
	opts := MCPCLIOptions{
		extraArgs:       copied,
		maxMessageBytes: mcp.MaxMCPMessageBytes,
	}
	if err := opts.Validate(); err != nil {
		return MCPCLIOptions{}, err
	}
	return opts, nil
}

// MCPStdioServer is the 1-method consumer-owned port for newline-delimited MCP stdio serving.
type MCPStdioServer interface {
	Serve(in io.Reader, out io.Writer, opts mcp.StdioOptions) error
}

type stdioMCPServer struct {
	handler mcp.RequestHandler
}

func (s stdioMCPServer) Serve(in io.Reader, out io.Writer, opts mcp.StdioOptions) error {
	return mcp.ServeStdioWithOptions(in, out, s.handler, opts)
}

// MCPCommandRunner validates MCP CLI args, guards streams, and delegates serving to MCPStdioServer.
type MCPCommandRunner struct {
	server MCPStdioServer
}

// NewMCPCommandRunner constructs an MCPCommandRunner backed by server.
func NewMCPCommandRunner(server MCPStdioServer) MCPCommandRunner {
	return MCPCommandRunner{server: server}
}

// Run executes `jiwa-cli mcp` with strict stdout/stderr separation and fail-closed exit codes.
func (r MCPCommandRunner) Run(args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	if stdin == nil {
		stdin = strings.NewReader("")
	}
	if stdout == nil {
		stdout = io.Discard
	}
	if stderr == nil {
		stderr = io.Discard
	}
	opts, err := parseMCPArgs(args)
	if err != nil {
		writeErr(stderr, err)
		return 1
	}
	if r.server == nil {
		writeErr(stderr, score.NewDomainError(score.ErrInvalidTarget, "mcp server is not configured"))
		return 1
	}
	if err := r.server.Serve(stdin, stdout, opts.StdioOptions()); err != nil {
		writeErr(stderr, err)
		return 1
	}
	return 0
}

func runMCP(args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	return NewMCPCommandRunner(stdioMCPServer{handler: mcp.NewRouter()}).Run(args, stdin, stdout, stderr)
}
