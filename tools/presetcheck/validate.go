// Package main 实现 sc-remote 预设 JSON 的离线校验器。
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"strconv"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

const (
	severityError   = "error"
	severityWarning = "warning"

	defaultColumns  = 24.0
	defaultRows     = 12.0
	defaultCellSize = 32.0
	minInputHeight  = 20.0
	currentVersion  = 1.0
)

// Diagnostic 与浏览器 validatePreset 的 PresetDiagnostic 字段保持一致。
type Diagnostic struct {
	Severity string `json:"severity"`
	Code     string `json:"code"`
	Path     string `json:"path"`
	Message  string `json:"message"`
}

// Validator 持有编译后的预设 schema 与已知状态路径集合。
type Validator struct {
	schema     *jsonschema.Schema
	knownPaths map[string]struct{}
}

func decodeJSON(data []byte) (any, error) {
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	var value any
	if err := decoder.Decode(&value); err != nil {
		return nil, err
	}
	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		if err == nil {
			return nil, errors.New("JSON 结尾存在多余内容")
		}
		return nil, err
	}
	return value, nil
}

func loadValidator(schemaPath, pathsPath string) (*Validator, error) {
	schemaBytes, err := os.ReadFile(schemaPath)
	if err != nil {
		return nil, fmt.Errorf("读取预设 schema 失败：%w", err)
	}
	schemaDoc, err := jsonschema.UnmarshalJSON(bytes.NewReader(schemaBytes))
	if err != nil {
		return nil, fmt.Errorf("解析预设 schema 失败：%w", err)
	}
	schemaObject, ok := schemaDoc.(map[string]any)
	if !ok {
		return nil, errors.New("预设 schema 顶层必须是对象")
	}
	schemaID, ok := schemaObject["$id"].(string)
	if !ok || schemaID == "" {
		return nil, errors.New("预设 schema 缺少 $id")
	}
	compiler := jsonschema.NewCompiler()
	if err := compiler.AddResource(schemaID, schemaDoc); err != nil {
		return nil, fmt.Errorf("注册预设 schema 失败：%w", err)
	}
	compiled, err := compiler.Compile(schemaID)
	if err != nil {
		return nil, fmt.Errorf("编译预设 schema 失败：%w", err)
	}

	pathsBytes, err := os.ReadFile(pathsPath)
	if err != nil {
		return nil, fmt.Errorf("读取状态路径目录失败：%w", err)
	}
	pathsDocAny, err := decodeJSON(pathsBytes)
	if err != nil {
		return nil, fmt.Errorf("解析状态路径目录失败：%w", err)
	}
	pathsDoc, ok := pathsDocAny.(map[string]any)
	if !ok {
		return nil, errors.New("状态路径目录顶层必须是对象")
	}
	entries, ok := pathsDoc["paths"].([]any)
	if !ok {
		return nil, errors.New("状态路径目录缺少 paths 数组")
	}
	known := make(map[string]struct{}, len(entries))
	for _, entryAny := range entries {
		entry, ok := entryAny.(map[string]any)
		if !ok {
			continue
		}
		if path, ok := entry["path"].(string); ok && path != "" {
			known[path] = struct{}{}
		}
	}
	if len(known) == 0 {
		return nil, errors.New("状态路径目录为空")
	}
	return &Validator{schema: compiled, knownPaths: known}, nil
}

func loadDataDir(dataDir string) (*Validator, error) {
	return loadValidator(
		filepath.Join(dataDir, "preset.schema.json"),
		filepath.Join(dataDir, "catalog", "paths", "v1", "paths.json"),
	)
}

func asObject(value any) (map[string]any, bool) {
	object, ok := value.(map[string]any)
	return object, ok
}

func asString(value any) (string, bool) {
	text, ok := value.(string)
	return text, ok
}

func asFloat(value any) (float64, bool) {
	switch number := value.(type) {
	case json.Number:
		parsed, err := number.Float64()
		if err != nil || math.IsNaN(parsed) || math.IsInf(parsed, 0) {
			return 0, false
		}
		return parsed, true
	case float64:
		if math.IsNaN(number) || math.IsInf(number, 0) {
			return 0, false
		}
		return number, true
	default:
		return 0, false
	}
}

func numberOf(value any, fallback float64) float64 {
	if number, ok := asFloat(value); ok {
		return number
	}
	return fallback
}

func formatNumber(value float64) string {
	return strconv.FormatFloat(value, 'f', -1, 64)
}

func jsonPathFromLocation(location []string) string {
	if len(location) == 0 {
		return "$"
	}
	path := "$"
	for _, segment := range location {
		if index, err := strconv.Atoi(segment); err == nil && index >= 0 {
			path += fmt.Sprintf("[%d]", index)
		} else {
			path += "." + segment
		}
	}
	return path
}

