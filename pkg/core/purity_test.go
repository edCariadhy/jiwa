package core_test

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestStaticCorePurity(t *testing.T) {
	entries, err := os.ReadDir(".")
	if err != nil {
		t.Fatalf("ReadDir failed: %v", err)
	}

	forbiddenImports := map[string]bool{
		"syscall/js":  true,
		"os":          true,
		"os/exec":     true,
		"net":         true,
		"net/http":    true,
		"math/rand":   true,
		"math/rand/v2": true,
		"crypto/rand": true,
		"time":        true,
	}

	floatFieldAllowlist := map[string]map[string]bool{
		"PlaybackPlan": {"TotalDurationSec": true},
		"TimedEvent":   {"StartSec": true, "DurationSec": true},
	}

	requiredMethodTypes := map[string]bool{
		"Score":         true,
		"Session":       true,
		"Measure":       true,
		"Voice":         true,
		"Event":         true,
		"Fraction":      true,
		"Pitch":         true,
		"TimeSignature": true,
		"KeySignature":  true,
		"Tempo":         true,
		"MeasureMeta":   true,
		"NodeID":        true,
		"ScorePatch":    true,
	}
	methodCounts := make(map[string]int)

	fset := token.NewFileSet()
	for _, entry := range entries {
		name := entry.Name()
		if entry.IsDir() || !strings.HasSuffix(name, ".go") || strings.HasSuffix(name, "_test.go") {
			continue
		}
		file, err := parser.ParseFile(fset, filepath.Clean(name), nil, parser.ParseComments)
		if err != nil {
			t.Fatalf("parse %s: %v", name, err)
		}

		// 1. Check imports: stdlib only, zero forbidden packages.
		for _, imp := range file.Imports {
			p := strings.Trim(imp.Path.Value, `"`)
			if forbiddenImports[p] || strings.HasPrefix(p, "net/") {
				t.Fatalf("%s imports forbidden package %q", name, p)
			}
			if strings.Contains(p, ".") {
				t.Fatalf("%s imports non-stdlib package %q", name, p)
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
										t.Fatalf("%s: struct %s has forbidden float field %s", name, ts.Name.Name, fn.Name)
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
							t.Fatalf("%s: interface %s has %d methods (ISP max 4)", name, ts.Name.Name, count)
						}
					}
				}
			case *ast.FuncDecl:
				if d.Recv != nil && len(d.Recv.List) > 0 {
					recvName := receiverBaseName(d.Recv.List[0].Type)
					if recvName != "" {
						methodCounts[recvName]++
					}
				}
			}
		}
	}

	// 4. Anti-anemic-model gate.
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
