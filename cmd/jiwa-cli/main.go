package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"

	"github.com/jiwa/jiwa/pkg/core/dsl"
	"github.com/jiwa/jiwa/pkg/core/lint"
	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
	"github.com/jiwa/jiwa/pkg/core/session"
)

// RulePackCatalog is the 1-method consumer-owned port for resolving built-in rule packs.
type RulePackCatalog interface {
	Get(id string) (lint.RulePack, bool)
}

// LintCLIOptions captures parsed, validated flags for `jiwa-cli lint`.
type LintCLIOptions struct {
	PackID      string
	RulesPath   string
	ScoreTarget string
	hasPack     bool
	hasRules    bool
}

// Validate enforces mutual exclusion, required positional target, and double-stdin guards.
func (o LintCLIOptions) Validate() error {
	if o.hasPack && o.hasRules {
		return score.NewDomainError(score.ErrInvalidTarget, "--pack and --rules are mutually exclusive")
	}
	if o.ScoreTarget == "" {
		return score.NewDomainError(score.ErrInvalidTarget, "missing score path or -")
	}
	if o.hasRules && o.RulesPath == "-" && o.ScoreTarget == "-" {
		return score.NewDomainError(score.ErrInvalidTarget, "cannot read both --rules and score from stdin (-)")
	}
	return nil
}

// ResolvePack resolves the effective rule pack from --pack, --rules, or the default choral pack.
func (o LintCLIOptions) ResolvePack(catalog RulePackCatalog, readRules func(string) ([]byte, error)) (lint.RulePack, error) {
	if o.hasRules {
		raw, err := readRules(o.RulesPath)
		if err != nil {
			return lint.RulePack{}, score.NewDomainError(score.ErrInvalidScore, err.Error())
		}
		return lint.ParseRulePackJSON(raw)
	}
	id := lint.PackIDChoral
	if o.hasPack {
		id = o.PackID
	}
	pack, ok := catalog.Get(id)
	if !ok {
		return lint.RulePack{}, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("unknown rule pack %q", id))
	}
	return pack, nil
}

type replayScript struct {
	InitialScore json.RawMessage      `json:"initialScore"`
	Preset       score.EnsemblePreset `json:"preset,omitempty"`
	Ops          []replayOp           `json:"ops"`
}

type replayOp struct {
	Op      string               `json:"op"`
	Command json.RawMessage      `json:"command,omitempty"`
	Dsl     *dsl.ParseRequest    `json:"dsl,omitempty"`
	Preset  score.EnsemblePreset `json:"preset,omitempty"`
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdin, os.Stdout, os.Stderr))
}

func cliUsageErr() error {
	return score.NewDomainError(score.ErrInvalidTarget, "usage: jiwa-cli <validate|replay|compile-playback|lint|import-xml|export-xml|encode-link|decode-link|mcp> [flags] [path|-]")
}

