from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any

import pytest
from jsonschema import Draft202012Validator
from sc_remote.themes import (
    SLOT_NAMES as CATALOG_SLOT_NAMES,
)
from sc_remote.themes import (
    ThemeCatalogError,
    load_theme_catalog,
)

THEMES_DIR = Path(__file__).resolve().parent.parent / "themes" / "v1"
PALETTES_DIR = THEMES_DIR / "palettes"
SCHEMA_PATH = THEMES_DIR / "hud-palette.schema.json"
ARCHIVE_DIR = THEMES_DIR / "archive"
SLOT_NAMES = [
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
]


def _load_schema() -> dict[str, Any]:
    data: Any = json.loads(SCHEMA_PATH.read_text(encoding="utf-8"))
    assert isinstance(data, dict)
    return data


def test_schema_is_draft_2020_12() -> None:
    schema = _load_schema()
    assert schema["$schema"] == "https://json-schema.org/draft/2020-12/schema"
    Draft202012Validator.check_schema(schema)


def test_palettes_validate_and_match_file_names() -> None:
    validator = Draft202012Validator(_load_schema())
    palette_files = sorted(PALETTES_DIR.glob("*.json"))
    assert palette_files, "厂商色板缺失"
    assert (PALETTES_DIR / "DEFAULT.json").is_file(), "缺少内置默认基线色板"
    for path in palette_files:
        data: Any = json.loads(path.read_text(encoding="utf-8"))
        validator.validate(data)
        assert data["schema"] == "sc-remote.hud-palette.v1"
        assert data["id"] == path.stem
        slots = data["slots"]
        assert [slot["name"] for slot in slots] == SLOT_NAMES
        assert [slot["index"] for slot in slots] == list(range(17))
        for preview_suffix in (".md", ".png"):
            preview = THEMES_DIR / "previews" / f"{path.stem}{preview_suffix}"
            assert preview.is_file(), f"缺少预览: {preview.name}"


def test_active_palettes_use_renamed_year_versions_and_archive_old() -> None:
    names = {path.stem for path in PALETTES_DIR.glob("*.json")}
    assert {"RSI", "MRAI", "ORIG", "GAMA"} <= names
    assert not any(name.endswith(("_2025", "_2026")) for name in names)
    for name in ("RSI", "MRAI", "ORIG", "GAMA"):
        assert (ARCHIVE_DIR / "palettes" / f"{name}.json").is_file()
        assert (ARCHIVE_DIR / "previews" / f"{name}.md").is_file()
        assert (ARCHIVE_DIR / "previews" / f"{name}.png").is_file()
    assert (ARCHIVE_DIR / "README.md").is_file()
    rsi = json.loads((PALETTES_DIR / "RSI.json").read_text(encoding="utf-8"))
    assert rsi["style_record"] == "BuildingBlocks_Style.S_RSI_HUD_2025"
    archived_rsi = json.loads((ARCHIVE_DIR / "palettes" / "RSI.json").read_text(encoding="utf-8"))
    assert archived_rsi["style_record"] == "BuildingBlocks_Style.S_RSI_HUD"


def test_load_theme_catalog_builtin(tmp_path: Path) -> None:
    catalog = load_theme_catalog(user_dir=tmp_path / "missing")
    assert catalog.default_id == "DEFAULT"
    assert catalog.skipped == ()
    ids = [palette.id for palette in catalog.palettes]
    assert ids[0] == "DEFAULT"
    assert "AEGS" in ids
    assert "RSI" in ids
    assert all(tuple(palette.slots) == CATALOG_SLOT_NAMES for palette in catalog.palettes)
    assert catalog.manufacturer_themes["AEGS"] == "AEGS"
    assert catalog.manufacturer_themes["RSI"] == "RSI"
    assert "DEFAULT" not in catalog.manufacturer_themes
    data = catalog.as_dict()
    assert data["default"] == "DEFAULT"
    aegs = next(theme for theme in data["themes"] if theme["id"] == "AEGS")
    assert aegs["source"] == "builtin"
    assert aegs["manufacturer"] == {
        "code": "AEGS",
        "name_zh": "圣盾动力",
        "name_en": "Aegis Dynamics",
    }
    assert aegs["slots"]["Base"] == "#6cb8c7"
    default = data["themes"][0]
    assert "manufacturer" not in default


