package core_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"io/fs"
	"path/filepath"
	"strings"
	"testing"
)

const coreModulePrefix = "github.com/jiwa/jiwa/pkg/core/"

// TestStaticCorePurity enforces AGENTS.md purity invariants and domain boundaries
// across every package under pkg/core/.
func TestStaticCorePurity(t *testing.T) {
	forbiddenImports := map[string]bool{
		"syscall/js":   true,
		"os":           true,
		"os/exec":      true,
		"net":          true,
		"net/http":     true,
		"math/rand":    true,
		"math/rand/v2": true,
		"crypto/rand":  true,
		"time":         true,
	}

	// Explicit acyclic domain dependency DAG:
	//   session  -> score -> note -> measure
	//   playback -> score, measure
	allowedDomainImports := map[string]map[string]bool{
		"measure":  {},
		"note":     {"measure": true},
		"score":    {"measure": true, "note": true},
		"session":  {"score": true},
		"playback": {"measure": true, "score": true},
	}

	floatFieldAllowlist := map[string]map[string]bool{
		"Plan":       {"TotalDurationSec": true},
		"TimedEvent": {"StartSec": true, "DurationSec": true},
	}

	requiredMethodTypes := map[string]bool{
		"measure.Fraction":      true,
		"measure.TimeSignature": true,
		"note.Pitch":            true,
		"note.KeySignature":     true,
		"note.Event":            true,
		"note.Voice":            true,
		"score.Score":           true,
		"score.Measure":         true,
		"score.MeasureMeta":     true,
		"score.Tempo":           true,
		"score.NodeID":          true,
		"score.Patch":           true,
		"session.Session":       true,
	}
	methodCounts := make(map[string]int)

	fset := token.NewFileSet()
	err := filepath.WalkDir(".", func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return nil
		}

		domain := filepath.Dir(path)
		allowedDeps, knownDomain := allowedDomainImports[domain]
		if !knownDomain {
			t.Fatalf("unexpected non-test Go file %s outside declared domains (measure, note, score, session, playback)", path)
		}

		file, err := parser.ParseFile(fset, filepath.Clean(path), nil, parser.ParseComments)
		if err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}

		// 1. Check imports: stdlib + allowed internal domain DAG only, zero forbidden packages.
		for _, imp := range file.Imports {
			p := strings.Trim(imp.Path.Value, `"`)
			if forbiddenImports[p] || strings.HasPrefix(p, "net/") {
				t.Fatalf("%s imports forbidden package %q", path, p)
			}
			if strings.HasPrefix(p, coreModulePrefix) {
				targetDomain := strings.TrimPrefix(p, coreModulePrefix)
				if !allowedDeps[targetDomain] {
					t.Fatalf("domain boundary violation: %s (%s) must not import %s", path, domain, p)
				}
				continue
			}
			if strings.Contains(p, ".") {
				t.Fatalf("%s imports non-stdlib external package %q", path, p)
			}
		}

		// 2 & 3. Inspect type declarations (float fields + interface ISP <= 4 methods).
		for _, decl := range file.Decls {
			switch d := decl.(type) {
			case *ast.GenDecl:
				for _, spec := range d.Specs {
					ts, ok := spec.(*ast.TypeSpec)
					if !ok {
						continue
					}
					switch st := ts.Type.(type) {
					case *ast.StructType:
						for _, field := range st.Fields.List {
							if isFloatType(field.Type) {
								allowed := floatFieldAllowlist[ts.Name.Name]
								for _, fn := range field.Names {
									if allowed == nil || !allowed[fn.Name] {
										t.Fatalf("%s: struct %s has forbidden float field %s", path, ts.Name.Name, fn.Name)
									}
								}
							}
						}
					case *ast.InterfaceType:
						count := 0
						if st.Methods != nil {
							count = len(st.Methods.List)
						}
						if count > 4 {
							t.Fatalf("%s: interface %s has %d methods (ISP max 4)", path, ts.Name.Name, count)
						}
					}
				}
			case *ast.FuncDecl:
				if d.Recv != nil && len(d.Recv.List) > 0 {
					recvName := receiverBaseName(d.Recv.List[0].Type)
					if recvName != "" {
						methodCounts[domain+"."+recvName]++
					}
				}
			}
		}
		return nil
	})
	if err != nil {
		t.Fatalf("WalkDir failed: %v", err)
	}

	// 4. Anti-anemic-model gate across all domains.
	for typeName := range requiredMethodTypes {
		if methodCounts[typeName] < 1 {
			t.Fatalf("core domain type %s has %d receiver methods (must have >= 1)", typeName, methodCounts[typeName])
		}
	}
}

func isFloatType(expr ast.Expr) bool {
	ident, ok := expr.(*ast.Ident)
	if !ok {
		return false
	}
	return ident.Name == "float32" || ident.Name == "float64"
}

func receiverBaseName(expr ast.Expr) string {
	switch t := expr.(type) {
	case *ast.Ident:
		return t.Name
	case *ast.StarExpr:
		if id, ok := t.X.(*ast.Ident); ok {
			return id.Name
		}
	}
	return ""
}
