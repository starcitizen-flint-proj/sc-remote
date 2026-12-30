from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

SCRIPTS = Path(__file__).resolve().parents[1] / "scripts"
sys.path.insert(0, str(SCRIPTS))

import poc_fixture  # noqa: E402
from poc_svg import validate_svg_text  # noqa: E402


def base_manifest() -> dict[str, object]:
    return {
        "api_version": 1,
        "id": "demo-pack",
        "name": "示例包",
        "version": "1.0.0",
        "entry": "pack.js",
        "styles": ["pack.css"],
        "assets": ["assets/emblem.svg"],
        "components": ["value@1"],
        "vue": "^3.5.0",
        "settings": {
            "glow": {"type": "number", "default": 0.5, "min": 0, "max": 1},
            "accent": {"type": "color", "default": "#4aa8ff"},
            "mode": {"type": "enum", "default": "a", "values": ["a", "b"]},
            "scanlines": {"type": "boolean", "default": True},
        },
    }


def test_manifest_schema_accepts_valid_and_rejects_invalid() -> None:
    manifest = base_manifest()
    assert poc_fixture.validate_manifest(manifest) == []

    bad_id = {**manifest, "id": "Bad_ID"}
    assert any("id" in item for item in poc_fixture.validate_manifest(bad_id))

    bad_entry = {**manifest, "entry": "other.js"}
    assert any("entry" in item for item in poc_fixture.validate_manifest(bad_entry))

    bad_components = {**manifest, "components": []}
    assert any("components" in item for item in poc_fixture.validate_manifest(bad_components))

    bad_settings = {
        **manifest,
        "settings": {
            **manifest["settings"],  # type: ignore[dict-item]
            "glow": {"type": "number", "default": 9, "min": 0, "max": 1},
        },
    }
    assert any("default 超出" in item for item in poc_fixture.validate_manifest(bad_settings))


def test_settings_default_valid_override_and_fallbacks() -> None:
    manifest = base_manifest()
    defaults, warnings = poc_fixture.resolve_settings(manifest, None)
    assert defaults == {"glow": 0.5, "accent": "#4aa8ff", "mode": "a", "scanlines": True}
    assert warnings == []

    valid = json.dumps({"glow": 0.75, "accent": "#ffaa33", "mode": "b", "scanlines": False})
    values, warnings = poc_fixture.resolve_settings(manifest, valid)
    assert values == {"glow": 0.75, "accent": "#ffaa33", "mode": "b", "scanlines": False}
    assert warnings == []

    invalid = json.dumps(
        {
            "glow": 99,
            "accent": "red",
            "mode": "c",
            "scanlines": "yes",
            "unknown": 1,
        }
    )
    values, warnings = poc_fixture.resolve_settings(manifest, invalid)
    assert values == defaults
    assert "settings.glow.above_max" in warnings
    assert "settings.accent.invalid_color" in warnings
    assert "settings.mode.not_in_enum" in warnings
    assert "settings.scanlines.not_boolean" in warnings
    assert "settings.unknown.unknown" in warnings

    values, warnings = poc_fixture.resolve_settings(manifest, "{ broken")
    assert values == defaults
    assert warnings == ["settings.invalid_json"]

    values, warnings = poc_fixture.resolve_settings(manifest, "[]")
    assert values == defaults
    assert warnings == ["settings.not_object"]


def test_revision_changes_with_settings_and_file_content() -> None:
    manifest = base_manifest()
    files = {
        "pack.js": b"console.log('a')",
        "pack.css": b".a{}",
        "assets/emblem.svg": b"<svg/>",
    }
    defaults = poc_fixture.default_settings(manifest)
    base = poc_fixture.compute_revision(manifest, files, defaults)
    assert base == poc_fixture.compute_revision(manifest, files, defaults)
    changed_settings = poc_fixture.compute_revision(manifest, files, {**defaults, "glow": 0.8})
    assert changed_settings != base
    changed_files = poc_fixture.compute_revision(
        manifest, {**files, "pack.js": b"console.log('b')"}, defaults
    )
    assert changed_files != base


def test_declared_files_reject_path_traversal_and_missing(tmp_path: Path) -> None:
    manifest = base_manifest()
    (tmp_path / "pack.js").write_text("globalThis.noop = true;", encoding="utf-8")
    (tmp_path / "pack.css").write_text("/* css */", encoding="utf-8")
    svg_dir = tmp_path / "assets"
    svg_dir.mkdir()
    (svg_dir / "emblem.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4"><path d="M0 0h4v4H0z"/></svg>',
        encoding="utf-8",
    )
    files, issues = poc_fixture.read_manifest_files(manifest, tmp_path)
    assert issues == []
    assert set(files) == {"pack.js", "pack.css", "assets/emblem.svg"}

    traversal = {**manifest, "assets": ["../outside.svg"]}
    _, issues = poc_fixture.read_manifest_files(traversal, tmp_path)
    assert any("非法文件路径" in item for item in issues)

    missing = {**manifest, "styles": ["missing.css"]}
    _, issues = poc_fixture.read_manifest_files(missing, tmp_path)
    assert any("声明文件缺失" in item for item in issues)


def test_svg_whitelist_accepts_static_graphic_and_rejects_dangerous() -> None:
    valid = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
        '<path d="M0 0h24v24H0z" fill="none" stroke="currentColor"/></svg>'
    )
    assert validate_svg_text(valid) == []

    cases = {
        "script": '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
        "event": '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>',
        "href": '<svg xmlns="http://www.w3.org/2000/svg"><path href="https://x"/></svg>',
        "style": '<svg xmlns="http://www.w3.org/2000/svg"><path style="fill:url(https://x)"/></svg>',
        "foreign": '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>',
        "doctype": '<!DOCTYPE svg><svg xmlns="http://www.w3.org/2000/svg"/>',
        "style-element": '<svg xmlns="http://www.w3.org/2000/svg"><style>*{}</style></svg>',
        "external-fill": '<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(https://x/a.svg)"/></svg>',
        "wrong-ns": '<html xmlns="http://www.w3.org/1999/xhtml"/>',
    }
    for name, text in cases.items():
        assert validate_svg_text(text), name


def test_budget_rejects_oversized_entry() -> None:
    manifest = base_manifest()
    files = {
        "pack.js": b"x" * (poc_fixture.PACK_BUDGETS["entry_bytes"] + 1),
        "pack.css": b"",
        "assets/emblem.svg": b"",
    }
    assert any("入口超过预算" in item for item in poc_fixture.budget_issues(manifest, files))


@pytest.mark.parametrize(
    "path",
    ["assets/../secret", "/etc/passwd", "assets\\x.svg"],
)
def test_path_rules(path: str) -> None:
    manifest = base_manifest()
    manifest["assets"] = [path]
    files, issues = poc_fixture.read_manifest_files(manifest, Path("/nonexistent"))
    assert issues
    assert path not in files
