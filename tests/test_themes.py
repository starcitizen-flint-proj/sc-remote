from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from jsonschema import Draft202012Validator

THEMES_DIR = Path(__file__).resolve().parent.parent / "themes" / "v1"
PALETTES_DIR = THEMES_DIR / "palettes"
SCHEMA_PATH = THEMES_DIR / "hud-palette.schema.json"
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
