package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

const (
	fixturePath = "../../tests/fixtures/preset-validation-cases.json"
	schemaPath  = "../../contracts/presets/v1/preset.schema.json"
	pathsPath   = "../../catalog/paths/v1/paths.json"
)

func newTestValidator(t *testing.T) *Validator {
	t.Helper()
	validator, err := loadValidator(schemaPath, pathsPath)
	if err != nil {
		t.Fatalf("load validator: %v", err)
	}
	return validator
}

func loadFixture(t *testing.T) map[string]any {
	t.Helper()
	content, err := os.ReadFile(fixturePath)
	if err != nil {
		t.Fatalf("read fixture: %v", err)
	}
	decoded, err := decodeJSON(content)
	if err != nil {
		t.Fatalf("decode fixture: %v", err)
	}
	fixture, ok := asObject(decoded)
	if !ok {
		t.Fatal("fixture 顶层必须是对象")
	}
	return fixture
}

type expectedDiagnostic struct {
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Path     string `json:"path"`
}

func verifyDiagnostics(t *testing.T, id string, actual []Diagnostic, expected []expectedDiagnostic) {
	t.Helper()
	remaining := append([]Diagnostic{}, actual...)
	expectsSchema := false
	for _, item := range expected {
		if item.Code == "E_SCHEMA" {
			expectsSchema = true
			break
		}
	}
	if expectsSchema {
		found := false
		filtered := make([]Diagnostic, 0, len(remaining))
		for _, item := range remaining {
			if item.Code == "E_SCHEMA" {
				if item.Severity == severityError {
					found = true
				}
				continue
			}
			filtered = append(filtered, item)
		}
		if !found {
			t.Fatalf("%s: 缺少 E_SCHEMA 错误；实际为 %+v", id, actual)
		}
		remaining = filtered
	}
	semanticExpected := make([]expectedDiagnostic, 0, len(expected))
	for _, item := range expected {
		if item.Code != "E_SCHEMA" {
			semanticExpected = append(semanticExpected, item)
		}
	}
	if len(remaining) != len(semanticExpected) {
		t.Fatalf(
			"%s: 诊断数量不符，期望 %d 实际 %d：%+v",
			id,
			len(semanticExpected),
			len(remaining),
			actual,
		)
	}
	for _, want := range semanticExpected {
		index := -1
		for i, item := range remaining {
			if item.Severity == want.Severity && item.Code == want.Code &&
				(want.Path == "" || item.Path == want.Path) {
				index = i
				break
			}
		}
		if index < 0 {
			t.Fatalf("%s: 缺少诊断 %+v；实际为 %+v", id, want, actual)
		}
		remaining = append(remaining[:index], remaining[index+1:]...)
	}
}

func parseExpected(t *testing.T, raw any) []expectedDiagnostic {
	t.Helper()
	encoded, err := json.Marshal(raw)
	if err != nil {
		t.Fatalf("marshal expected: %v", err)
	}
	var expected []expectedDiagnostic
	if err := json.Unmarshal(encoded, &expected); err != nil {
		t.Fatalf("unmarshal expected: %v", err)
	}
	return expected
}

func TestSharedValidationCases(t *testing.T) {
	validator := newTestValidator(t)
	fixture := loadFixture(t)
	cases, ok := fixture["cases"].([]any)
	if !ok || len(cases) == 0 {
		t.Fatal("fixture 缺少 cases")
	}
	for _, rawCase := range cases {
		item, _ := asObject(rawCase)
		id, _ := asString(item["id"])
		expect, _ := asObject(item["expect"])
		expectedValid, _ := expect["valid"].(bool)
		valid, diagnostics := validator.ValidateValue(item["preset"])
		if valid != expectedValid {
			t.Fatalf("%s: valid=%v 期望 %v，诊断：%+v", id, valid, expectedValid, diagnostics)
		}
		verifyDiagnostics(t, id, diagnostics, parseExpected(t, expect["diagnostics"]))
	}
}

func TestSharedCollectionCases(t *testing.T) {
	fixture := loadFixture(t)
	cases, ok := fixture["collection_cases"].([]any)
	if !ok || len(cases) == 0 {
		t.Fatal("fixture 缺少 collection_cases")
	}
	for _, rawCase := range cases {
		item, _ := asObject(rawCase)
		id, _ := asString(item["id"])
		expect, _ := asObject(item["expect"])
		rawPresets, _ := item["presets"].([]any)
		presets := make([]map[string]any, 0, len(rawPresets))
		for _, rawPreset := range rawPresets {
			preset, _ := asObject(rawPreset)
			presets = append(presets, preset)
		}
		diagnostics := CollectionDiagnostics(presets)
		verifyDiagnostics(t, id, diagnostics, parseExpected(t, expect["diagnostics"]))
	}
}

