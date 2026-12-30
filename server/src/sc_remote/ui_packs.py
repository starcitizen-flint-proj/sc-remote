"""组件外观包目录扫描、参数合并、快照与只读响应。"""

from __future__ import annotations

import hashlib
import json
import math
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

from .paths import (
    default_ui_pack_settings_dir,
    default_user_ui_packs_dir,
    ui_pack_schema_path,
)
from .ui_pack_svg import validate_svg_text

SettingValue = bool | int | float | str

ID_PATTERN = re.compile(r"^[a-z][a-z0-9-]{0,63}$")
SETTING_KEY_PATTERN = re.compile(r"^[a-z][A-Za-z0-9]*$")
HEX_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")

ALLOWED_ASSET_SUFFIXES = frozenset({".png", ".webp", ".woff2", ".svg"})

MIME_TYPES: dict[str, str] = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
    ".json": "application/json; charset=utf-8",
}

PACK_BUDGETS: dict[str, int] = {
    "manifest_bytes": 64 * 1024,
    "entry_bytes": 256 * 1024,
    "style_bytes": 128 * 1024,
    "asset_bytes": 512 * 1024,
    "total_bytes": 2 * 1024 * 1024,
    "asset_count": 64,
}
SETTINGS_OVERRIDE_MAX_BYTES = 128 * 1024

DEFAULT_PACK_SELECTION = "builtin:default"


class UiPackCatalogError(ValueError):
    """内置包清单 schema 无法加载。"""


@dataclass(frozen=True)
class UiPackSkipped:
    name: str
    reason: str


@dataclass(frozen=True)
class UiPack:
    manifest: dict[str, Any]
    pack_id: str
    name: str
    version: str
    api_version: int
    vue: str
    components: tuple[str, ...]
    revision: str
    settings: dict[str, SettingValue]
    settings_warnings: tuple[str, ...]
    files: dict[str, bytes]

    def _asset_url(self, relative: str) -> str:
        return f"/api/ui-packs/{self.pack_id}/{self.revision}/assets/{relative}"

    def catalog_entry(self) -> dict[str, Any]:
        return {
            "source": "external",
            "id": self.pack_id,
            "name": self.name,
            "version": self.version,
            "api_version": self.api_version,
            "vue": self.vue,
            "components": list(self.components),
            "revision": self.revision,
        }

    def manifest_payload(self) -> dict[str, Any]:
        assets = self.manifest.get("assets", [])
        return {
            "api_version": self.api_version,
            "id": self.pack_id,
            "name": self.name,
            "version": self.version,
            "vue": self.vue,
            "components": list(self.components),
            "entry": self._asset_url(str(self.manifest["entry"])),
            "styles": [self._asset_url(str(style)) for style in self.manifest.get("styles", [])],
            "assets": {str(path): self._asset_url(str(path)) for path in assets},
            "settings": dict(self.settings),
            "revision": self.revision,
        }

    def asset(self, relative: str) -> tuple[bytes, str] | None:
        content = self.files.get(relative)
        if content is None:
            return None
        suffix = Path(relative).suffix.lower()
        mime = MIME_TYPES.get(suffix)
        if mime is None:
            return None
        return content, mime


@dataclass(frozen=True)
class UiPackCatalog:
    packs: tuple[UiPack, ...]
    skipped: tuple[UiPackSkipped, ...]

    def get(self, pack_id: str, revision: str) -> UiPack | None:
        for pack in self.packs:
            if pack.pack_id == pack_id and pack.revision == revision:
                return pack
        return None

    def warnings(self) -> list[tuple[str, str]]:
        result: list[tuple[str, str]] = []
        for pack in self.packs:
            for warning in pack.settings_warnings:
                result.append((pack.pack_id, warning))
        return result

    def as_dict(self) -> dict[str, Any]:
        return {
            "default": DEFAULT_PACK_SELECTION,
            "packs": [pack.catalog_entry() for pack in self.packs],
        }


@lru_cache(maxsize=1)
def _load_schema() -> dict[str, Any]:
    path = ui_pack_schema_path()
    try:
        raw: Any = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise UiPackCatalogError(f"无法读取外观包清单 schema：{path.name}") from exc
    if not isinstance(raw, dict):
        raise UiPackCatalogError("外观包清单 schema 顶层必须是对象")
    try:
        Draft202012Validator.check_schema(raw)
    except Exception as exc:
        raise UiPackCatalogError("外观包清单 schema 不合法") from exc
    return raw


def _safe_relative(relative: str) -> bool:
    if not relative or relative.startswith("/") or "\\" in relative:
        return False
    parts = relative.split("/")
    return all(part not in ("", ".", "..") for part in parts)


