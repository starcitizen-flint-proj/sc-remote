"""从语义目录、契约与共享测试向量导出发布版 Agent 知识库。

用法：
    uv run python tools/export_agent_kb.py [--out build/agent-knowledge-base]
    uv run python tools/export_agent_kb.py --check [--out build/agent-knowledge-base]

知识库内容全部由仓库内已有资产生成，不手写第二份文案；产物不入库。
`--check` 会把内容重新生成到临时目录并与 `--out` 逐文件比对，用于 CI 防漂移。
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUT = ROOT / "build" / "agent-knowledge-base"

PRESET_SCHEMA_PATH = ROOT / "contracts" / "presets" / "v1" / "preset.schema.json"
DEFAULTS_PATH = ROOT / "contracts" / "presets" / "v1" / "defaults.json"
FIXTURE_PATH = ROOT / "tests" / "fixtures" / "preset-validation-cases.json"
CATALOG_PRESETS = ROOT / "catalog" / "presets" / "v1"
CATALOG_COMPONENTS = CATALOG_PRESETS / "components"
CATALOG_PATHS = ROOT / "catalog" / "paths" / "v1" / "paths.json"
CATALOG_ACTIONS = ROOT / "catalog" / "actions" / "v1" / "actions.json"
CATALOG_UI_PACKS = ROOT / "catalog" / "ui-packs" / "v1"
CATALOG_AGENT = ROOT / "catalog" / "agent" / "v1" / "entry.json"
VERSION_FILE = ROOT / "server" / "src" / "sc_remote" / "version.py"

GENERATED_NOTE = (
    "> 本文件由 `tools/export_agent_kb.py` 从 `catalog/` 与契约资产生成，请勿手工修改。"
)
COMPONENT_ORDER = (
    "title",
    "text",
    "value",
    "progress_bar",
    "progress_segmented",
    "progress_fill",
    "progress_circle",
    "progress_circle_segmented",
    "trace",
    "lamp",
    "icon",
    "line",
    "tap",
    "hold",
    "timed_hold",
    "confirm",
    "switch",
)


class ExportError(Exception):
    """知识库导出失败。"""


def _read_json(path: Path) -> Any:
    if not path.is_file():
        raise ExportError(f"缺少输入文件：{path.relative_to(ROOT)}")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        raise ExportError(f"{path.relative_to(ROOT)} 不是合法 JSON：{error}") from error


def _require_dict(value: Any, where: str) -> dict[str, Any]:
    if not isinstance(value, dict):
        raise ExportError(f"{where} 必须是 JSON 对象")
    return value


def _read_product_version() -> str:
    text = VERSION_FILE.read_text(encoding="utf-8")
    for line in text.splitlines():
        if line.startswith("VERSION"):
            _, _, raw = line.partition("=")
            version = raw.strip().strip('"')
            if version:
                return version
    raise ExportError("无法从 version.py 读取版本号")


def _git_commit() -> str:
    try:
        result = subprocess.run(
            ["git", "-C", str(ROOT), "rev-parse", "--short", "HEAD"],
            capture_output=True,
            text=True,
            check=True,
        )
    except OSError, subprocess.CalledProcessError:
        return "unknown"
    return result.stdout.strip() or "unknown"


def _json_text(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, indent=2) + "\n"


def _cell(value: Any) -> str:
    if value is None:
        return ""
    text = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
    return text.replace("|", "\\|").replace("\r", "").replace("\n", "<br>")


def _bullets(items: list[Any], indent: str = "") -> list[str]:
    return [f"{indent}- {item}" for item in items]


def _render_table(headers: list[str], rows: list[list[Any]]) -> list[str]:
    lines = ["| " + " | ".join(headers) + " |", "| " + " | ".join("---" for _ in headers) + " |"]
    for row in rows:
        lines.append("| " + " | ".join(_cell(value) for value in row) + " |")
    return lines


def _render_components(components: list[dict[str, Any]], schema: dict[str, Any]) -> str:
    lines = ["# 通用组件语义目录", "", GENERATED_NOTE, ""]
    schema_version = schema["properties"]["schema_version"]["const"]
    lines.append(
        "字段范围、枚举与必填等结构约束以 `data/preset.schema.json` 为唯一来源；"
        f"当前预设 `schema_version: {schema_version}`。"
    )
    lines.extend(["", "## 组件速查", ""])
    overview_rows = [
        [
            f"`{item['component']}@{item['component_version']}`",
            item["title"],
            item["kind"],
            item["summary"],
        ]
        for item in components
    ]
    lines.extend(_render_table(["组件", "标题", "类别", "摘要"], overview_rows))
    for item in components:
        lines.extend(
            ["", f"## {item['component']}@{item['component_version']} {item['title']}", ""]
        )
        lines.append(f"- 类别：{item['kind']}")
        lines.append(f"- 摘要：{item['summary']}")
        if item.get("use_when"):
            lines.extend(["", "### 适用场景", ""])
            lines.extend(_bullets(item["use_when"]))
        if item.get("avoid_when"):
            lines.extend(["", "### 不适用场景", ""])
            lines.extend(_bullets(item["avoid_when"]))
        config = item.get("config")
        if isinstance(config, dict) and config:
            lines.extend(["", "### 配置项", ""])
            rows = []
            for field, meta in config.items():
                if isinstance(meta, dict):
                    example = meta.get("example")
                    rows.append(
                        [
                            f"`{field}`",
                            meta.get("title", ""),
                            meta.get("help", ""),
                            "见字段说明" if example is None else example,
                        ]
                    )
            lines.extend(_render_table(["字段", "标题", "说明", "示例"], rows))
        for key, heading in (("binding", "状态绑定规则"), ("action", "动作规则")):
            value = item.get(key)
            if not value:
                continue
            lines.extend(["", f"### {heading}", ""])
            if isinstance(value, str):
                lines.append(value)
            else:
                lines.extend(["```json", json.dumps(value, ensure_ascii=False, indent=2), "```"])
        examples = item.get("examples")
        if isinstance(examples, list) and examples:
            lines.extend(["", "### 完整示例", "", "```json"])
            lines.append(json.dumps(examples, ensure_ascii=False, indent=2))
            lines.append("```")
        pitfalls = item.get("pitfalls")
        if isinstance(pitfalls, list) and pitfalls:
            lines.extend(["", "### 易错点", ""])
            lines.extend(_bullets(pitfalls))
    return "\n".join(lines) + "\n"


def _render_concepts(concepts: dict[str, Any]) -> str:
    lines = ["# 预设通用概念与规则", "", GENERATED_NOTE, ""]
    lines.append(f"版本：{concepts['version']}；条目数：{len(concepts['topics'])}。")
    for topic in concepts["topics"]:
        lines.extend(["", f"## {topic['title']}（{topic['id']}）", "", topic["summary"]])
        rules = topic.get("rules")
        if isinstance(rules, list) and rules:
            lines.extend(["", "### 规则", ""])
            lines.extend(_bullets(rules))
        fields = topic.get("fields")
        if isinstance(fields, dict) and fields:
            lines.extend(["", "### 字段", ""])
            rows = []
            for field, meta in fields.items():
                if isinstance(meta, dict):
                    detail = meta.get("help", "")
                    rows.append([f"`{field}`", meta.get("title", ""), detail])
            lines.extend(_render_table(["字段", "标题", "说明"], rows))
    return "\n".join(lines) + "\n"


def _render_validation_rules(rules: dict[str, Any]) -> str:
    lines = ["# 语义校验诊断规则", "", GENERATED_NOTE, ""]
    lines.append(
        f"目录版本：{rules['version']}；对应预设 `schema_version: {rules['schema_version']}`。"
    )
    lines.append(
        "结构合法性由 `data/preset.schema.json` 唯一决定；本文件只登记语义诊断的稳定代码。"
    )
    notes = rules.get("notes")
    if isinstance(notes, list) and notes:
        lines.extend(["", "## 说明", ""])
        lines.extend(_bullets(notes))
    lines.extend(["", "## 诊断代码", ""])
    rows = [
        [
            f"`{code}`",
            detail.get("severity", ""),
            detail.get("summary", ""),
            detail.get("details", ""),
        ]
        for code, detail in rules["diagnostics"].items()
        if isinstance(detail, dict)
    ]
    lines.extend(_render_table(["代码", "级别", "摘要", "说明"], rows))
    return "\n".join(lines) + "\n"


def _render_paths(paths: dict[str, Any]) -> str:
    lines = ["# 状态路径目录", "", GENERATED_NOTE, ""]
    lines.append(
        f"状态 schema：`{paths['source_schema']}`（schema_version {paths['schema_version']}）；"
        f"路径目录版本：{paths['version']}；状态根：{', '.join(paths['state_roots'])}。"
    )
    entries = paths["paths"]
    curated = [entry for entry in entries if entry.get("curated")]
    uncurated = [entry for entry in entries if not entry.get("curated")]
    lines.append(f"共 {len(entries)} 条路径，其中 {len(curated)} 条已标注语义。")
    lines.extend(["", "## 已标注语义路径", ""])
    rows = []
    for entry in curated:
        rows.append(
            [
                f"`{entry['path']}`",
                entry.get("label", ""),
                entry.get("value_type", ""),
                entry.get("presence", ""),
                entry.get("unit", ""),
                entry.get("contexts", []),
                entry.get("recommended_components", []),
                entry.get("summary", ""),
            ]
        )
    lines.extend(
        _render_table(
            ["路径", "标签", "类型", "presence", "单位", "上下文", "推荐组件", "说明"],
            rows,
        )
    )
    details = [entry for entry in curated if entry.get("enum_meanings") or entry.get("notes")]
    if details:
        lines.extend(["", "## 枚举含义与注意事项", ""])
        for entry in details:
            lines.append(f"### `{entry['path']}`")
            enum_meanings = entry.get("enum_meanings")
            if isinstance(enum_meanings, dict) and enum_meanings:
                lines.extend(["", "枚举含义：", ""])
                for key, meaning in enum_meanings.items():
                    lines.append(f"- `{key}`：{meaning}")
            notes = entry.get("notes")
            if isinstance(notes, list) and notes:
                lines.extend(["", "注意事项：", ""])
                lines.extend(_bullets(notes))
            lines.append("")
    lines.extend(["", "## 未标注语义路径", ""])
    for entry in uncurated:
        lines.append(
            f"- `{entry['path']}`（{entry.get('value_type', '')}，{entry.get('presence', '')}）"
        )
    return "\n".join(lines) + "\n"


def _render_actions(actions: dict[str, Any]) -> str:
    lines = ["# 常用动作静态参考", "", GENERATED_NOTE, ""]
    lines.append(f"目录版本：{actions['version']}；动作条目数：{len(actions['actions'])}。")
    notes = actions.get("notes")
    if isinstance(notes, list) and notes:
        lines.extend(["", "## 说明", ""])
        lines.extend(_bullets(notes))
    lines.extend(["", "## 动作列表", ""])
    rows = [
        [
            f"`{entry['action_name']}`",
            entry.get("category", ""),
            entry.get("label", ""),
            entry.get("summary", ""),
            ", ".join(f"`{path}`" for path in entry.get("related_paths", [])),
        ]
        for entry in actions["actions"]
    ]
    lines.extend(_render_table(["动作名", "分类", "标签", "说明", "常见关联状态路径"], rows))
    return "\n".join(lines) + "\n"


def _render_ui_pack_sections(sections: list[dict[str, Any]]) -> list[str]:
    lines: list[str] = []
    for section in sections:
        lines.extend(["", f"### {section['title']}（{section['id']}）", "", section["summary"]])
        rules = section.get("rules")
        if isinstance(rules, list) and rules:
            lines.extend(["", "规则：", ""])
            lines.extend(_bullets(rules))
        steps = section.get("steps")
        if isinstance(steps, list) and steps:
            lines.extend(["", "步骤：", ""])
            for index, step in enumerate(steps, start=1):
                lines.append(f"{index}. {step}")
        commands = section.get("commands")
        if isinstance(commands, list) and commands:
            lines.extend(["", "命令：", ""])
            for command in commands:
                if isinstance(command, dict):
                    lines.append(f"- `{command.get('command', '')}`：{command.get('summary', '')}")
        notes = section.get("notes")
        if isinstance(notes, list) and notes:
            lines.extend(["", "注意：", ""])
            lines.extend(_bullets(notes))
    return lines


def _render_recommendation_block(title: str, data: dict[str, Any]) -> list[str]:
    lines = ["", f"### {title}"]
    if data.get("summary"):
        lines.extend(["", str(data["summary"])])
    items = data.get("items")
    tiers = data.get("tiers")
    if isinstance(items, list) and items and isinstance(items[0], dict):
        keys: list[str] = []
        for item in items:
            for key in item:
                if key not in keys:
                    keys.append(key)
        rows = [[item.get(key, "") for key in keys] for item in items if isinstance(item, dict)]
        lines.extend(["", *_render_table(keys, rows)])
    elif isinstance(items, dict) and items and isinstance(next(iter(items.values())), dict):
        keys = []
        for item in items.values():
            for key in item:
                if key not in keys:
                    keys.append(key)
        rows = [[tier, *[item.get(key, "") for key in keys]] for tier, item in items.items()]
        lines.extend(["", *_render_table(["档位", *keys], rows)])
    elif isinstance(tiers, dict) and tiers and isinstance(next(iter(tiers.values())), dict):
        keys = []
        for item in tiers.values():
            for key in item:
                if key not in keys:
                    keys.append(key)
        rows = [[tier, *[item.get(key, "") for key in keys]] for tier, item in tiers.items()]
        lines.extend(["", *_render_table(["档位", *keys], rows)])
    else:
        scalar_rows = [
            [key, value]
            for key, value in data.items()
            if key != "summary" and not isinstance(value, (dict, list))
        ]
        if scalar_rows:
            lines.extend(["", *_render_table(["项", "建议"], scalar_rows)])
    return lines


def _render_ui_packs(
    intro: dict[str, Any],
    usage: dict[str, Any],
    development: dict[str, Any],
    recommendations: dict[str, Any],
) -> str:
    lines = ["# 组件外观包（UI 包）", "", GENERATED_NOTE, ""]
    lines.append(
        "外观包只替换 17 个通用组件 `@1` 的渲染外观，不改变预设 JSON、组件配置、绑定与动作语义；"
        "完整契约见仓库 `docs/CONTRACT_UI_PACKS.md`，本节只做知识库说明整理。"
    )
    lines.extend(["", "## 机制简介", "", f"**{intro['title']}**：{intro['summary']}"])
    for topic in intro.get("topics", []):
        if not isinstance(topic, dict):
            continue
        lines.extend(["", f"### {topic.get('title', '')}（{topic.get('id', '')}）", ""])
        lines.append(str(topic.get("summary", "")))
        rules = topic.get("rules")
        if isinstance(rules, list) and rules:
            lines.extend(["", *_bullets(rules)])
    lines.extend(["", "## 使用指南", "", f"**{usage['title']}**：{usage['summary']}"])
    lines.extend(_render_ui_pack_sections(usage.get("sections", [])))
    lines.extend(
        ["", "## 开发与打包指南", "", f"**{development['title']}**：{development['summary']}"]
    )
    lines.extend(_render_ui_pack_sections(development.get("sections", [])))
    lines.extend(
        [
            "",
            "## 字号与排版推荐",
            "",
            f"**{recommendations['title']}**：{recommendations['summary']}",
        ]
    )
    if recommendations.get("disclaimer"):
        lines.extend(["", f"> 注意：{recommendations['disclaimer']}"])
    block_titles = {
        "display_tiers": "显示组件档位",
        "title_tiers": "title 档位",
        "value_tiers": "value 档位",
        "lamp_tiers": "lamp 档位",
        "text_tiers": "text 档位",
        "button_tiers": "输入组件横向档位",
        "button_vertical_tiers": "输入组件纵向档位",
        "button_layout_guidelines": "按钮排版经验值",
        "progress_guidelines": "进度条经验值",
    }
    for key, title in block_titles.items():
        block = recommendations.get(key)
        if isinstance(block, dict):
            lines.extend(_render_recommendation_block(title, block))
    guidelines = recommendations.get("typography_guidelines")
    if isinstance(guidelines, list) and guidelines:
        lines.extend(["", "### 排版通用建议", ""])
        lines.extend(_bullets(guidelines))
    return "\n".join(lines) + "\n"


def _render_entry(entry: dict[str, Any]) -> str:
    lines = [f"# {entry['title']}", "", GENERATED_NOTE, "", entry["summary"], ""]
    lines.extend(["## 边界与安全约束", ""])
    lines.extend(_bullets(entry["boundary"]))
    lines.extend(["", "## 阅读顺序", ""])
    rows = [
        [f"`{item['path']}`", item.get("title", ""), item.get("summary", "")]
        for item in entry["reading_order"]
    ]
    lines.extend(_render_table(["文件", "标题", "说明"], rows))
    checker = entry["checker"]
    lines.extend(["", "## 随包校验器", ""])
    lines.append(f"可执行文件：`{checker['binary']}`。用法：")
    lines.append("")
    lines.extend(["```text", *checker["usage"], "```"])
    lines.extend(["", "退出码：", ""])
    rows = [[str(item["code"]), item.get("meaning", "")] for item in checker.get("exit_codes", [])]
    lines.extend(_render_table(["退出码", "含义"], rows))
    notes = checker.get("notes")
    if isinstance(notes, list) and notes:
        lines.extend(["", "说明：", ""])
        lines.extend(_bullets(notes))
    data_notes = entry.get("data_notes")
    if isinstance(data_notes, list) and data_notes:
        lines.extend(["", "## 数据文件说明", ""])
        lines.extend(_bullets(data_notes))
    return "\n".join(lines) + "\n"


def build_outputs() -> dict[str, bytes]:
    schema = _require_dict(_read_json(PRESET_SCHEMA_PATH), "preset.schema.json")
    _require_dict(_read_json(DEFAULTS_PATH), "defaults.json")
    fixture = _require_dict(_read_json(FIXTURE_PATH), "preset-validation-cases.json")
    concepts = _require_dict(_read_json(CATALOG_PRESETS / "concepts.json"), "concepts.json")
    rules = _require_dict(_read_json(CATALOG_PRESETS / "validation-rules.json"), "rules")
    paths = _require_dict(_read_json(CATALOG_PATHS), "paths.json")
    actions = _require_dict(_read_json(CATALOG_ACTIONS), "actions.json")
    entry = _require_dict(_read_json(CATALOG_AGENT), "entry.json")
    ui_packs: dict[str, dict[str, Any]] = {}
    for name in ("intro", "usage", "development", "recommendations"):
        ui_packs[name] = _require_dict(_read_json(CATALOG_UI_PACKS / f"{name}.json"), name)

    component_paths = sorted(CATALOG_COMPONENTS.glob("*.json"))
    if not component_paths:
        raise ExportError("缺少组件语义目录")
    components = [_require_dict(_read_json(path), path.name) for path in component_paths]
    components.sort(key=lambda item: (item.get("kind", ""), str(item.get("component", ""))))
    order = {name: index for index, name in enumerate(COMPONENT_ORDER)}
    components.sort(key=lambda item: order.get(str(item.get("component")), len(order)))
    component_names = [str(item.get("component")) for item in components]
    if len(set(component_names)) != len(component_names):
        raise ExportError("组件语义目录存在重复组件")

    preset_schema_version = schema["properties"]["schema_version"]["const"]
    if fixture.get("schema_version") != preset_schema_version:
        raise ExportError("共享测试向量与预设 schema 版本不一致")
    ui_versions = {(item.get("version"), item.get("api_version")) for item in ui_packs.values()}
    if len(ui_versions) != 1:
        raise ExportError("外观包语义目录四个文件的 version/api_version 不一致")
    ui_catalog_version, ui_api_version = next(iter(ui_versions))

    manifest = {
        "name": "sc-remote-agent-knowledge-base",
        "manifest_version": 1,
        "product_version": _read_product_version(),
        "preset_schema_version": preset_schema_version,
        "state_schema_version": paths.get("schema_version"),
        "paths_catalog_version": paths.get("version"),
        "actions_catalog_version": actions.get("version"),
        "ui_packs_api_version": ui_api_version,
        "ui_packs_catalog_version": ui_catalog_version,
        "validation_cases_version": fixture.get("version"),
        "agent_catalog_version": entry.get("version"),
        "commit": _git_commit(),
    }

    outputs: dict[str, bytes] = {}
    outputs["manifest.json"] = _json_text(manifest).encode("utf-8")
    outputs["AGENTS.md"] = _render_entry(entry).encode("utf-8")
    outputs["reference/components.md"] = _render_components(components, schema).encode("utf-8")
    outputs["reference/concepts.md"] = _render_concepts(concepts).encode("utf-8")
    outputs["reference/validation-rules.md"] = _render_validation_rules(rules).encode("utf-8")
    outputs["reference/paths.md"] = _render_paths(paths).encode("utf-8")
    outputs["reference/actions.md"] = _render_actions(actions).encode("utf-8")
    outputs["reference/ui-packs.md"] = _render_ui_packs(
        ui_packs["intro"],
        ui_packs["usage"],
        ui_packs["development"],
        ui_packs["recommendations"],
    ).encode("utf-8")

    data_copies = {
        PRESET_SCHEMA_PATH: "data/preset.schema.json",
        DEFAULTS_PATH: "data/defaults.json",
        FIXTURE_PATH: "data/preset-validation-cases.json",
        CATALOG_PRESETS / "concepts.json": "data/catalog/presets/v1/concepts.json",
        CATALOG_PRESETS / "validation-rules.json": "data/catalog/presets/v1/validation-rules.json",
        CATALOG_PATHS: "data/catalog/paths/v1/paths.json",
        CATALOG_ACTIONS: "data/catalog/actions/v1/actions.json",
    }
    for path in component_paths:
        data_copies[path] = f"data/catalog/presets/v1/components/{path.name}"
    for name in ("intro", "usage", "development", "recommendations"):
        source = CATALOG_UI_PACKS / f"{name}.json"
        data_copies[source] = f"data/catalog/ui-packs/v1/{name}.json"
    for source, relative in data_copies.items():
        if not source.is_file():
            raise ExportError(f"缺少输入文件：{source.relative_to(ROOT)}")
        outputs[relative] = source.read_bytes()
    return outputs


def write_outputs(outputs: dict[str, bytes], out_dir: Path) -> None:
    if out_dir.exists():
        shutil.rmtree(out_dir)
    for relative, content in sorted(outputs.items()):
        target = out_dir / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)


def _compare_outputs(outputs: dict[str, bytes], out_dir: Path) -> list[str]:
    problems: list[str] = []
    if not out_dir.is_dir():
        return [f"缺少输出目录：{out_dir}"]
    expected = set(outputs)
    actual = {path.relative_to(out_dir).as_posix() for path in out_dir.rglob("*") if path.is_file()}
    for relative in sorted(expected - actual):
        problems.append(f"缺少文件：{relative}")
    for relative in sorted(actual - expected):
        problems.append(f"多余文件：{relative}")
    for relative in sorted(expected & actual):
        if (out_dir / relative).read_bytes() != outputs[relative]:
            problems.append(f"内容过期：{relative}")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="导出或检查发布版 Agent 知识库")
    parser.add_argument("--check", action="store_true", help="只检查输出目录是否与源同步")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT, help="输出目录")
    args = parser.parse_args(argv)
    try:
        outputs = build_outputs()
    except ExportError as error:
        print(f"知识库导出失败：{error}")
        return 1
    out_dir: Path = args.out
    if args.check:
        with tempfile.TemporaryDirectory(prefix="sc-remote-agent-kb-") as temp_name:
            temp_dir = Path(temp_name)
            write_outputs(outputs, temp_dir)
            problems = _compare_outputs(outputs, out_dir)
            fresh = _compare_outputs(outputs, temp_dir)
            if fresh:
                raise ExportError("导出结果不确定：" + "; ".join(fresh))
        if problems:
            print("Agent 知识库与源不同步：")
            for problem in problems[:20]:
                print(f"- {problem}")
            if len(problems) > 20:
                print(f"- …共 {len(problems)} 项差异")
            return 1
        print(f"Agent 知识库最新：{out_dir}")
        return 0
    write_outputs(outputs, out_dir)
    print(f"已生成 Agent 知识库：{out_dir}（{len(outputs)} 个文件）")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