func copyFile(t *testing.T, source, target string) {
	t.Helper()
	content, err := os.ReadFile(source)
	if err != nil {
		t.Fatalf("read %s: %v", source, err)
	}
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := os.WriteFile(target, content, 0o644); err != nil {
		t.Fatalf("write %s: %v", target, err)
	}
}

func setupDataDir(t *testing.T) string {
	t.Helper()
	dataDir := t.TempDir()
	copyFile(t, schemaPath, filepath.Join(dataDir, "preset.schema.json"))
	copyFile(t, pathsPath, filepath.Join(dataDir, "catalog", "paths", "v1", "paths.json"))
	return dataDir
}

func fixturePreset(t *testing.T, id string) []byte {
	t.Helper()
	fixture := loadFixture(t)
	cases, _ := fixture["cases"].([]any)
	for _, rawCase := range cases {
		item, _ := asObject(rawCase)
		if caseID, _ := asString(item["id"]); caseID == id {
			encoded, err := json.MarshalIndent(item["preset"], "", "  ")
			if err != nil {
				t.Fatalf("marshal preset: %v", err)
			}
			return append(encoded, '\n')
		}
	}
	t.Fatalf("fixture 缺少用例 %s", id)
	return nil
}

func fixtureCollection(t *testing.T, id string) [][]byte {
	t.Helper()
	fixture := loadFixture(t)
	cases, _ := fixture["collection_cases"].([]any)
	for _, rawCase := range cases {
		item, _ := asObject(rawCase)
		if caseID, _ := asString(item["id"]); caseID == id {
			rawPresets, _ := item["presets"].([]any)
			result := make([][]byte, 0, len(rawPresets))
			for _, rawPreset := range rawPresets {
				encoded, err := json.MarshalIndent(rawPreset, "", "  ")
				if err != nil {
					t.Fatalf("marshal preset: %v", err)
				}
				result = append(result, append(encoded, '\n'))
			}
			return result
		}
	}
	t.Fatalf("fixture 缺少集合用例 %s", id)
	return nil
}

func runCLI(args ...string) (int, string, string) {
	var stdout, stderr bytes.Buffer
	code := run(args, &stdout, &stderr)
	return code, stdout.String(), stderr.String()
}

func decodeReport(t *testing.T, stdout string) report {
	t.Helper()
	var payload report
	if err := json.Unmarshal([]byte(stdout), &payload); err != nil {
		t.Fatalf("decode report: %v\n%s", err, stdout)
	}
	return payload
}

func TestCLIExitCodes(t *testing.T) {
	dataDir := setupDataDir(t)
	tempDir := t.TempDir()
	validPath := filepath.Join(tempDir, "valid.json")
	if err := os.WriteFile(validPath, fixturePreset(t, "valid-default"), 0o644); err != nil {
		t.Fatalf("write valid preset: %v", err)
	}
	warningPath := filepath.Join(tempDir, "warning.json")
	if err := os.WriteFile(
		warningPath,
		fixturePreset(t, "unknown-binding-path"),
		0o644,
	); err != nil {
		t.Fatalf("write warning preset: %v", err)
	}
	schemaPathInvalid := filepath.Join(tempDir, "schema-invalid.json")
	if err := os.WriteFile(
		schemaPathInvalid,
		fixturePreset(t, "schema-switch-single-action"),
		0o644,
	); err != nil {
		t.Fatalf("write schema-invalid preset: %v", err)
	}
	badJSONPath := filepath.Join(tempDir, "bad.json")
	if err := os.WriteFile(badJSONPath, []byte("{bad"), 0o644); err != nil {
		t.Fatalf("write bad json: %v", err)
	}
	futurePath := filepath.Join(tempDir, "future.json")
	if err := os.WriteFile(
		futurePath,
		[]byte(`{"schema_version": 2, "name": "x", "layout": {}, "components": []}`),
		0o644,
	); err != nil {
		t.Fatalf("write future preset: %v", err)
	}

	code, stdout, _ := runCLI("--help")
	if code != 0 || !strings.Contains(stdout, "用法") {
		t.Fatalf("--help: code=%d stdout=%s", code, stdout)
	}

	code, _, stderr := runCLI("--data-dir", dataDir)
	if code != 2 || !strings.Contains(stderr, "用法") {
		t.Fatalf("无参数应返回 2：code=%d stderr=%s", code, stderr)
	}

	code, _, _ = runCLI("--data-dir", dataDir, filepath.Join(tempDir, "missing.json"))
	if code != 2 {
		t.Fatalf("缺失文件应返回 2：code=%d", code)
	}

	code, stdout, _ = runCLI("--data-dir", dataDir, validPath)
	if code != 0 {
		t.Fatalf("合法预设应返回 0：code=%d stdout=%s", code, stdout)
	}
	payload := decodeReport(t, stdout)
	if !payload.OK || payload.Mode != "single" || len(payload.Results) != 1 ||
		!payload.Results[0].Valid || len(payload.Results[0].Diagnostics) != 0 {
		t.Fatalf("合法预设输出异常：%+v", payload)
	}
	if payload.CollectionDiagnostics == nil {
		t.Fatal("collection_diagnostics 应为空数组")
	}

	code, stdout, _ = runCLI("--data-dir", dataDir, warningPath)
	if code != 0 {
		t.Fatalf("仅告警预设应返回 0：code=%d stdout=%s", code, stdout)
	}
	payload = decodeReport(t, stdout)
	if !payload.OK || len(payload.Results[0].Diagnostics) != 1 ||
		payload.Results[0].Diagnostics[0].Code != "W_UNKNOWN_STATE_PATH" {
		t.Fatalf("告警预设输出异常：%+v", payload)
	}

	code, stdout, _ = runCLI("--data-dir", dataDir, schemaPathInvalid)
	if code != 1 {
		t.Fatalf("结构非法预设应返回 1：code=%d stdout=%s", code, stdout)
	}
	payload = decodeReport(t, stdout)
	if payload.OK || payload.Results[0].Valid ||
		len(payload.Results[0].Diagnostics) == 0 ||
		payload.Results[0].Diagnostics[0].Code != "E_SCHEMA" {
		t.Fatalf("结构非法预设输出异常：%+v", payload)
	}

	code, stdout, _ = runCLI("--data-dir", dataDir, badJSONPath)
	if code != 1 {
		t.Fatalf("非法 JSON 应返回 1：code=%d stdout=%s", code, stdout)
	}
	payload = decodeReport(t, stdout)
	if payload.Results[0].Diagnostics[0].Code != "E_JSON" {
		t.Fatalf("非法 JSON 诊断异常：%+v", payload)
	}

	code, stdout, _ = runCLI("--data-dir", dataDir, futurePath)
	if code != 1 {
		t.Fatalf("高版本预设应返回 1：code=%d stdout=%s", code, stdout)
	}
	payload = decodeReport(t, stdout)
	if payload.Results[0].Diagnostics[0].Code != "E_MIGRATION" {
		t.Fatalf("高版本预设诊断异常：%+v", payload)
	}
}