func schemaDiagnostics(err error) []Diagnostic {
	if err == nil {
		return nil
	}
	var validationError *jsonschema.ValidationError
	if !errors.As(err, &validationError) {
		return []Diagnostic{{
			Severity: severityError,
			Code:     "E_SCHEMA",
			Path:     "$",
			Message:  err.Error(),
		}}
	}
	var diagnostics []Diagnostic
	var walk func(current *jsonschema.ValidationError)
	walk = func(current *jsonschema.ValidationError) {
		if len(current.Causes) == 0 {
			diagnostics = append(diagnostics, Diagnostic{
				Severity: severityError,
				Code:     "E_SCHEMA",
				Path:     jsonPathFromLocation(current.InstanceLocation),
				Message:  current.Error(),
			})
			return
		}
		for _, cause := range current.Causes {
			walk(cause)
		}
	}
	walk(validationError)
	if len(diagnostics) == 0 {
		diagnostics = append(diagnostics, Diagnostic{
			Severity: severityError,
			Code:     "E_SCHEMA",
			Path:     "$",
			Message:  err.Error(),
		})
	}
	return diagnostics
}

func strictlyIncreasing(ranges []any) bool {
	for index := 1; index < len(ranges); index++ {
		previous, previousOK := asObject(ranges[index-1])
		current, currentOK := asObject(ranges[index])
		if !previousOK || !currentOK {
			continue
		}
		previousValue, previousValueOK := asFloat(previous["value"])
		currentValue, currentValueOK := asFloat(current["value"])
		if !previousValueOK || !currentValueOK {
			continue
		}
		if !(currentValue > previousValue) {
			return false
		}
	}
	return true
}

func isInputComponent(component string) bool {
	switch component {
	case "tap", "hold", "timed_hold", "confirm", "switch":
		return true
	default:
		return false
	}
}

func isProgressComponent(component string) bool {
	switch component {
	case "progress_bar", "progress_segmented", "progress_fill",
		"progress_circle", "progress_circle_segmented":
		return true
	default:
		return false
	}
}

func (v *Validator) semanticDiagnostics(preset map[string]any) []Diagnostic {
	diagnostics := make([]Diagnostic, 0)
	push := func(severity, code, path, message string) {
		diagnostics = append(diagnostics, Diagnostic{
			Severity: severity,
			Code:     code,
			Path:     path,
			Message:  message,
		})
	}

	layout, _ := asObject(preset["layout"])
	columns := numberOf(layout["columns"], defaultColumns)
	rows := numberOf(layout["rows"], defaultRows)
	cellSize := numberOf(layout["cell_size"], defaultCellSize)
	components, _ := preset["components"].([]any)
	seen := make(map[string]struct{}, len(components))
	for index, raw := range components {
		instance, ok := asObject(raw)
		if !ok {
			continue
		}
		base := fmt.Sprintf("$.components[%d]", index)
		id, _ := asString(instance["id"])
		if _, exists := seen[id]; exists {
			push(
				severityError,
				"E_DUPLICATE_INSTANCE_ID",
				base+".id",
				fmt.Sprintf("组件实例 id 重复：%s", id),
			)
		}
		seen[id] = struct{}{}

		placement, _ := asObject(instance["placement"])
		x := numberOf(placement["x"], 0)
		y := numberOf(placement["y"], 0)
		w := numberOf(placement["w"], 0)
		h := numberOf(placement["h"], 0)
		if x+w > columns {
			push(
				severityError,
				"E_PLACEMENT_OUT_OF_BOUNDS",
				base+".placement",
				fmt.Sprintf(
					"组件 %s 超出网格列范围：x + w > %s",
					id,
					formatNumber(columns),
				),
			)
		}
		if y+h > rows {
			push(
				severityError,
				"E_PLACEMENT_OUT_OF_BOUNDS",
				base+".placement",
				fmt.Sprintf(
					"组件 %s 超出网格行范围：y + h > %s",
					id,
					formatNumber(rows),
				),
			)
		}
		component, _ := asString(instance["component"])
		if isInputComponent(component) {
			heightPx := h * cellSize
			if heightPx < minInputHeight {
				push(
					severityError,
					"E_INPUT_MIN_HEIGHT",
					base+".placement.h",
					fmt.Sprintf(
						"输入组件 %s 高度不得小于 %s px（当前 %s px）",
						id,
						formatNumber(minInputHeight),
						formatNumber(heightPx),
					),
				)
			}
		}
		config, _ := asObject(instance["config"])
		if isProgressComponent(component) || component == "trace" {
			minValue := numberOf(config["min"], 0)
			maxValue := numberOf(config["max"], 1)
			if !(maxValue > minValue) {
				push(
					severityError,
					"E_MAX_NOT_GREATER_THAN_MIN",
					base+".config",
					fmt.Sprintf("组件 %s 的 max 必须大于 min", id),
				)
			}
		}
		if isProgressComponent(component) {
			showPercentage, _ := config["show_percentage"].(bool)
			_, hasMultiply := config["multiply"]
			if showPercentage && hasMultiply {
				push(
					severityError,
					"E_MULTIPLY_SHOW_PERCENTAGE_CONFLICT",
					base+".config",
					fmt.Sprintf("组件 %s 的 multiply 与 show_percentage 不能同时配置", id),
				)
			}
		}
		if ranges, ok := config["color_range"].([]any); ok && !strictlyIncreasing(ranges) {
			push(
				severityWarning,
				"W_RANGE_NOT_INCREASING",
				base+".config.color_range",
				fmt.Sprintf(
					"组件 %s 的 color_range 必须按 value 严格递增，当前不会生效并回退静态 color",
					id,
				),
			)
		}
		if warningLamp, ok := asObject(config["warning_lamp"]); ok {
			if ranges, ok := warningLamp["ranges"].([]any); ok && !strictlyIncreasing(ranges) {
				push(
					severityWarning,
					"W_RANGE_NOT_INCREASING",
					base+".config.warning_lamp.ranges",
					fmt.Sprintf(
						"组件 %s 的 warning_lamp.ranges 必须按 value 严格递增，当前不会显示警示灯",
						id,
					),
				)
			}
		}
		if binding, ok := asObject(instance["binding"]); ok {
			if path, ok := asString(binding["path"]); ok {
				if _, exists := v.knownPaths[path]; !exists {
					push(
						severityWarning,
						"W_UNKNOWN_STATE_PATH",
						base+".binding.path",
						fmt.Sprintf("组件 %s 的绑定路径不在状态路径目录中：%s", id, path),
					)
				}
			}
			if enabledPath, ok := asString(binding["enabled_path"]); ok && enabledPath != "" {
				if _, exists := v.knownPaths[enabledPath]; !exists {
					push(
						severityWarning,
						"W_UNKNOWN_STATE_PATH",
						base+".binding.enabled_path",
						fmt.Sprintf("组件 %s 的可用性绑定路径不在状态路径目录中：%s", id, enabledPath),
					)
				}
			}
		}
	}
	return diagnostics
}