def _read_declared_file(pack_dir: Path, relative: str) -> tuple[bytes | None, str | None]:
    if not _safe_relative(relative):
        return None, "invalid_file_path"
    current = pack_dir
    for part in relative.split("/"):
        current = current / part
        if current.is_symlink():
            return None, "symlink_not_allowed"
    try:
        target = current.resolve(strict=True)
    except OSError:
        return None, "missing_file"
    if not target.is_relative_to(pack_dir.resolve()):
        return None, "path_escape"
    if not target.is_file():
        return None, "not_regular_file"
    return target.read_bytes(), None


def _validate_setting_defaults(manifest: dict[str, Any]) -> str | None:
    settings = manifest.get("settings")
    if not isinstance(settings, dict):
        return None
    for key, definition in settings.items():
        if not isinstance(key, str) or SETTING_KEY_PATTERN.fullmatch(key) is None:
            return "invalid_settings_definition"
        if not isinstance(definition, dict):
            return "invalid_settings_definition"
        kind = definition.get("type")
        default = definition.get("default")
        if kind == "number":
            low = definition.get("min")
            high = definition.get("max")
            if not isinstance(low, (int, float)) or not isinstance(high, (int, float)):
                return "invalid_settings_definition"
            if low > high:
                return "invalid_settings_definition"
            if not isinstance(default, (int, float)) or isinstance(default, bool):
                return "invalid_settings_definition"
            if not math.isfinite(float(default)) or not (low <= default <= high):
                return "settings_default_out_of_range"
        elif kind == "enum":
            values = definition.get("values")
            if not isinstance(values, list) or default not in values:
                return "settings_default_out_of_range"
        elif kind == "color" and (
            not isinstance(default, str) or HEX_COLOR.fullmatch(default) is None
        ):
            return "settings_default_invalid_color"
    return None


def _default_settings(manifest: dict[str, Any]) -> dict[str, SettingValue]:
    settings = manifest.get("settings")
    if not isinstance(settings, dict):
        return {}
    result: dict[str, SettingValue] = {}
    for key, definition in settings.items():
        if isinstance(definition, dict) and "default" in definition:
            result[key] = definition["default"]
    return result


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


def _resolve_settings(
    manifest: dict[str, Any], override_text: str | None
) -> tuple[dict[str, SettingValue], list[str]]:
    defaults = _default_settings(manifest)
    if override_text is None:
        return defaults, []
    try:
        parsed: Any = json.loads(override_text)
    except json.JSONDecodeError:
        return defaults, ["settings.invalid_json"]
    if not isinstance(parsed, dict):
        return defaults, ["settings.not_object"]

    defs = manifest.get("settings")
    definitions = defs if isinstance(defs, dict) else {}
    values = dict(defaults)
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


def _load_settings_override(settings_dir: Path, pack_id: str) -> tuple[str | None, str | None]:
    path = settings_dir / f"{pack_id}.json"
    if path.is_symlink():
        return None, "settings.override_symlink_ignored"
    if not path.is_file():
        return None, None
    try:
        if path.stat().st_size > SETTINGS_OVERRIDE_MAX_BYTES:
            return None, "settings.override_too_large"
        return path.read_text(encoding="utf-8"), None
    except OSError:
        return None, "settings.override_unreadable"