func TestCLICollection(t *testing.T) {
	dataDir := setupDataDir(t)
	tempDir := t.TempDir()
	writePresets := func(name string, contents [][]byte) []string {
		paths := make([]string, 0, len(contents))
		for index, content := range contents {
			path := filepath.Join(tempDir, name, filepath.Base(name)+"-"+strconv.Itoa(index)+".json")
			if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
				t.Fatalf("mkdir: %v", err)
			}
			if err := os.WriteFile(path, content, 0o644); err != nil {
				t.Fatalf("write: %v", err)
			}
			paths = append(paths, path)
		}
		return paths
	}

	uniquePaths := writePresets("unique", fixtureCollection(t, "collection-unique-contexts"))
	args := append([]string{"--data-dir", dataDir, "--collection"}, uniquePaths...)
	code, stdout, _ := runCLI(args...)
	if code != 0 {
		t.Fatalf("唯一上下文集合应返回 0：code=%d stdout=%s", code, stdout)
	}
	payload := decodeReport(t, stdout)
	if !payload.OK || payload.Mode != "collection" || len(payload.CollectionDiagnostics) != 0 {
		t.Fatalf("唯一上下文输出异常：%+v", payload)
	}

	duplicatePaths := writePresets(
		"duplicate",
		fixtureCollection(t, "collection-duplicate-context"),
	)
	args = append([]string{"--data-dir", dataDir, "--collection"}, duplicatePaths...)
	code, stdout, _ = runCLI(args...)
	if code != 1 {
		t.Fatalf("重复上下文集合应返回 1：code=%d stdout=%s", code, stdout)
	}
	payload = decodeReport(t, stdout)
	if payload.OK || len(payload.CollectionDiagnostics) != 1 ||
		payload.CollectionDiagnostics[0].Code != "E_DUPLICATE_CONTEXT_ID" ||
		payload.CollectionDiagnostics[0].Path != "$[2].context_id" {
		t.Fatalf("重复上下文输出异常：%+v", payload)
	}
}

func TestDataDirLayoutMatchesExport(t *testing.T) {
	root := filepath.Join("..", "..")
	if _, err := os.Stat(filepath.Join(root, "tools", "export_agent_kb.py")); err != nil {
		t.Skip("当前目录不是仓库检出")
	}
	dataDir := filepath.Join(root, "build", "agent-knowledge-base", "data")
	if _, err := os.Stat(filepath.Join(dataDir, "preset.schema.json")); err != nil {
		t.Skip("尚未导出 build/agent-knowledge-base")
	}
	if _, err := loadDataDir(dataDir); err != nil {
		t.Fatalf("导出目录数据布局不符合校验器约定：%v", err)
	}
}