func hasErrors(diagnostics []Diagnostic) bool {
	for _, diagnostic := range diagnostics {
		if diagnostic.Severity == severityError {
			return true
		}
	}
	return false
}

func migrate(raw any) (any, []Diagnostic) {
	object, ok := asObject(raw)
	if !ok {
		return raw, nil
	}
	rawVersion, exists := object["schema_version"]
	if !exists {
		return raw, nil
	}
	version, ok := asFloat(rawVersion)
	if !ok || version != math.Trunc(version) {
		return raw, nil
	}
	if version == currentVersion {
		return raw, nil
	}
	if version > currentVersion {
		return raw, []Diagnostic{{
			Severity: severityError,
			Code:     "E_MIGRATION",
			Path:     "$",
			Message:  fmt.Sprintf("不支持的预设版本：%s", formatNumber(version)),
		}}
	}
	return raw, []Diagnostic{{
		Severity: severityError,
		Code:     "E_MIGRATION",
		Path:     "$",
		Message: fmt.Sprintf(
			"不支持的预设版本：%s（缺少 v%s → v%s 迁移）",
			formatNumber(version),
			formatNumber(version),
			formatNumber(version+1),
		),
	}}
}

// ValidateValue 校验已解析的预设值（对应浏览器 validatePreset，不做版本迁移）。
func (v *Validator) ValidateValue(value any) (bool, []Diagnostic) {
	if err := v.schema.Validate(value); err != nil {
		return false, schemaDiagnostics(err)
	}
	object, ok := asObject(value)
	if !ok {
		return true, make([]Diagnostic, 0)
	}
	diagnostics := v.semanticDiagnostics(object)
	if hasErrors(diagnostics) {
		return false, diagnostics
	}
	return true, diagnostics
}

// ValidateBytes 解析并校验预设文件内容（对应浏览器 parsePresetJson，含版本迁移检查）。
func (v *Validator) ValidateBytes(data []byte) (bool, []Diagnostic, any) {
	raw, err := decodeJSON(data)
	if err != nil {
		return false, []Diagnostic{{
			Severity: severityError,
			Code:     "E_JSON",
			Path:     "$",
			Message:  "预设文件不是合法 JSON",
		}}, nil
	}
	migrated, migrationDiagnostics := migrate(raw)
	if len(migrationDiagnostics) > 0 {
		return false, migrationDiagnostics, migrated
	}
	valid, diagnostics := v.ValidateValue(migrated)
	return valid, diagnostics, migrated
}

// CollectionDiagnostics 校验跨预设的 context_id 唯一性。
func CollectionDiagnostics(presets []map[string]any) []Diagnostic {
	diagnostics := make([]Diagnostic, 0)
	firstIndex := make(map[string]int)
	for index, preset := range presets {
		if preset == nil {
			continue
		}
		contextID, ok := asString(preset["context_id"])
		if !ok || contextID == "" {
			continue
		}
		if previous, exists := firstIndex[contextID]; exists {
			diagnostics = append(diagnostics, Diagnostic{
				Severity: severityError,
				Code:     "E_DUPLICATE_CONTEXT_ID",
				Path:     fmt.Sprintf("$[%d].context_id", index),
				Message:  fmt.Sprintf("context_id %q 与第 %d 个预设重复", contextID, previous),
			})
			continue
		}
		firstIndex[contextID] = index
	}
	return diagnostics
}
