"""从 v2 规范化状态 schema 生成独立的状态路径目录。

用法：
    uv run python tools/gen_path_catalog.py          # 生成 paths.json
    uv run python tools/gen_path_catalog.py --check  # 只校验产物是否最新

结构信息（路径、类型、presence）从 `contracts/v2/messages.schema.json` 派生；
中文标签、单位、含义等语义来自 `catalog/paths/v1/curated/*.json` 人工覆盖层。
覆盖层中出现不存在于状态树的路径、非法字段或未知组件/上下文时直接报错。
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "contracts" / "v2" / "messages.schema.json"
CURATED_DIR = ROOT / "catalog" / "paths" / "v1" / "curated"
OUTPUT_PATH = ROOT / "catalog" / "paths" / "v1" / "paths.json"
COMPONENT_DIR = ROOT / "catalog" / "presets" / "v1" / "components"

STATE_ROOTS = ("game", "vehicle", "actor", "weapons", "turret", "force_feedback")
CONTEXT_IDS = {
    "menu_loading",
    "turret",
    "quantum_travel",
    "mining",
    "salvage",
    "ship_combat",
    "ship_flight",
    "on_foot",
}
CURATED_KEYS = {
    "label",
    "summary",
    "unit",
    "enum_meanings",
    "recommended_components",
    "contexts",
    "notes",
}


class CatalogError(Exception):
    """路径目录构建失败。"""


def resolve_ref(node: dict[str, Any], defs: dict[str, Any]) -> dict[str, Any]:
    current = node
    seen: set[str] = set()
    while "$ref" in current:
        name = str(current["$ref"]).removeprefix("#/$defs/")
        if name in seen:
            raise CatalogError(f"schema 引用循环：{name}")
        seen.add(name)
        target = defs.get(name)
        if target is None:
            raise CatalogError(f"schema 缺少定义：{name}")
        current = target
    return current


def classify(node: dict[str, Any], defs: dict[str, Any]) -> str:
    """把 schema 节点归一为路径目录使用的值类型。"""
    resolved = resolve_ref(node, defs)
    if "oneOf" in resolved and "properties" not in resolved:
        variants = resolved["oneOf"]
        if any(isinstance(v, dict) and v.get("type") == "string" for v in variants):
            return "enum"
        return "unknown"
    if "properties" in resolved:
        return "object"
    node_type = resolved.get("type")
    if node_type == "array":
        return "array"
    if node_type == "object":
        return "map"
    if node_type == "number":
        return "number"
    if node_type == "integer":
        return "integer"
    if node_type == "boolean":
        return "boolean"
    if node_type == "string":
        fmt = resolved.get("format")
        if fmt in {"int64-decimal", "uint64-decimal"}:
            return "integer-string"
        if fmt == "date-time":
            return "timestamp"
        return "string"
    return "unknown"


def derive_paths(schema: dict[str, Any]) -> dict[str, dict[str, str]]:
    defs = schema["$defs"]
    state = defs["normalizedState"]
    required_roots = set(state.get("required", []))
    derived: dict[str, dict[str, str]] = {}

    def walk(node: dict[str, Any], path: str, presence: str) -> None:
        resolved = resolve_ref(node, defs)
        properties = resolved.get("properties")
        if isinstance(properties, dict) and properties:
            required = set(resolved.get("required", []))
            for key, child in properties.items():
                walk(
                    child,
                    f"{path}.{key}",
                    "always" if key in required else "optional",
                )
            return
        derived[path] = {"value_type": classify(node, defs), "presence": presence}

    for root in STATE_ROOTS:
        node = state["properties"][root]
        presence = "always" if root in required_roots else "optional"
        # 顶层状态域整体出现/清除，但其内部字段 presence 由内部 required 决定。
        walk(node, root, presence)
    return derived


def load_component_ids() -> set[str]:
    ids: set[str] = set()
    for path in sorted(COMPONENT_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        component = data.get("component")
        if isinstance(component, str):
            ids.add(component)
    if not ids:
        raise CatalogError("未找到组件语义目录")
    return ids


def load_curated(
    derived: dict[str, dict[str, str]],
    component_ids: set[str],
) -> dict[str, dict[str, Any]]:
    curated: dict[str, dict[str, Any]] = {}
    if not CURATED_DIR.is_dir():
        raise CatalogError(f"缺少覆盖层目录：{CURATED_DIR.relative_to(ROOT)}")
    for file in sorted(CURATED_DIR.glob("*.json")):
        raw = json.loads(file.read_text(encoding="utf-8"))
        entries = raw.get("paths")
        if not isinstance(entries, dict):
            raise CatalogError(f"{file.name}: 缺少 paths 对象")
        for path, entry in entries.items():
            where = f"{file.name}:{path}"
            if not isinstance(entry, dict):
                raise CatalogError(f"{where}: 条目必须是对象")
            if path not in derived:
                raise CatalogError(f"{where}: 路径不存在于 v2 状态 schema")
            if path in curated:
                raise CatalogError(f"{where}: 路径重复定义")
            extra = set(entry) - CURATED_KEYS
            if extra:
                raise CatalogError(f"{where}: 未知字段 {sorted(extra)}")
            for key in ("label", "summary"):
                value = entry.get(key)
                if not isinstance(value, str) or not value.strip():
                    raise CatalogError(f"{where}: 缺少非空 {key}")
            if "unit" in entry and not isinstance(entry["unit"], str):
                raise CatalogError(f"{where}: unit 必须是字符串")
            if "notes" in entry:
                notes = entry["notes"]
                if not isinstance(notes, list) or not all(
                    isinstance(item, str) and item.strip() for item in notes
                ):
                    raise CatalogError(f"{where}: notes 必须是非空字符串数组")
            if "contexts" in entry:
                contexts = entry["contexts"]
                if not isinstance(contexts, list) or not contexts:
                    raise CatalogError(f"{where}: contexts 必须是非空数组")
                unknown = set(contexts) - CONTEXT_IDS
                if unknown:
                    raise CatalogError(f"{where}: 未知上下文 {sorted(unknown)}")
            if "recommended_components" in entry:
                components = entry["recommended_components"]
                if not isinstance(components, list) or not components:
                    raise CatalogError(f"{where}: recommended_components 必须是非空数组")
                unknown = set(components) - component_ids
                if unknown:
                    raise CatalogError(f"{where}: 未知组件 {sorted(unknown)}")
            if "enum_meanings" in entry:
                meanings = entry["enum_meanings"]
                if not isinstance(meanings, dict) or not all(
                    isinstance(key, str) and isinstance(value, str) and value.strip()
                    for key, value in meanings.items()
                ):
                    raise CatalogError(f"{where}: enum_meanings 必须是字符串映射")
            curated[path] = entry
    return curated


def build_catalog() -> dict[str, Any]:
    schema = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    derived = derive_paths(schema)
    curated = load_curated(derived, load_component_ids())
    paths: list[dict[str, Any]] = []
    for path in sorted(derived):
        item: dict[str, Any] = {"path": path, **derived[path]}
        overlay = curated.get(path)
        if overlay is not None:
            for key in (
                "label",
                "summary",
                "unit",
                "enum_meanings",
                "recommended_components",
                "contexts",
                "notes",
            ):
                if key in overlay:
                    item[key] = overlay[key]
        item["curated"] = overlay is not None
        paths.append(item)
    return {
        "version": 1,
        "source_schema": "contracts/v2/messages.schema.json",
        "schema_version": 2,
        "state_roots": list(STATE_ROOTS),
        "paths": paths,
    }


def serialize(catalog: dict[str, Any]) -> str:
    return json.dumps(catalog, ensure_ascii=False, indent=2) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="生成或检查状态路径目录")
    parser.add_argument("--check", action="store_true", help="只检查产物是否与源一致")
    args = parser.parse_args()
    try:
        catalog = build_catalog()
    except CatalogError as error:
        print(f"路径目录构建失败：{error}")
        return 1
    text = serialize(catalog)
    total = len(catalog["paths"])
    curated = sum(1 for item in catalog["paths"] if item["curated"])
    if args.check:
        if not OUTPUT_PATH.is_file():
            print(f"缺少生成产物：{OUTPUT_PATH.relative_to(ROOT)}")
            return 1
        current = OUTPUT_PATH.read_text(encoding="utf-8")
        if current != text:
            print("状态路径目录已过期，请运行 `uv run python tools/gen_path_catalog.py` 重新生成")
            return 1
        print(f"状态路径目录最新：{curated}/{total} 条已标注语义")
        return 0
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(text, encoding="utf-8")
    print(f"已生成 {OUTPUT_PATH.relative_to(ROOT)}：{curated}/{total} 条已标注语义")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
