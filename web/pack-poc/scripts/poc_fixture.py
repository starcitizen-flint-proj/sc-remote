"""P0 原型夹具：清单校验、参数回退、修订号与快照生成（仅测试使用）。"""

from __future__ import annotations

import hashlib
import json
import math
import re
import shutil
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator
from poc_svg import validate_svg_text

HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
ID_PATTERN = re.compile(r"^[a-z][a-z0-9-]{0,63}$")
SEMVER = re.compile(
    r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$"
)

SettingValue = bool | int | float | str

PACK_BUDGETS: dict[str, int] = {
    "entry_bytes": 256 * 1024,
    "style_bytes": 128 * 1024,
    "asset_bytes": 512 * 1024,
    "total_bytes": 2 * 1024 * 1024,
    "asset_count": 64,
}


def pack_root() -> Path:
    return Path(__file__).resolve().parents[1]


def load_manifest_schema() -> dict[str, Any]:
    path = pack_root() / "manifest.schema.json"
    raw: Any = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(raw, dict):
        raise ValueError("manifest schema 顶层必须是对象")
    return raw


def validate_manifest(manifest: Any, schema: dict[str, Any] | None = None) -> list[str]:
    validator = Draft202012Validator(schema if schema is not None else load_manifest_schema())
    errors = sorted(validator.iter_errors(manifest), key=lambda err: list(err.path))
    messages: list[str] = []
    for error in errors:
        location = ".".join(str(part) for part in error.absolute_path) or "$"
        messages.append(f"{location}: {error.message}")
    if not errors and isinstance(manifest, dict):
        settings = manifest.get("settings")
        if isinstance(settings, dict):
            for key, definition in settings.items():
                if not isinstance(definition, dict):
                    continue
                kind = definition.get("type")
                default = definition.get("default")
                if kind == "number":
                    low = definition.get("min")
                    high = definition.get("max")
                    if isinstance(low, (int, float)) and isinstance(high, (int, float)):
                        if low > high:
                            messages.append(f"settings.{key}: min 大于 max")
                        if isinstance(default, (int, float)) and not (low <= default <= high):
                            messages.append(f"settings.{key}: default 超出 min/max")
                elif kind == "enum":
                    values = definition.get("values")
                    if isinstance(values, list) and default not in values:
                        messages.append(f"settings.{key}: default 不在 values 中")
    return messages


def default_settings(manifest: dict[str, Any]) -> dict[str, SettingValue]:
    settings = manifest.get("settings")
    if not isinstance(settings, dict):
        return {}
    values: dict[str, SettingValue] = {}
    for key, definition in settings.items():
        if isinstance(definition, dict) and "default" in definition:
            values[key] = definition["default"]
    return values


def _validate_setting_value(definition: dict[str, Any], value: Any) -> str | None:
    kind = definition.get("type")
    if kind == "boolean":
        return None if isinstance(value, bool) else "not_boolean"
    if kind == "number":
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            return "not_number"
        if not math.isfinite(float(value)):
            return "not_finite"
        low = definition.get("min")
        high = definition.get("max")
        if isinstance(low, (int, float)) and value < low:
            return "below_min"
        if isinstance(high, (int, float)) and value > high:
            return "above_max"
        return None
    if kind == "enum":
        values = definition.get("values")
        if not isinstance(value, str) or not isinstance(values, list) or value not in values:
            return "not_in_enum"
        return None
    if kind == "color":
        if not isinstance(value, str) or HEX_COLOR.fullmatch(value) is None:
            return "invalid_color"
        return None
    return "unknown_type"


def resolve_settings(
    manifest: dict[str, Any], override_text: str | None
) -> tuple[dict[str, SettingValue], list[str]]:
    values = default_settings(manifest)
    if override_text is None:
        return values, []
    try:
        parsed: Any = json.loads(override_text)
    except json.JSONDecodeError:
        return values, ["settings.invalid_json"]
    if not isinstance(parsed, dict):
        return values, ["settings.not_object"]

    defs = manifest.get("settings")
    definitions = defs if isinstance(defs, dict) else {}
    warnings: list[str] = []
    for key in sorted(parsed):
        if key not in definitions:
            warnings.append(f"settings.{key}.unknown")
    for key, definition in definitions.items():
        if key not in parsed or not isinstance(definition, dict):
            continue
        reason = _validate_setting_value(definition, parsed[key])
        if reason is None:
            values[key] = parsed[key]
        else:
            warnings.append(f"settings.{key}.{reason}")
    return values, warnings


