"""HUD 主题色卡的启动加载、校验与用户覆盖。"""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, cast

from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError as JsonSchemaValidationError

REPO_ROOT = Path(__file__).resolve().parents[3]
THEMES_V1_DIR = REPO_ROOT / "themes" / "v1"
BUILTIN_PALETTES_DIR = THEMES_V1_DIR / "palettes"
PALETTE_SCHEMA_PATH = THEMES_V1_DIR / "hud-palette.schema.json"
DEFAULT_USER_THEME_DIR = REPO_ROOT / "themes" / "user"

SLOT_NAMES: tuple[str, ...] = (
    "Base",
    "Positive",
    "Moderate",
    "Critical",
    "Accent1",
    "Accent2",
    "Bright",
    "Selected",
    "Disabled",
    "Background",
    "ContactNeutral",
    "ContactParty",
    "ContactPositiveRep",
    "ContactNegativeRep",
    "ContactAgressive",
    "ContactUnknown",
    "MissionObjectives",
)

_ID_PATTERN = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$")
_HEX_PATTERN = re.compile(r"^#[0-9a-fA-F]{6}$")

_logger = logging.getLogger("sc_remote.themes")


class ThemeCatalogError(ValueError):
    """内置色卡或主题目录无法加载。"""


@dataclass(frozen=True)
class ManufacturerInfo:
    code: str
    name_zh: str
    name_en: str

    def as_dict(self) -> dict[str, str]:
        return {"code": self.code, "name_zh": self.name_zh, "name_en": self.name_en}


@dataclass(frozen=True)
class ThemePalette:
    id: str
    slots: dict[str, str]
    source: Literal["builtin", "user"]
    manufacturer: ManufacturerInfo | None = None

    def as_dict(self) -> dict[str, Any]:
        data: dict[str, Any] = {
            "id": self.id,
            "slots": {name: self.slots[name] for name in SLOT_NAMES},
            "source": self.source,
        }
        if self.manufacturer is not None:
            data["manufacturer"] = self.manufacturer.as_dict()
        return data


@dataclass(frozen=True)
class ThemeCatalog:
    palettes: tuple[ThemePalette, ...]
    default_id: str
    manufacturer_themes: dict[str, str]
    skipped: tuple[str, ...] = ()

    @property
    def by_id(self) -> dict[str, ThemePalette]:
        return {palette.id: palette for palette in self.palettes}

    def as_dict(self) -> dict[str, Any]:
        return {
            "default": self.default_id,
            "themes": [palette.as_dict() for palette in self.palettes],
            "manufacturer_themes": dict(self.manufacturer_themes),
        }


