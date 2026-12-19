package main

import (
	"encoding/json"
	"fmt"
	"io"
	"os"

	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

type replayScript struct {
	InitialScore json.RawMessage `json:"initialScore"`
	Ops          []replayOp      `json:"ops"`
}

type replayOp struct {
	Op      string          `json:"op"`
	Command json.RawMessage `json:"command,omitempty"`
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdin, os.Stdout, os.Stderr))
}

func run(args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	if len(args) < 2 {
		writeErr(stderr, score.NewDomainError(score.ErrInvalidTarget, "usage: jiwa-cli <validate|replay|compile-playback> <path|->"))
		return 1
	}

	subcmd := args[0]
	target := args[1]
	raw, err := readInput(target, stdin)
	if err != nil {
		writeErr(stderr, score.NewDomainError(score.ErrInvalidScore, err.Error()))
		return 1
	}

	switch subcmd {
	case "validate":
		if _, err := score.DecodeJSON(raw); err != nil {
			writeErr(stderr, err)
			return 1
		}
		_, _ = fmt.Fprintln(stdout, `{"ok":true}`)
		return 0

	case "replay":
		out, err := executeReplay(raw)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		_, _ = stdout.Write(out)
		return 0

	case "compile-playback":
		s, err := score.DecodeJSON(raw)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		plan, err := playback.Compile(s, 0)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		encoded, err := playback.MarshalPlan(plan)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		_, _ = fmt.Fprintln(stdout, string(encoded))
		return 0

	default:
		writeErr(stderr, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("unknown subcommand %q", subcmd)))
		return 1
	}
}

func executeReplay(raw []byte) ([]byte, error) {
	var script replayScript
	if err := json.Unmarshal(raw, &script); err != nil {
		return nil, score.NewDomainError(score.ErrInvalidScore, fmt.Sprintf("invalid replay script JSON: %v", err))
	}

	sess := session.New()
	trimmedInit := string(script.InitialScore)
	if len(trimmedInit) > 0 && trimmedInit != "null" {
		if _, err := sess.LoadJSON(script.InitialScore); err != nil {
			return nil, err
		}
	}

	for _, op := range script.Ops {
		switch op.Op {
		case "dispatch":
			cmd, err := score.UnmarshalCommand(op.Command)
			if err != nil {
				return nil, err
			}
			if _, err := sess.Dispatch(cmd); err != nil {
				return nil, err
			}
		case "undo":
			if _, err := sess.Undo(); err != nil {
				return nil, err
			}
		case "redo":
			if _, err := sess.Redo(); err != nil {
				return nil, err
			}
		default:
			return nil, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("unknown replay op %q", op.Op))
		}
	}
	return score.EncodeJSON(sess.Snapshot())
}

func readInput(target string, stdin io.Reader) ([]byte, error) {
	if target == "-" {
		return io.ReadAll(stdin)
	}
	return os.ReadFile(target)
}

func writeErr(stderr io.Writer, err error) {
	domErr := score.ToDomainError(err)
	b, _ := json.Marshal(domErr)
	_, _ = fmt.Fprintln(stderr, string(b))
}
