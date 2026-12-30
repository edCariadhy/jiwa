package mcp

import (
	"archive/zip"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"

	"github.com/jiwa/jiwa/pkg/core/musicxml"
	"github.com/jiwa/jiwa/pkg/core/playback"
	"github.com/jiwa/jiwa/pkg/core/score"
)

func loadDemoScoreRaw(t *testing.T) []byte {
	t.Helper()
	raw, err := os.ReadFile("../../web/src/editor/adapters/demoAbideWithMe.json")
	if err != nil {
		t.Fatalf("failed to load demoAbideWithMe.json: %v", err)
	}
	return bytes.TrimSpace(raw)
}

func decodeToolResult(t *testing.T, raw json.RawMessage) ToolCallResult {
	t.Helper()
	if !strings.Contains(string(raw), `"isError":`) {
		t.Fatalf("tools/call result must explicitly serialize isError: %s", string(raw))
	}
	var res ToolCallResult
	if err := json.Unmarshal(raw, &res); err != nil {
		t.Fatalf("failed to decode ToolCallResult %q: %v", string(raw), err)
	}
	return res
}

func callTool(t *testing.T, r *Router, name string, argsJSON string) ([]byte, ToolCallResult) {
	t.Helper()
	req := fmt.Sprintf(`{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":%q,"arguments":%s}}`, name, argsJSON)
	resp, emit := r.HandleRequest([]byte(req))
	if !emit {
		t.Fatalf("expected emitted response for tool %s", name)
	}
	assertNoHTMLEscaping(t, resp)
	env := decodeEnvelope(t, resp)
	if env.Error != nil {
		t.Fatalf("tool %s returned protocol error: %+v", name, env.Error)
	}
	return resp, decodeToolResult(t, env.Result)
}

func makeV1ScoreRaw(t *testing.T) []byte {
	t.Helper()
	s := score.NewDefault()
	raw, err := score.EncodeJSON(s)
	if err != nil {
		t.Fatalf("encode default score: %v", err)
	}
	var m map[string]any
	if err := json.Unmarshal(raw, &m); err != nil {
		t.Fatalf("unmarshal default score: %v", err)
	}
	m["schemaVersion"] = "1.0"
	delete(m, "spans")
	out, err := json.Marshal(m)
	if err != nil {
		t.Fatalf("marshal v1.0 score: %v", err)
	}
	return out
}

func makeMXLBase64(t *testing.T, xmlContent []byte) string {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	container := `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0">
  <rootfiles>
    <rootfile full-path="score.musicxml" media-type="application/vnd.recordare.musicxml+xml"/>
  </rootfiles>
</container>`
	w1, err := zw.Create("META-INF/container.xml")
	if err != nil {
		t.Fatalf("create container.xml: %v", err)
	}
	if _, err := w1.Write([]byte(container)); err != nil {
		t.Fatalf("write container.xml: %v", err)
	}
	w2, err := zw.Create("score.musicxml")
	if err != nil {
		t.Fatalf("create score.musicxml: %v", err)
	}
	if _, err := w2.Write(xmlContent); err != nil {
		t.Fatalf("write score.musicxml: %v", err)
	}
	if err := zw.Close(); err != nil {
		t.Fatalf("close zip: %v", err)
	}
	return base64.StdEncoding.EncodeToString(buf.Bytes())
}