def test_user_overrides_merge_and_new_themes(tmp_path: Path) -> None:
    user_dir = tmp_path / "user"
    user_dir.mkdir()
    (user_dir / "DEFAULT.json").write_text(
        json.dumps({"id": "DEFAULT", "slots": {"Background": "#010101"}}), encoding="utf-8"
    )
    (user_dir / "AEGS.json").write_text(
        json.dumps({"id": "AEGS", "slots": {"Background": "#050505"}}), encoding="utf-8"
    )
    (user_dir / "Midnight.json").write_text(
        json.dumps({"id": "Midnight", "slots": {"Base": "#112233"}}), encoding="utf-8"
    )
    catalog = load_theme_catalog(user_dir=user_dir)
    by_id = catalog.by_id
    assert by_id["DEFAULT"].source == "user"
    assert by_id["DEFAULT"].slots["Background"] == "#010101"
    assert by_id["AEGS"].source == "user"
    assert by_id["AEGS"].slots["Background"] == "#050505"
    assert by_id["AEGS"].slots["Base"] == "#6cb8c7"
    assert by_id["AEGS"].manufacturer is not None
    assert by_id["AEGS"].manufacturer.code == "AEGS"
    midnight = by_id["Midnight"]
    assert midnight.source == "user"
    assert midnight.slots["Base"] == "#112233"
    assert midnight.slots["Background"] == "#010101"
    assert midnight.manufacturer is None
    assert [palette.id for palette in catalog.palettes][-1] == "Midnight"
    assert catalog.manufacturer_themes["AEGS"] == "AEGS"


def test_invalid_user_palettes_are_skipped_and_builtin_kept(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    user_dir = tmp_path / "user"
    user_dir.mkdir()
    (user_dir / "AEGS.json").write_text(
        json.dumps({"id": "AEGS", "slots": {"Base": "red"}}), encoding="utf-8"
    )
    (user_dir / "Broken.json").write_text("{not json", encoding="utf-8")
    (user_dir / "WrongName.json").write_text(
        json.dumps({"id": "Other", "slots": {"Base": "#ffffff"}}), encoding="utf-8"
    )
    (user_dir / "UnknownSlot.json").write_text(
        json.dumps({"id": "UnknownSlot", "slots": {"Nope": "#ffffff"}}), encoding="utf-8"
    )
    caplog.set_level(logging.WARNING, logger="sc_remote.themes")
    catalog = load_theme_catalog(user_dir=user_dir)
    assert len(catalog.skipped) == 4
    assert "AEGS.json" in caplog.text
    by_id = catalog.by_id
    assert by_id["AEGS"].source == "builtin"
    assert by_id["AEGS"].slots["Base"] == "#6cb8c7"
    assert "Broken" not in by_id
    assert "Other" not in by_id
    assert "UnknownSlot" not in by_id


def test_user_full_palette_array_format_replace(tmp_path: Path) -> None:
    builtin = json.loads((PALETTES_DIR / "AEGS.json").read_text(encoding="utf-8"))
    copied = json.loads(json.dumps(builtin))
    copied["id"] = "Midnight"
    for slot in copied["slots"]:
        if slot["name"] == "Background":
            slot["hex"] = "#121212"
    user_dir = tmp_path / "user"
    user_dir.mkdir()
    (user_dir / "Midnight.json").write_text(json.dumps(copied), encoding="utf-8")
    catalog = load_theme_catalog(user_dir=user_dir)
    midnight = catalog.by_id["Midnight"]
    assert midnight.source == "user"
    assert midnight.slots["Background"] == "#121212"
    assert midnight.manufacturer is None


def test_invalid_builtin_palette_raises(tmp_path: Path) -> None:
    builtin_dir = tmp_path / "builtin"
    builtin_dir.mkdir()
    (builtin_dir / "DEFAULT.json").write_text(
        json.dumps({"schema": "sc-remote.hud-palette.v1", "id": "DEFAULT", "slots": []}),
        encoding="utf-8",
    )
    with pytest.raises(ThemeCatalogError):
        load_theme_catalog(builtin_dir=builtin_dir, user_dir=tmp_path / "missing")