def _compute_revision(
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
    canonical = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()[:12]


def _load_manifest(pack_dir: Path, schema: dict[str, Any]) -> tuple[Any, bytes, str | None]:
    manifest_path = pack_dir / "manifest.json"
    if manifest_path.is_symlink():
        return None, b"", "symlink_not_allowed"
    if not manifest_path.is_file():
        return None, b"", "missing_manifest"
    try:
        raw = manifest_path.read_bytes()
    except OSError:
        return None, b"", "manifest_unreadable"
    if len(raw) > PACK_BUDGETS["manifest_bytes"]:
        return None, raw, "budget_exceeded"
    try:
        parsed: Any = json.loads(raw.decode("utf-8"))
    except UnicodeDecodeError, json.JSONDecodeError:
        return None, raw, "invalid_manifest_json"
    if not isinstance(parsed, dict):
        return None, raw, "manifest_not_object"
    validator = Draft202012Validator(schema)
    errors = sorted(validator.iter_errors(parsed), key=lambda error: list(error.path))
    if errors:
        return None, raw, "invalid_manifest"
    return parsed, raw, None


def _validate_pack(
    pack_dir: Path,
    schema: dict[str, Any],
    settings_dir: Path,
    directory_name: str,
) -> UiPack | UiPackSkipped:
    manifest, raw_manifest, error = _load_manifest(pack_dir, schema)
    if error is not None:
        return UiPackSkipped(directory_name, error)
    assert isinstance(manifest, dict)
    pack_id = str(manifest["id"])
    if pack_id != directory_name:
        return UiPackSkipped(directory_name, "id_directory_mismatch")
    name = str(manifest["name"])
    if any(ord(char) < 32 for char in name):
        return UiPackSkipped(directory_name, "invalid_name")
    settings_error = _validate_setting_defaults(manifest)
    if settings_error is not None:
        return UiPackSkipped(directory_name, settings_error)

    declared: list[str] = [str(manifest["entry"])]
    declared.extend(str(style) for style in manifest.get("styles", []))
    assets = [str(asset) for asset in manifest.get("assets", [])]
    declared.extend(assets)
    seen_paths: set[str] = set()
    for relative in declared:
        folded = relative.casefold()
        if folded in seen_paths:
            return UiPackSkipped(directory_name, "duplicate_declared_file")
        seen_paths.add(folded)
    for asset in assets:
        if Path(asset).suffix.lower() not in ALLOWED_ASSET_SUFFIXES:
            return UiPackSkipped(directory_name, "unsupported_asset_type")
    if len(assets) > PACK_BUDGETS["asset_count"]:
        return UiPackSkipped(directory_name, "budget_exceeded")

    files: dict[str, bytes] = {}
    for relative in declared:
        content, file_error = _read_declared_file(pack_dir, relative)
        if file_error is not None or content is None:
            return UiPackSkipped(directory_name, file_error or "missing_file")
        files[relative] = content

    entry = str(manifest["entry"])
    if len(files[entry]) > PACK_BUDGETS["entry_bytes"]:
        return UiPackSkipped(directory_name, "budget_exceeded")
    for style in manifest.get("styles", []):
        if len(files[str(style)]) > PACK_BUDGETS["style_bytes"]:
            return UiPackSkipped(directory_name, "budget_exceeded")
    for asset in assets:
        content = files[asset]
        if len(content) > PACK_BUDGETS["asset_bytes"]:
            return UiPackSkipped(directory_name, "budget_exceeded")
        if asset.lower().endswith(".svg"):
            try:
                svg_text = content.decode("utf-8")
            except UnicodeDecodeError:
                return UiPackSkipped(directory_name, "invalid_svg_asset")
            if validate_svg_text(svg_text):
                return UiPackSkipped(directory_name, "invalid_svg_asset")
    total_bytes = len(raw_manifest) + sum(len(content) for content in files.values())
    if total_bytes > PACK_BUDGETS["total_bytes"]:
        return UiPackSkipped(directory_name, "budget_exceeded")

    override_text, override_warning = _load_settings_override(settings_dir, pack_id)
    settings_values, warnings = _resolve_settings(manifest, override_text)
    if override_warning is not None:
        warnings.insert(0, override_warning)
    revision = _compute_revision(manifest, files, settings_values)
    return UiPack(
        manifest=manifest,
        pack_id=pack_id,
        name=name,
        version=str(manifest["version"]),
        api_version=int(manifest["api_version"]),
        vue=str(manifest["vue"]),
        components=tuple(str(item) for item in manifest["components"]),
        revision=revision,
        settings=settings_values,
        settings_warnings=tuple(warnings),
        files=files,
    )


def load_ui_pack_catalog(
    user_dir: Path | None = None,
    *,
    settings_dir: Path | None = None,
) -> UiPackCatalog:
    """离线扫描用户包目录与独立参数文件；单包错误只跳过该项。"""
    schema = _load_schema()
    packs_dir = user_dir if user_dir is not None else default_user_ui_packs_dir()
    overrides_dir = settings_dir if settings_dir is not None else default_ui_pack_settings_dir()
    packs: list[UiPack] = []
    skipped: list[UiPackSkipped] = []
    if not packs_dir.exists():
        return UiPackCatalog(packs=(), skipped=())
    if not packs_dir.is_dir():
        return UiPackCatalog(
            packs=(), skipped=(UiPackSkipped(packs_dir.name, "packs_dir_not_directory"),)
        )

    seen_ids: set[str] = set()
    for entry in sorted(packs_dir.iterdir(), key=lambda item: item.name):
        directory_name = entry.name
        if entry.is_symlink():
            skipped.append(UiPackSkipped(directory_name, "symlink_not_allowed"))
            continue
        if not entry.is_dir():
            continue
        if ID_PATTERN.fullmatch(directory_name) is None:
            skipped.append(UiPackSkipped(directory_name, "invalid_pack_id"))
            continue
        folded = directory_name.casefold()
        if folded in seen_ids:
            skipped.append(UiPackSkipped(directory_name, "duplicate_pack_id"))
            continue
        seen_ids.add(folded)
        result = _validate_pack(entry, schema, overrides_dir, directory_name)
        if isinstance(result, UiPackSkipped):
            skipped.append(result)
        else:
            packs.append(result)
    packs.sort(key=lambda pack: pack.pack_id)
    return UiPackCatalog(packs=tuple(packs), skipped=tuple(skipped))


def default_ui_pack_catalog() -> UiPackCatalog:
    """默认用户目录扫描；预检与运行期共用同一发现逻辑。"""
    return load_ui_pack_catalog()