func TestToolsGoldenParity(t *testing.T) {
	r := NewRouter()
	demoRaw := loadDemoScoreRaw(t)
	demoScore, err := score.DecodeJSON(demoRaw)
	if err != nil {
		t.Fatalf("decode demo score: %v", err)
	}

	t.Run("validate_score_demo_and_v1_upgrade", func(t *testing.T) {
		_, res := callTool(t, r, "validate_score", fmt.Sprintf(`{"score":%s}`, string(demoRaw)))
		if res.IsError {
			t.Fatalf("unexpected error: %s", res.Content[0].Text)
		}
		var out validateScoreOutput
		if err := json.Unmarshal([]byte(res.Content[0].Text), &out); err != nil {
			t.Fatalf("decode validate output: %v", err)
		}
		if !out.Valid || out.SchemaVersion != "2.0" || out.PartCount != len(demoScore.Parts) || out.MeasureCount != len(demoScore.MeasureMap) {
			t.Fatalf("unexpected validate output: %+v", out)
		}
		if out.Title != demoScore.Metadata.Title || out.TempoBPM != demoScore.ActiveTempo(0).BPM {
			t.Fatalf("metadata mismatch: %+v", out)
		}

		v1Raw := makeV1ScoreRaw(t)
		_, v1Res := callTool(t, r, "validate_score", fmt.Sprintf(`{"score":%s}`, string(v1Raw)))
		if v1Res.IsError {
			t.Fatalf("v1.0 upgrade failed: %s", v1Res.Content[0].Text)
		}
		var v1Out validateScoreOutput
		if err := json.Unmarshal([]byte(v1Res.Content[0].Text), &v1Out); err != nil {
			t.Fatalf("decode v1 validate output: %v", err)
		}
		if v1Out.SchemaVersion != "2.0" {
			t.Fatalf("expected upgraded schemaVersion=2.0, got %q", v1Out.SchemaVersion)
		}
	})

	t.Run("lint_score_default_choral", func(t *testing.T) {
		_, res := callTool(t, r, "lint_score", fmt.Sprintf(`{"score":%s}`, string(demoRaw)))
		if res.IsError {
			t.Fatalf("unexpected error: %s", res.Content[0].Text)
		}
		if !strings.Contains(res.Content[0].Text, `"diagnostics":[]`) {
			t.Fatalf("expected non-nil empty diagnostics array, got %s", res.Content[0].Text)
		}
		var out lintScoreOutput
		if err := json.Unmarshal([]byte(res.Content[0].Text), &out); err != nil {
			t.Fatalf("decode lint output: %v", err)
		}
		if out.PackID != "choral" || !out.BuiltIn || out.DiagnosticCount != 0 {
			t.Fatalf("unexpected lint output: %+v", out)
		}
	})

	t.Run("dispatch_commands_demo", func(t *testing.T) {
		args := fmt.Sprintf(`{"score":%s,"commands":[{"type":"SetTempo","bpm":108}]}`, string(demoRaw))
		_, res := callTool(t, r, "dispatch_commands", args)
		if res.IsError {
			t.Fatalf("unexpected error: %s", res.Content[0].Text)
		}
		var out dispatchCommandsOutput
		if err := json.Unmarshal([]byte(res.Content[0].Text), &out); err != nil {
			t.Fatalf("decode dispatch output: %v", err)
		}
		if !out.Changed || out.AppliedCount != 1 || out.Score == nil || out.Score.ActiveTempo(0).BPM != 108 {
			t.Fatalf("unexpected dispatch output: changed=%v applied=%d", out.Changed, out.AppliedCount)
		}
		if out.AffectedMeasureIDs == nil || out.CreatedEventIDs == nil || out.Diagnostics == nil {
			t.Fatalf("dispatch arrays must be non-nil JSON arrays")
		}
	})

	t.Run("compile_playback_byte_identical", func(t *testing.T) {
		plan, err := (playback.DefaultPlaybackCompiler{}).Compile(demoScore, 3, playback.CompileOptions{Humanize: true})
		if err != nil {
			t.Fatalf("compile plan: %v", err)
		}
		want, err := playback.MarshalPlan(plan)
		if err != nil {
			t.Fatalf("marshal plan: %v", err)
		}
		_, res := callTool(t, r, "compile_playback", fmt.Sprintf(`{"score":%s,"revision":3}`, string(demoRaw)))
		if res.IsError {
			t.Fatalf("unexpected error: %s", res.Content[0].Text)
		}
		if res.Content[0].Text != string(want) {
			t.Fatalf("compile_playback output differs from playback.MarshalPlan")
		}
	})

	t.Run("encode_rehearsal_link_no_html_escape", func(t *testing.T) {
		wire, res := callTool(t, r, "encode_rehearsal_link", fmt.Sprintf(`{"score":%s}`, string(demoRaw)))
		if res.IsError {
			t.Fatalf("unexpected error: %s", res.Content[0].Text)
		}
		var out score.RehearsalLinkEncodeResult
		if err := json.Unmarshal([]byte(res.Content[0].Text), &out); err != nil {
			t.Fatalf("decode rehearsal output: %v", err)
		}
		if !out.Ok || out.CharLength != len(out.Hash) || !strings.Contains(out.Hash, "&mode=rehearse&focus=all") {
			t.Fatalf("unexpected rehearsal output: %+v", out)
		}
		if !strings.Contains(string(wire), "&mode=rehearse&focus=all") {
			t.Fatalf("raw wire response must contain literal &: %s", string(wire))
		}
	})

	t.Run("export_and_import_musicxml_and_mxl", func(t *testing.T) {
		wire, expRes := callTool(t, r, "export_musicxml", fmt.Sprintf(`{"score":%s}`, string(demoRaw)))
		if expRes.IsError {
			t.Fatalf("export error: %s", expRes.Content[0].Text)
		}
		if !strings.Contains(string(wire), "<score-partwise") {
			t.Fatalf("raw wire response must contain literal <score-partwise: %s", string(wire))
		}
		var expOut exportMusicXMLOutput
		if err := json.Unmarshal([]byte(expRes.Content[0].Text), &expOut); err != nil {
			t.Fatalf("decode export output: %v", err)
		}
		if expOut.ByteLength != len(expOut.XML) || !strings.Contains(expOut.XML, "<score-partwise") {
			t.Fatalf("unexpected export output length=%d", expOut.ByteLength)
		}

		xmlJSON, _ := json.Marshal(expOut.XML)
		_, impXMLRes := callTool(t, r, "import_musicxml", fmt.Sprintf(`{"xml":%s}`, string(xmlJSON)))
		if impXMLRes.IsError {
			t.Fatalf("import xml error: %s", impXMLRes.Content[0].Text)
		}
		var impXMLOut musicxml.ImportResult
		if err := json.Unmarshal([]byte(impXMLRes.Content[0].Text), &impXMLOut); err != nil {
			t.Fatalf("decode import xml: %v", err)
		}
		if !impXMLOut.Ok || impXMLOut.Score == nil || impXMLOut.Warnings == nil {
			t.Fatalf("unexpected import xml output: %+v", impXMLOut)
		}

		mxlB64 := makeMXLBase64(t, []byte(expOut.XML))
		_, impMXLRes := callTool(t, r, "import_musicxml", fmt.Sprintf(`{"mxlBase64":%q}`, mxlB64))
		if impMXLRes.IsError {
			t.Fatalf("import mxl error: %s", impMXLRes.Content[0].Text)
		}
		var impMXLOut musicxml.ImportResult
		if err := json.Unmarshal([]byte(impMXLRes.Content[0].Text), &impMXLOut); err != nil {
			t.Fatalf("decode import mxl: %v", err)
		}
		if !impMXLOut.Ok || impMXLOut.Score == nil || impMXLOut.Warnings == nil {
			t.Fatalf("unexpected import mxl output: %+v", impMXLOut)
		}
	})
}