@lru_cache(maxsize=1)
def _load_validator() -> Draft202012Validator:
    try:
        raw = json.loads(PALETTE_SCHEMA_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ThemeCatalogError(f"无法读取色卡 schema：{PALETTE_SCHEMA_PATH.name}") from exc
    if not isinstance(raw, dict):
        raise ThemeCatalogError("色卡 schema 顶层必须是对象")
    try:
        Draft202012Validator.check_schema(raw)
    except JsonSchemaValidationError as exc:
        raise ThemeCatalogError("色卡 schema 不合法") from exc
    return Draft202012Validator(raw)


def _read_json_object(path: Path) -> dict[str, Any]:
    try:
        raw: Any = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ThemeCatalogError("不是合法 JSON") from exc
    if not isinstance(raw, dict):
        raise ThemeCatalogError("顶层必须是对象")
    return cast(dict[str, Any], raw)


def _slots_from_array(raw_slots: Any) -> dict[str, str]:
    if not isinstance(raw_slots, list):
        raise ThemeCatalogError("slots 必须是数组")
    slots: dict[str, str] = {}
    for item in raw_slots:
        if not isinstance(item, dict):
            raise ThemeCatalogError("slots 元素必须是对象")
        name = item.get("name")
        hex_value = item.get("hex")
        if not isinstance(name, str) or not isinstance(hex_value, str):
            raise ThemeCatalogError("slots 元素缺少名称或颜色")
        if name in slots:
            raise ThemeCatalogError(f"槽位重复：{name}")
        slots[name] = hex_value.lower()
    if tuple(slots) != SLOT_NAMES:
        raise ThemeCatalogError("slots 必须按顺序包含全部 17 个槽位")
    return slots


def _manufacturer_from_data(data: dict[str, Any]) -> ManufacturerInfo | None:
    raw = data.get("manufacturer")
    if raw is None:
        return None
    if not isinstance(raw, dict):
        raise ThemeCatalogError("manufacturer 必须是对象")
    code = raw.get("code")
    name_zh = raw.get("name_zh")
    name_en = raw.get("name_en")
    if not isinstance(code, str) or not isinstance(name_zh, str) or not isinstance(name_en, str):
        raise ThemeCatalogError("manufacturer 字段不完整")
    return ManufacturerInfo(code=code, name_zh=name_zh, name_en=name_en)


def _validate_with_schema(data: dict[str, Any]) -> None:
    try:
        _load_validator().validate(data)
    except JsonSchemaValidationError as exc:
        raise ThemeCatalogError("不符合 hud-palette schema") from exc


def _load_builtin(path: Path) -> ThemePalette:
    data = _read_json_object(path)
    _validate_with_schema(data)
    if data.get("id") != path.stem:
        raise ThemeCatalogError("id 必须与文件名一致")
    slots = _slots_from_array(data.get("slots"))
    if path.stem == "DEFAULT":
        manufacturer = None
    else:
        manufacturer = _manufacturer_from_data(data)
        if manufacturer is None:
            raise ThemeCatalogError("厂商色卡缺少 manufacturer")
    return ThemePalette(
        id=path.stem,
        slots=slots,
        source="builtin",
        manufacturer=manufacturer,
    )


def _parse_user_palette(
    path: Path,
) -> tuple[str, dict[str, str], bool]:
    """返回 (id, 颜色映射, 是否完整替换)；完整替换为内置数组格式。"""
    data = _read_json_object(path)
    raw_id = data.get("id")
    if not isinstance(raw_id, str) or not _ID_PATTERN.match(raw_id):
        raise ThemeCatalogError("id 缺失或格式不合法")
    if raw_id != path.stem:
        raise ThemeCatalogError("id 必须与文件名一致")
    if "schema" in data and data["schema"] != "sc-remote.hud-palette.v1":
        raise ThemeCatalogError("schema 版本不支持")
    raw_slots = data.get("slots")
    if isinstance(raw_slots, list):
        _validate_with_schema(data)
        return raw_id, _slots_from_array(raw_slots), True
    if not isinstance(raw_slots, dict):
        raise ThemeCatalogError("slots 必须是颜色对象或完整槽位数组")
    if not raw_slots:
        raise ThemeCatalogError("slots 不能为空")
    overrides: dict[str, str] = {}
    for name, value in raw_slots.items():
        if name not in SLOT_NAMES:
            raise ThemeCatalogError(f"未知槽位：{name}")
        if not isinstance(value, str) or not _HEX_PATTERN.match(value):
            raise ThemeCatalogError(f"槽位 {name} 颜色不合法")
        overrides[name] = value.lower()
    return raw_id, overrides, False


def load_theme_catalog(
    *,
    builtin_dir: Path = BUILTIN_PALETTES_DIR,
    user_dir: Path | None = None,
) -> ThemeCatalog:
    """加载内置色卡并按用户目录覆盖，返回运行期只读目录。"""
    if not builtin_dir.is_dir():
        raise ThemeCatalogError(f"内置色卡目录不存在：{builtin_dir}")
    builtin_paths = sorted(builtin_dir.glob("*.json"))
    if not builtin_paths:
        raise ThemeCatalogError("内置色卡目录为空")
    builtin: dict[str, ThemePalette] = {}
    manufacturer_themes: dict[str, str] = {}
    for path in builtin_paths:
        try:
            palette = _load_builtin(path)
        except ThemeCatalogError as exc:
            raise ThemeCatalogError(f"内置色卡 {path.name} 无效：{exc}") from exc
        builtin[palette.id] = palette
        if palette.manufacturer is not None:
            code = palette.manufacturer.code
            if code in manufacturer_themes:
                raise ThemeCatalogError(f"内置色卡厂商重复：{code}")
            manufacturer_themes[code] = palette.id
    if "DEFAULT" not in builtin:
        raise ThemeCatalogError("缺少内置基线主题 DEFAULT")

    effective: dict[str, ThemePalette] = dict(builtin)
    skipped: list[str] = []
    target_user_dir = DEFAULT_USER_THEME_DIR if user_dir is None else user_dir
    if target_user_dir.is_dir():
        user_paths = sorted(
            target_user_dir.glob("*.json"),
            key=lambda path: (path.stem != "DEFAULT", path.name),
        )
        for path in user_paths:
            try:
                palette_id, colors, full_replace = _parse_user_palette(path)
            except ThemeCatalogError as exc:
                message = f"{path.name}: {exc}"
                skipped.append(message)
                _logger.warning("跳过无效用户色卡 %s", message)
                continue
            if full_replace:
                all_slots = colors
            else:
                base_id = palette_id if palette_id in builtin else "DEFAULT"
                base_slots = effective[base_id].slots
                all_slots = {name: colors.get(name, base_slots[name]) for name in SLOT_NAMES}
            manufacturer = builtin[palette_id].manufacturer if palette_id in builtin else None
            effective[palette_id] = ThemePalette(
                id=palette_id,
                slots=all_slots,
                source="user",
                manufacturer=manufacturer,
            )

    builtin_ids = sorted(palette_id for palette_id in builtin if palette_id != "DEFAULT")
    custom_ids = sorted(palette_id for palette_id in effective if palette_id not in builtin)
    ordered_ids = ["DEFAULT", *builtin_ids, *custom_ids]
    return ThemeCatalog(
        palettes=tuple(effective[palette_id] for palette_id in ordered_ids),
        default_id="DEFAULT",
        manufacturer_themes=dict(sorted(manufacturer_themes.items())),
        skipped=tuple(skipped),
    )