def compute_revision(
    manifest: dict[str, Any],
    files: dict[str, bytes],
    settings_values: dict[str, SettingValue],
) -> str:
    payload = {
        "manifest": manifest,
        "settings": settings_values,
        "files": {
            path: hashlib.sha256(content).hexdigest() for path, content in sorted(files.items())
        },
    }
    canonical = json.dumps(
        payload, ensure_ascii=False, sort_keys=True, separators=(",", ":")
    ).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()[:12]


def declared_files(manifest: dict[str, Any]) -> list[str]:
    files = [str(manifest["entry"])]
    files.extend(str(item) for item in manifest.get("styles", []))
    files.extend(str(item) for item in manifest.get("assets", []))
    return files


def read_manifest_files(
    manifest: dict[str, Any], pack_dir: Path, *, allow_missing: bool = False
) -> tuple[dict[str, bytes], list[str]]:
    issues: list[str] = []
    files: dict[str, bytes] = {}
    root = pack_dir.resolve()
    for relative in declared_files(manifest):
        if relative.startswith("/") or "\\" in relative or ".." in Path(relative).parts:
            issues.append(f"非法文件路径：{relative}")
            continue
        target = (pack_dir / relative).resolve()
        if not target.is_relative_to(root):
            issues.append(f"路径越界：{relative}")
            continue
        if target.is_symlink():
            issues.append(f"不允许符号链接：{relative}")
            continue
        if not target.is_file():
            issues.append(f"声明文件缺失：{relative}")
            continue
        content = target.read_bytes()
        if relative.lower().endswith(".svg"):
            try:
                svg_text = content.decode("utf-8")
            except UnicodeDecodeError:
                issues.append(f"SVG 不是 UTF-8 文本：{relative}")
            else:
                issues.extend(f"{relative}: {item}" for item in validate_svg_text(svg_text))
        files[relative] = content
    return files, issues


def budget_issues(manifest: dict[str, Any], files: dict[str, bytes]) -> list[str]:
    issues: list[str] = []
    entry = str(manifest["entry"])
    styles = [str(item) for item in manifest.get("styles", [])]
    assets = [str(item) for item in manifest.get("assets", [])]
    if len(files.get(entry, b"")) > PACK_BUDGETS["entry_bytes"]:
        issues.append(f"入口超过预算：{entry}")
    for style in styles:
        if len(files.get(style, b"")) > PACK_BUDGETS["style_bytes"]:
            issues.append(f"样式超过预算：{style}")
    for asset in assets:
        if len(files.get(asset, b"")) > PACK_BUDGETS["asset_bytes"]:
            issues.append(f"单资源超过预算：{asset}")
    if len(assets) > PACK_BUDGETS["asset_count"]:
        issues.append("资源数量超过预算")
    total = sum(len(content) for content in files.values())
    if total > PACK_BUDGETS["total_bytes"]:
        issues.append("包总体积超过预算")
    return issues


def asset_url(pack_id: str, revision: str, path: str) -> str:
    return f"/api/ui-packs/{pack_id}/{revision}/assets/{path}"


def resolved_manifest(
    manifest: dict[str, Any],
    revision: str,
    settings_values: dict[str, SettingValue],
) -> dict[str, Any]:
    pack_id = str(manifest["id"])
    entry = asset_url(pack_id, revision, str(manifest["entry"]))
    styles = [asset_url(pack_id, revision, str(style)) for style in manifest.get("styles", [])]
    assets = {
        str(path): asset_url(pack_id, revision, str(path)) for path in manifest.get("assets", [])
    }
    return {
        "api_version": manifest["api_version"],
        "id": pack_id,
        "name": manifest["name"],
        "version": manifest["version"],
        "vue": manifest["vue"],
        "components": list(manifest["components"]),
        "entry": entry,
        "styles": styles,
        "assets": assets,
        "settings": settings_values,
        "revision": revision,
    }


