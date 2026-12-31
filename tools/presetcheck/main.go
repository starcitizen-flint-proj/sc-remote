package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
)

const usageText = `用法：
  sc-remote-preset-check.exe <preset.json> [更多 preset.json]
  sc-remote-preset-check.exe --collection <preset.json>...

选项：
  --collection        额外执行跨预设校验（context_id 唯一性）
  --data-dir <目录>   覆盖数据目录；默认使用可执行文件上一级的 ../data
  -h, --help          显示本帮助

退出码：
  0  校验通过（可以包含 warning）
  1  存在 error 级诊断
  2  用法错误、文件不可读或数据文件缺失
`

type fileResult struct {
	File        string       `json:"file"`
	Valid       bool         `json:"valid"`
	Diagnostics []Diagnostic `json:"diagnostics"`
}

type report struct {
	OK                    bool         `json:"ok"`
	Mode                  string       `json:"mode"`
	Results               []fileResult `json:"results"`
	CollectionDiagnostics []Diagnostic `json:"collection_diagnostics"`
}

func defaultDataDir() (string, error) {
	executable, err := os.Executable()
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(executable), "..", "data"), nil
}

func writeReport(stdout io.Writer, payload report) error {
	encoder := json.NewEncoder(stdout)
	encoder.SetEscapeHTML(false)
	encoder.SetIndent("", "  ")
	return encoder.Encode(payload)
}

func run(args []string, stdout, stderr io.Writer) int {
	for _, arg := range args {
		if arg == "-h" || arg == "--help" {
			_, _ = fmt.Fprint(stdout, usageText)
			return 0
		}
	}
	flags := flag.NewFlagSet("sc-remote-preset-check", flag.ContinueOnError)
	flags.SetOutput(stderr)
	flags.Usage = func() {
		_, _ = fmt.Fprint(stderr, usageText)
	}
	collection := flags.Bool("collection", false, "额外执行跨预设校验（context_id 唯一性）")
	dataDir := flags.String("data-dir", "", "覆盖数据目录")
	if err := flags.Parse(args); err != nil {
		return 2
	}
	files := flags.Args()
	if len(files) == 0 {
		flags.Usage()
		return 2
	}

	resolvedDataDir := *dataDir
	if resolvedDataDir == "" {
		var err error
		resolvedDataDir, err = defaultDataDir()
		if err != nil {
			_, _ = fmt.Fprintf(stderr, "无法定位数据目录：%v\n", err)
			return 2
		}
	}
	validator, err := loadDataDir(resolvedDataDir)
	if err != nil {
		_, _ = fmt.Fprintf(stderr, "加载知识库数据失败：%v\n", err)
		return 2
	}

	results := make([]fileResult, 0, len(files))
	parsedPresets := make([]map[string]any, 0, len(files))
	allValid := true
	for _, file := range files {
		content, readErr := os.ReadFile(file)
		if readErr != nil {
			_, _ = fmt.Fprintf(stderr, "读取预设文件失败：%s：%v\n", file, readErr)
			return 2
		}
		valid, diagnostics, parsed := validator.ValidateBytes(content)
		if diagnostics == nil {
			diagnostics = make([]Diagnostic, 0)
		}
		results = append(results, fileResult{
			File:        file,
			Valid:       valid,
			Diagnostics: diagnostics,
		})
		if !valid {
			allValid = false
		}
		if *collection && valid {
			if preset, ok := asObject(parsed); ok {
				parsedPresets = append(parsedPresets, preset)
			} else {
				parsedPresets = append(parsedPresets, nil)
			}
		} else if *collection {
			parsedPresets = append(parsedPresets, nil)
		}
	}

	collectionDiagnostics := make([]Diagnostic, 0)
	mode := "single"
	if *collection {
		mode = "collection"
		collectionDiagnostics = CollectionDiagnostics(parsedPresets)
		if hasErrors(collectionDiagnostics) {
			allValid = false
		}
	}
	payload := report{
		OK:                    allValid,
		Mode:                  mode,
		Results:               results,
		CollectionDiagnostics: collectionDiagnostics,
	}
	if err := writeReport(stdout, payload); err != nil {
		_, _ = fmt.Fprintf(stderr, "输出结果失败：%v\n", err)
		return 2
	}
	if !allValid {
		return 1
	}
	return 0
}

func main() {
	os.Exit(run(os.Args[1:], os.Stdout, os.Stderr))
}
