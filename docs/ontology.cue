package ontology

schema: "ontology/v1"
repo:   "jiwa"

domains: {
	measure: {
		path:            "pkg/core/measure"
		allowed_imports: []
		pure:            true
	}
	note: {
		path:            "pkg/core/note"
		allowed_imports: ["measure"]
		pure:            true
	}
	score: {
		path:            "pkg/core/score"
		allowed_imports: ["measure", "note"]
		pure:            true
	}
	session: {
		path:            "pkg/core/session"
		allowed_imports: ["score"]
		pure:            true
	}
	playback: {
		path:            "pkg/core/playback"
		allowed_imports: ["measure", "score"]
		pure:            true
	}
	web_contracts: {
		path:            "web/src/contracts"
		allowed_imports: []
	}
	web_core_client: {
		path:            "web/src/core-client"
		allowed_imports: ["web_contracts"]
	}
	web_editor: {
		path:            "web/src/editor"
		allowed_imports: ["web_contracts"]
	}
	web_engraver: {
		path:            "web/src/engraver"
		allowed_imports: ["web_contracts"]
	}
	web_playback: {
		path:            "web/src/playback"
		allowed_imports: ["web_contracts"]
	}
}

entities: {
	Rational: {
		owner:                  "web_contracts"
		kind:                   "value_object"
		canonical_path:         "web/src/contracts/rational.ts"
		shared_kernel:          true
		forbid_duplicate_names: true
	}
	Score: {
		owner:          "score"
		kind:           "aggregate"
		canonical_path: "pkg/core/score/score.go"
		relations: [
			{ predicate: "has_part", target: "Part", cardinality: "1:N" },
		]
	}
	Part: {
		owner:          "score"
		kind:           "entity"
		canonical_path: "pkg/core/score/score.go"
		relations: [
			{ predicate: "has_staff", target: "Staff", cardinality: "1:N" },
		]
	}
	Staff: {
		owner:          "score"
		kind:           "entity"
		canonical_path: "pkg/core/score/score.go"
		relations: [
			{ predicate: "has_measure", target: "Measure", cardinality: "1:N" },
		]
	}
	Measure: {
		owner:          "score"
		kind:           "entity"
		canonical_path: "pkg/core/score/score.go"
		relations: [
			{ predicate: "has_voice", target: "Voice", cardinality: "1:N" },
		]
	}
	Voice: {
		owner:          "note"
		kind:           "entity"
		canonical_path: "pkg/core/note/voice.go"
		relations: [
			{ predicate: "contains", target: "Event", cardinality: "1:N" },
		]
	}
	Event: {
		owner:          "note"
		kind:           "entity"
		canonical_path: "pkg/core/note/event.go"
	}
	Session: {
		owner:          "session"
		kind:           "aggregate"
		canonical_path: "pkg/core/session/session.go"
		relations: [
			{ predicate: "manages", target: "Score", cardinality: "1:1" },
		]
	}
	Plan: {
		owner:          "playback"
		kind:           "value_object"
		canonical_path: "pkg/core/playback/playback.go"
	}
	EditorSession: {
		owner:          "web_editor"
		kind:           "aggregate"
		canonical_path: "web/src/editor/domain/editorSession.ts"
	}
	VerovioEngraver: {
		owner:          "web_engraver"
		kind:           "service"
		canonical_path: "web/src/engraver/verovioEngraver.ts"
	}
	WebAudioPlayer: {
		owner:          "web_playback"
		kind:           "service"
		canonical_path: "web/src/playback/webAudioPlayer.ts"
	}
	WasmScoreCoreClient: {
		owner:          "web_core_client"
		kind:           "service"
		canonical_path: "web/src/core-client/wasmClient.ts"
	}
}

invariants: [
	{
		id:         "INV-RATIONAL-BEATS-MEASURE"
		scope:      "measure"
		rule:       "Exact rational beats only in measure; never float64"
		check_kind: "forbid_type"
		target:     "float64"
	},
	{
		id:         "INV-RATIONAL-BEATS-NOTE"
		scope:      "note"
		rule:       "Exact rational beats only in note; never float64"
		check_kind: "forbid_type"
		target:     "float64"
	},
	{
		id:         "INV-CORE-PURE"
		scope:      "score"
		rule:       "Score domain must remain stdlib-only with zero external imports"
		check_kind: "forbid_import"
		target:     "non-stdlib"
	},
]

actions: {
	PutEventCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	DeleteEventCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	SetEventPitchCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	TransposeEventCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	SetEventAccidentalCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	SetEventDurationCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	AppendMeasureCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	DeleteMeasureCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	SetTimeSignatureCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	SetKeySignatureCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
	SetTempoCommand: {
		owner:   "score"
		mutates: ["Score"]
	}
}