func TestToolInvariants(t *testing.T) {
	r := NewRouter()
	demoRaw := loadDemoScoreRaw(t)

	t.Run("AC5-01_compile_playback_humanize_default_true", func(t *testing.T) {
		_, omitted := callTool(t, r, "compile_playback", fmt.Sprintf(`{"score":%s}`, string(demoRaw)))
		_, explicitNull := callTool(t, r, "compile_playback", fmt.Sprintf(`{"score":%s,"humanize":null}`, string(demoRaw)))
		_, explicitTrue := callTool(t, r, "compile_playback", fmt.Sprintf(`{"score":%s,"humanize":true}`, string(demoRaw)))
		_, explicitFalse := callTool(t, r, "compile_playback", fmt.Sprintf(`{"score":%s,"humanize":false}`, string(demoRaw)))

		if omitted.Content[0].Text != explicitNull.Content[0].Text || omitted.Content[0].Text != explicitTrue.Content[0].Text {
			t.Fatalf("humanize omitted, null, and true must produce identical plans")
		}
		if omitted.Content[0].Text == explicitFalse.Content[0].Text {
			t.Fatalf("humanize=true must differ from humanize=false on Abide With Me")
		}
	})

	t.Run("AC5-02_03_04_rehearsal_rate_bounds", func(t *testing.T) {
		for _, bad := range []string{"0", "0.00001"} {
			_, res := callTool(t, r, "encode_rehearsal_link", fmt.Sprintf(`{"score":%s,"rate":%s}`, string(demoRaw), bad))
			if !res.IsError {
				t.Fatalf("expected isError:true for rate=%s, got %s", bad, res.Content[0].Text)
			}
			var dom score.DomainError
			if err := json.Unmarshal([]byte(res.Content[0].Text), &dom); err != nil {
				t.Fatalf("decode DomainError: %v", err)
			}
			if dom.Code != score.ErrInvalidTempo {
				t.Fatalf("rate=%s code=%q, want %q", bad, dom.Code, score.ErrInvalidTempo)
			}
		}
		for _, good := range []string{"0.5", "1.25"} {
			_, res := callTool(t, r, "encode_rehearsal_link", fmt.Sprintf(`{"score":%s,"rate":%s}`, string(demoRaw), good))
			if res.IsError {
				t.Fatalf("expected rate=%s to succeed, got %s", good, res.Content[0].Text)
			}
		}
	})

	t.Run("AC5-05_atomic_rollback_and_command_prefix", func(t *testing.T) {
		origCopy := append([]byte(nil), demoRaw...)
		overflowCmd := `{"type":"PutEvent","measureId":"m_1","voiceId":"v_11","offset":{"num":3,"den":4},"kind":"note","duration":{"num":1,"den":2},"pitch":{"step":"C","alter":0,"octave":5}}`
		args := fmt.Sprintf(`{"score":%s,"commands":[{"type":"SetTempo","bpm":108},%s]}`, string(demoRaw), overflowCmd)
		_, res := callTool(t, r, "dispatch_commands", args)
		if !res.IsError {
			t.Fatalf("expected isError:true on overflowing command, got %s", res.Content[0].Text)
		}
		var dom score.DomainError
		if err := json.Unmarshal([]byte(res.Content[0].Text), &dom); err != nil {
			t.Fatalf("decode DomainError: %v", err)
		}
		if dom.Code != score.ErrBarOverflow {
			t.Fatalf("code=%q, want %q", dom.Code, score.ErrBarOverflow)
		}
		if !strings.HasPrefix(dom.Message, "command[1]: ") {
			t.Fatalf("message=%q must start with 'command[1]: '", dom.Message)
		}
		if dom.Overflow == nil || dom.Overflow.MeasureID != "m_1" {
			t.Fatalf("expected overflow details preserved, got %+v", dom.Overflow)
		}
		if !bytes.Equal(demoRaw, origCopy) {
			t.Fatalf("caller score bytes mutated")
		}
	})

	t.Run("AC5-06_nested_batch_command", func(t *testing.T) {
		args := fmt.Sprintf(`{"score":%s,"commands":[{"type":"BatchCommand","commands":[{"type":"SetTempo","bpm":100}]}]}`, string(demoRaw))
		_, res := callTool(t, r, "dispatch_commands", args)
		if res.IsError {
			t.Fatalf("nested BatchCommand failed: %s", res.Content[0].Text)
		}
	})

	t.Run("AC5-07_08_09_import_musicxml_guards", func(t *testing.T) {
		// AC5-07: mxlBase64 exceeding 16 MiB decoded limit rejected before decode
		oversizedLen := base64.StdEncoding.EncodedLen(MaxMXLDecodedBytes) + 4
		var b strings.Builder
		b.Grow(oversizedLen + 16)
		b.WriteString(`{"mxlBase64":"`)
		b.WriteString(strings.Repeat("A", oversizedLen))
		b.WriteString(`"}`)
		_, resOver := callTool(t, r, "import_musicxml", b.String())
		if !resOver.IsError {
			t.Fatalf("expected oversized mxlBase64 error")
		}
		var domOver score.DomainError
		if err := json.Unmarshal([]byte(resOver.Content[0].Text), &domOver); err != nil || domOver.Code != score.ErrPayloadTooLarge {
			t.Fatalf("expected ErrPayloadTooLarge, got %s", resOver.Content[0].Text)
		}

		// AC5-08: non-ZIP base64 rejected with ErrUnsupportedMusicXML
		plainB64 := base64.StdEncoding.EncodeToString([]byte("not a zip archive"))
		_, resPlain := callTool(t, r, "import_musicxml", fmt.Sprintf(`{"mxlBase64":%q}`, plainB64))
		if !resPlain.IsError {
			t.Fatalf("expected non-ZIP mxlBase64 error")
		}
		var domPlain score.DomainError
		if err := json.Unmarshal([]byte(resPlain.Content[0].Text), &domPlain); err != nil || domPlain.Code != score.ErrUnsupportedMusicXML {
			t.Fatalf("expected ErrUnsupportedMusicXML, got %s", resPlain.Content[0].Text)
		}

		// AC5-09: ZIP magic inside xml rejected with ErrUnsupportedMusicXML
		zipXML, _ := json.Marshal("PK\x03\x04fakezip")
		_, resZip := callTool(t, r, "import_musicxml", fmt.Sprintf(`{"xml":%s}`, string(zipXML)))
		if !resZip.IsError {
			t.Fatalf("expected ZIP magic inside xml error")
		}
		var domZip score.DomainError
		if err := json.Unmarshal([]byte(resZip.Content[0].Text), &domZip); err != nil || domZip.Code != score.ErrUnsupportedMusicXML {
			t.Fatalf("expected ErrUnsupportedMusicXML, got %s", resZip.Content[0].Text)
		}
	})
}