func run(args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	if len(args) < 1 {
		writeErr(stderr, cliUsageErr())
		return 1
	}
	if args[0] == "mcp" {
		return runMCP(args[1:], stdin, stdout, stderr)
	}
	if len(args) < 2 {
		writeErr(stderr, cliUsageErr())
		return 1
	}

	subcmd := args[0]
	switch subcmd {
	case "validate":
		raw, err := readInput(args[1], stdin)
		if err != nil {
			writeErr(stderr, score.NewDomainError(score.ErrInvalidScore, err.Error()))
			return 1
		}
		if _, err := score.DecodeJSON(raw); err != nil {
			writeErr(stderr, err)
			return 1
		}
		_, _ = fmt.Fprintln(stdout, `{"ok":true}`)
		return 0

	case "replay":
		raw, err := readInput(args[1], stdin)
		if err != nil {
			writeErr(stderr, score.NewDomainError(score.ErrInvalidScore, err.Error()))
			return 1
		}
		out, err := executeReplay(raw)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		_, _ = stdout.Write(out)
		return 0

	case "compile-playback":
		humanize := true
		target := ""
		for _, a := range args[1:] {
			if a == "--no-humanize" {
				humanize = false
			} else {
				target = a
			}
		}
		if target == "" {
			writeErr(stderr, score.NewDomainError(score.ErrInvalidTarget, "missing score path"))
			return 1
		}
		raw, err := readInput(target, stdin)
		if err != nil {
			writeErr(stderr, score.NewDomainError(score.ErrInvalidScore, err.Error()))
			return 1
		}
		s, err := score.DecodeJSON(raw)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		plan, err := (playback.DefaultPlaybackCompiler{}).Compile(s, 0, playback.CompileOptions{Humanize: humanize})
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

	case "lint":
		return runLint(args[1:], stdin, stdout, stderr)

	case "import-xml":
		raw, err := readInput(args[1], stdin)
		if err != nil {
			writeErr(stderr, score.NewDomainError(score.ErrUnsupportedMusicXML, err.Error()))
			return 1
		}
		res, err := (musicxml.MusicXMLCodec{}).Import(raw)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		b, _ := json.Marshal(res)
		_, _ = fmt.Fprintln(stdout, string(b))
		return 0

	case "export-xml":
		raw, err := readInput(args[1], stdin)
		if err != nil {
			writeErr(stderr, score.NewDomainError(score.ErrInvalidScore, err.Error()))
			return 1
		}
		s, err := score.DecodeJSON(raw)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		xmlBytes, err := (musicxml.MusicXMLCodec{}).Export(s)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		_, _ = stdout.Write(xmlBytes)
		return 0

	case "encode-link":
		params := score.RehearsalLinkParams{Mode: "rehearse", Focus: "all"}
		target := ""
		for _, a := range args[1:] {
			switch {
			case strings.HasPrefix(a, "--focus="):
				params.Focus = strings.TrimPrefix(a, "--focus=")
			case strings.HasPrefix(a, "--loop="):
				lp := strings.TrimPrefix(a, "--loop=")
				parts := strings.Split(lp, "-")
				if len(parts) != 2 {
					writeErr(stderr, score.NewDomainError(score.ErrInvalidTarget, "invalid --loop format"))
					return 1
				}
				sb, e1 := strconv.Atoi(parts[0])
				eb, e2 := strconv.Atoi(parts[1])
				if e1 != nil || e2 != nil {
					writeErr(stderr, score.NewDomainError(score.ErrInvalidTarget, "invalid --loop bounds"))
					return 1
				}
				params.Loop = &score.RehearsalLoop{StartBar: sb, EndBar: eb}
			case strings.HasPrefix(a, "--rate="):
				var tmp score.RehearsalLinkParams
				if err := json.Unmarshal([]byte(`{"rate":`+strings.TrimPrefix(a, "--rate=")+`}`), &tmp); err != nil {
					writeErr(stderr, score.NewDomainError(score.ErrInvalidTempo, err.Error()))
					return 1
				}
				params.RateBps = tmp.RateBps
			default:
				target = a
			}
		}
		if target == "" {
			writeErr(stderr, score.NewDomainError(score.ErrInvalidTarget, "missing score path"))
			return 1
		}
		raw, err := readInput(target, stdin)
		if err != nil {
			writeErr(stderr, score.NewDomainError(score.ErrInvalidScore, err.Error()))
			return 1
		}
		s, err := score.DecodeJSON(raw)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		res, err := (score.RehearsalLinkCodec{}).Encode(s, params)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		b, _ := json.Marshal(res)
		_, _ = fmt.Fprintln(stdout, string(b))
		return 0

	case "decode-link":
		arg := args[1]
		var hashStr string
		if strings.HasPrefix(arg, "#") || strings.HasPrefix(arg, "s=") {
			hashStr = arg
		} else {
			raw, err := readInput(arg, stdin)
			if err != nil {
				writeErr(stderr, score.NewDomainError(score.ErrInvalidScore, err.Error()))
				return 1
			}
			hashStr = string(raw)
		}
		res, err := (score.RehearsalLinkCodec{}).Decode(hashStr)
		if err != nil {
			writeErr(stderr, err)
			return 1
		}
		b, _ := json.Marshal(res)
		_, _ = fmt.Fprintln(stdout, string(b))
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
	if script.Preset != "" {
		var err error
		sess, err = session.NewPreset(script.Preset)
		if err != nil {
			return nil, err
		}
	}
	trimmedInit := string(script.InitialScore)
	if len(trimmedInit) > 0 && trimmedInit != "null" {
		if _, err := sess.LoadJSON(script.InitialScore); err != nil {
			return nil, err
		}
	}

	parser := dsl.DslParser{}
	for _, op := range script.Ops {
		switch op.Op {
		case "preset":
			if _, err := sess.ResetPreset(op.Preset); err != nil {
				return nil, err
			}
		case "dispatch":
			cmd, err := score.UnmarshalCommand(op.Command)
			if err != nil {
				return nil, err
			}
			if _, err := sess.Dispatch(cmd); err != nil {
				return nil, err
			}
		case "dsl":
			if op.Dsl == nil {
				return nil, score.NewDomainError(score.ErrDslSyntax, "missing dsl payload")
			}
			batch, err := parser.Parse(sess.Snapshot(), *op.Dsl)
			if err != nil {
				return nil, score.NewDomainError(score.ErrDslSyntax, err.Error())
			}
			if _, err := sess.Dispatch(batch); err != nil {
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

func parseLintArgs(args []string) (LintCLIOptions, error) {
	var opts LintCLIOptions
	optsEnded := false
	for i := 0; i < len(args); i++ {
		a := args[i]
		if !optsEnded {
			consumed, nextIdx, err := consumeLintFlag(args, i, &opts, &optsEnded)
			if err != nil {
				return LintCLIOptions{}, err
			}
			if consumed {
				i = nextIdx
				continue
			}
		}
		if opts.ScoreTarget != "" {
			return LintCLIOptions{}, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("unexpected extra argument %q", a))
		}
		opts.ScoreTarget = a
	}
	if err := opts.Validate(); err != nil {
		return LintCLIOptions{}, err
	}
	return opts, nil
}

func consumeLintFlag(args []string, i int, opts *LintCLIOptions, optsEnded *bool) (bool, int, error) {
	a := args[i]
	if a == "--" {
		*optsEnded = true
		return true, i, nil
	}
	if a == "--pack" || strings.HasPrefix(a, "--pack=") {
		val, nextIdx, err := readFlagValue(args, i, "--pack", opts.hasPack)
		if err != nil {
			return false, i, err
		}
		opts.PackID = val
		opts.hasPack = true
		return true, nextIdx, nil
	}
	if a == "--rules" || strings.HasPrefix(a, "--rules=") {
		val, nextIdx, err := readFlagValue(args, i, "--rules", opts.hasRules)
		if err != nil {
			return false, i, err
		}
		opts.RulesPath = val
		opts.hasRules = true
		return true, nextIdx, nil
	}
	if a != "-" && strings.HasPrefix(a, "-") {
		return false, i, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("unknown flag %q", a))
	}
	return false, i, nil
}

func readFlagValue(args []string, i int, name string, alreadySet bool) (string, int, error) {
	if alreadySet {
		return "", i, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("duplicate %s flag", name))
	}
	a := args[i]
	prefix := name + "="
	if strings.HasPrefix(a, prefix) {
		val := strings.TrimPrefix(a, prefix)
		if val == "" {
			return "", i, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("empty value for %s", name))
		}
		return val, i, nil
	}
	if i+1 >= len(args) || args[i+1] == "" {
		return "", i, score.NewDomainError(score.ErrInvalidTarget, fmt.Sprintf("missing value for %s", name))
	}
	return args[i+1], i + 1, nil
}

func runLint(args []string, stdin io.Reader, stdout, stderr io.Writer) int {
	opts, err := parseLintArgs(args)
	if err != nil {
		writeErr(stderr, err)
		return 1
	}
	readRules := func(path string) ([]byte, error) {
		if path == "-" {
			return io.ReadAll(io.LimitReader(stdin, lint.MaxRulePackJSONBytes+1))
		}
		return os.ReadFile(path)
	}
	pack, err := opts.ResolvePack(lint.DefaultRulePackRegistry(), readRules)
	if err != nil {
		writeErr(stderr, err)
		return 1
	}
	raw, err := readInput(opts.ScoreTarget, stdin)
	if err != nil {
		writeErr(stderr, score.NewDomainError(score.ErrInvalidScore, err.Error()))
		return 1
	}
	s, err := score.DecodeJSON(raw)
	if err != nil {
		writeErr(stderr, err)
		return 1
	}
	diags := lint.AnalyzeWithPack(s, pack)
	if diags == nil {
		diags = []lint.Diagnostic{}
	}
	writeCompactJSON(stdout, diags)
	return 0
}

func readInput(target string, stdin io.Reader) ([]byte, error) {
	if target == "-" {
		return io.ReadAll(stdin)
	}
	return os.ReadFile(target)
}

func writeCompactJSON(w io.Writer, v any) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	_ = enc.Encode(v)
	_, _ = w.Write(buf.Bytes())
}

func writeErr(stderr io.Writer, err error) {
	writeCompactJSON(stderr, score.ToDomainError(err))
}