def write_snapshot(
    generated_dir: Path,
    manifest: dict[str, Any],
    files: dict[str, bytes],
    revision: str,
    settings_values: dict[str, SettingValue],
) -> Path:
    pack_id = str(manifest["id"])
    snapshot_dir = generated_dir / "snapshots" / pack_id / revision
    if snapshot_dir.exists():
        shutil.rmtree(snapshot_dir)
    for relative, content in files.items():
        target = snapshot_dir / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
    snapshot_dir.mkdir(parents=True, exist_ok=True)
    response = resolved_manifest(manifest, revision, settings_values)
    (snapshot_dir / "manifest.json").write_text(
        json.dumps(response, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return snapshot_dir


def build_fixtures(web_root: Path) -> dict[str, Any]:
    here = pack_root()
    dist_pack = here / "dist" / "packs" / "poc-pack"
    manifest_path = dist_pack / "manifest.json"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"请先构建原型包：{manifest_path}")
    pack_manifest: Any = json.loads(manifest_path.read_text(encoding="utf-8"))
    schema = load_manifest_schema()
    errors = validate_manifest(pack_manifest, schema)
    if errors:
        raise ValueError("原型包清单无效：" + "; ".join(errors))
    assert isinstance(pack_manifest, dict)
    files, file_issues = read_manifest_files(pack_manifest, dist_pack)
    if file_issues:
        raise ValueError("原型包文件不完整：" + "; ".join(file_issues))
    budget = budget_issues(pack_manifest, files)
    if budget:
        raise ValueError("原型包超出预算：" + "; ".join(budget))

    generated_dir = here / ".generated"
    if generated_dir.exists():
        shutil.rmtree(generated_dir)
    generated_dir.mkdir(parents=True)

    settings_dir = here / "fixtures" / "settings"
    scenario_sources: dict[str, str | None] = {
        "default": None,
        "valid": "valid.json",
        "invalid": "invalid.json",
        "malformed": "malformed.json",
    }
    scenarios: dict[str, dict[str, Any]] = {}
    report_scenarios: dict[str, dict[str, Any]] = {}
    for name, filename in scenario_sources.items():
        override_text = (
            None if filename is None else (settings_dir / filename).read_text(encoding="utf-8")
        )
        values, warnings = resolve_settings(pack_manifest, override_text)
        revision = compute_revision(pack_manifest, files, values)
        write_snapshot(generated_dir, pack_manifest, files, revision, values)
        scenarios[name] = {
            "id": pack_manifest["id"],
            "revision": revision,
            "warnings": warnings,
        }
        report_scenarios[name] = {
            "id": pack_manifest["id"],
            "revision": revision,
            "settings": values,
            "warnings": warnings,
        }

    faults: dict[str, dict[str, Any]] = {}
    report_faults: dict[str, dict[str, Any]] = {}
    faults_dir = here / "fixtures" / "faults"
    if faults_dir.is_dir():
        for fault_dir in sorted(path for path in faults_dir.iterdir() if path.is_dir()):
            fault_manifest_path = fault_dir / "manifest.json"
            if not fault_manifest_path.is_file():
                continue
            manifest_raw: Any = json.loads(fault_manifest_path.read_text(encoding="utf-8"))
            fault_errors = validate_manifest(manifest_raw, schema)
            if fault_errors:
                raise ValueError(f"故障夹具 {fault_dir.name} 清单无效：" + "; ".join(fault_errors))
            assert isinstance(manifest_raw, dict)
            fault_files, fault_issues = read_manifest_files(
                manifest_raw, fault_dir, allow_missing=True
            )
            fault_values, _ = resolve_settings(manifest_raw, None)
            revision = compute_revision(manifest_raw, fault_files, fault_values)
            write_snapshot(generated_dir, manifest_raw, fault_files, revision, fault_values)
            faults[fault_dir.name] = {
                "id": manifest_raw["id"],
                "revision": revision,
                "issues": fault_issues,
            }
            report_faults[fault_dir.name] = {
                "id": manifest_raw["id"],
                "revision": revision,
                "issues": fault_issues,
            }

    index = {"scenarios": scenarios, "faults": faults}
    (generated_dir / "index.json").write_text(
        json.dumps(index, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    report = {
        "generated": {
            "scenarios": report_scenarios,
            "faults": report_faults,
        }
    }
    reports_dir = here / "reports"
    reports_dir.mkdir(exist_ok=True)
    (reports_dir / "fixture-report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    return report
