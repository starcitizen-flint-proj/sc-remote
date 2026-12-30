from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient
from sc_remote.access import ListenerSettings
from sc_remote.admin_app import create_admin_app
from sc_remote.config import ServerSettings, load_settings
from sc_remote.panel_app import create_panel_app
from sc_remote.runner import preflight_report
from sc_remote.service import RemoteService, ServiceOptions
from sc_remote.ui_pack_svg import validate_svg_text
from sc_remote.ui_packs import (
    PACK_BUDGETS,
    load_ui_pack_catalog,
)

VALID_SVG = (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">'
    '<path d="M0 0h24v24H0z" fill="none" stroke="currentColor"/></svg>'
)


def manifest(pack_id: str = "demo-pack") -> dict[str, object]:
    return {
        "api_version": 1,
        "id": pack_id,
        "name": "示例外观包",
        "version": "1.0.0",
        "entry": "pack.js",
        "styles": ["pack.css"],
        "assets": ["assets/emblem.svg", "assets/texture.png", "assets/font.woff2"],
        "components": ["value@1", "confirm@1"],
        "vue": "^3.5.0",
        "settings": {
            "glow": {"type": "number", "default": 0.5, "min": 0, "max": 1},
            "accent": {"type": "color", "default": "#4aa8ff"},
            "mode": {"type": "enum", "default": "a", "values": ["a", "b"]},
            "scanlines": {"type": "boolean", "default": True},
        },
    }


def write_pack(root: Path, pack_id: str = "demo-pack", **overrides: object) -> Path:
    pack_dir = root / pack_id
    (pack_dir / "assets").mkdir(parents=True)
    data = manifest(pack_id)
    for key, value in overrides.items():
        if key == "files":
            continue
        data[key] = value
    (pack_dir / "manifest.json").write_text(json.dumps(data), encoding="utf-8")
    files = overrides.get("files")
    if isinstance(files, dict):
        for relative, content in files.items():
            target = pack_dir / str(relative)
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(content if isinstance(content, bytes) else str(content).encode())
    else:
        (pack_dir / "pack.js").write_text("globalThis.demo = true;", encoding="utf-8")
        (pack_dir / "pack.css").write_text(".x{}", encoding="utf-8")
        (pack_dir / "assets" / "emblem.svg").write_text(VALID_SVG, encoding="utf-8")
        (pack_dir / "assets" / "texture.png").write_bytes(b"pngbytes")
        (pack_dir / "assets" / "font.woff2").write_bytes(b"woff2bytes")
    return pack_dir


def test_scan_valid_pack_catalog_manifest_assets_and_snapshot(tmp_path: Path) -> None:
    packs_dir = tmp_path / "packs"
    settings_dir = tmp_path / "settings"
    pack_dir = write_pack(packs_dir)
    catalog = load_ui_pack_catalog(packs_dir, settings_dir=settings_dir)
    assert catalog.skipped == ()
    assert len(catalog.packs) == 1
    pack = catalog.packs[0]
    assert pack.pack_id == "demo-pack"
    assert pack.revision and len(pack.revision) == 12
    assert tuple(pack.components) == ("value@1", "confirm@1")
    assert catalog.as_dict() == {
        "default": "builtin:default",
        "packs": [
            {
                "source": "external",
                "id": "demo-pack",
                "name": "示例外观包",
                "version": "1.0.0",
                "api_version": 1,
                "vue": "^3.5.0",
                "components": ["value@1", "confirm@1"],
                "revision": pack.revision,
            }
        ],
    }
    payload = pack.manifest_payload()
    assert payload["entry"] == f"/api/ui-packs/demo-pack/{pack.revision}/assets/pack.js"
    assert payload["styles"] == [f"/api/ui-packs/demo-pack/{pack.revision}/assets/pack.css"]
    assert payload["assets"]["assets/emblem.svg"] == (
        f"/api/ui-packs/demo-pack/{pack.revision}/assets/assets/emblem.svg"
    )
    assert payload["settings"] == {
        "glow": 0.5,
        "accent": "#4aa8ff",
        "mode": "a",
        "scanlines": True,
    }
    js_asset = pack.asset("pack.js")
    assert js_asset is not None
    assert js_asset[1].startswith("text/javascript")
    svg_asset = pack.asset("assets/emblem.svg")
    assert svg_asset is not None
    assert svg_asset[1] == "image/svg+xml"
    assert pack.asset("manifest.json") is None
    assert pack.asset("../secret") is None

    # 运行期替换文件不改变内存快照，下次扫描得到新修订号
    (pack_dir / "pack.js").write_text("globalThis.demo = 'changed';", encoding="utf-8")
    snapshot_asset = catalog.packs[0].asset("pack.js")
    assert snapshot_asset is not None
    assert snapshot_asset[0] == b"globalThis.demo = true;"
    reloaded = load_ui_pack_catalog(packs_dir, settings_dir=settings_dir)
    assert reloaded.packs[0].revision != pack.revision


def test_settings_override_merge_fallback_and_revision(tmp_path: Path) -> None:
    packs_dir = tmp_path / "packs"
    settings_dir = tmp_path / "settings"
    settings_dir.mkdir()
    write_pack(packs_dir)
    base = load_ui_pack_catalog(packs_dir, settings_dir=settings_dir).packs[0]

    (settings_dir / "demo-pack.json").write_text(
        json.dumps(
            {
                "glow": 0.85,
                "accent": "#ffaa33",
                "mode": "b",
                "scanlines": False,
            }
        ),
        encoding="utf-8",
    )
    valid = load_ui_pack_catalog(packs_dir, settings_dir=settings_dir).packs[0]
    assert valid.settings == {
        "glow": 0.85,
        "accent": "#ffaa33",
        "mode": "b",
        "scanlines": False,
    }
    assert valid.settings_warnings == ()
    assert valid.revision != base.revision

    (settings_dir / "demo-pack.json").write_text(
        json.dumps(
            {
                "glow": 99,
                "accent": "bad",
                "mode": "c",
                "scanlines": "yes",
                "unknown": 1,
            }
        ),
        encoding="utf-8",
    )
    invalid = load_ui_pack_catalog(packs_dir, settings_dir=settings_dir).packs[0]
    assert invalid.settings == base.settings
    assert invalid.revision == base.revision
    assert "settings.glow.above_max" in invalid.settings_warnings
    assert "settings.accent.invalid_color" in invalid.settings_warnings
    assert "settings.mode.not_in_enum" in invalid.settings_warnings
    assert "settings.scanlines.not_boolean" in invalid.settings_warnings
    assert "settings.unknown.unknown" in invalid.settings_warnings

    (settings_dir / "demo-pack.json").write_text("{ broken", encoding="utf-8")
    malformed = load_ui_pack_catalog(packs_dir, settings_dir=settings_dir).packs[0]
    assert malformed.settings == base.settings
    assert malformed.settings_warnings == ("settings.invalid_json",)
    assert malformed.revision == base.revision

    (settings_dir / "demo-pack.json").write_text(json.dumps([1, 2]), encoding="utf-8")
    assert load_ui_pack_catalog(packs_dir, settings_dir=settings_dir).packs[
        0
    ].settings_warnings == ("settings.not_object",)

    target = settings_dir / "real.json"
    target.write_text("{}", encoding="utf-8")
    (settings_dir / "demo-pack.json").unlink()
    (settings_dir / "demo-pack.json").symlink_to(target)
    symlink_pack = load_ui_pack_catalog(packs_dir, settings_dir=settings_dir).packs[0]
    assert symlink_pack.settings == base.settings
    assert symlink_pack.settings_warnings == ("settings.override_symlink_ignored",)


def test_invalid_packs_are_skipped_individually(tmp_path: Path) -> None:
    packs_dir = tmp_path / "packs"
    settings_dir = tmp_path / "settings"
    write_pack(packs_dir, "good-pack")
    # 非法 JSON
    bad_json = packs_dir / "bad-json"
    bad_json.mkdir(parents=True)
    (bad_json / "manifest.json").write_text("{ bad", encoding="utf-8")
    # 目录名与 ID 不一致
    mismatch = packs_dir / "other-dir"
    mismatch.mkdir()
    (mismatch / "manifest.json").write_text(json.dumps(manifest("mismatch")), encoding="utf-8")
    # 缺少声明文件
    missing = packs_dir / "missing-file"
    missing.mkdir()
    (missing / "manifest.json").write_text(json.dumps(manifest("missing-file")), encoding="utf-8")
    # 非法 SVG
    bad_svg = write_pack(packs_dir, "bad-svg")
    (bad_svg / "assets" / "emblem.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
        encoding="utf-8",
    )
    # 不支持的资源类型
    bad_ext = write_pack(packs_dir, "bad-ext", assets=["assets/note.txt"])
    (bad_ext / "assets" / "note.txt").write_text("hi", encoding="utf-8")
    # 超预算入口
    big = write_pack(packs_dir, "big-pack")
    (big / "pack.js").write_bytes(b"x" * (PACK_BUDGETS["entry_bytes"] + 1))
    # 目录符号链接
    symlink_dir = packs_dir / "linked-pack"
    symlink_dir.symlink_to(packs_dir / "good-pack")

    catalog = load_ui_pack_catalog(packs_dir, settings_dir=settings_dir)
    assert [pack.pack_id for pack in catalog.packs] == ["good-pack"]
    reasons = {item.name: item.reason for item in catalog.skipped}
    assert reasons["bad-json"] == "invalid_manifest_json"
    assert reasons["other-dir"] == "id_directory_mismatch"
    assert reasons["missing-file"] == "missing_file"
    assert reasons["bad-svg"] == "invalid_svg_asset"
    assert reasons["bad-ext"] == "unsupported_asset_type"
    assert reasons["big-pack"] == "budget_exceeded"
    assert reasons["linked-pack"] == "symlink_not_allowed"


def test_missing_user_dir_is_empty_and_defaults(tmp_path: Path) -> None:
    catalog = load_ui_pack_catalog(tmp_path / "absent", settings_dir=tmp_path / "none")
    assert catalog.packs == ()
    assert catalog.skipped == ()
    assert catalog.as_dict() == {"default": "builtin:default", "packs": []}


def test_svg_whitelist() -> None:
    assert validate_svg_text(VALID_SVG) == []
    assert validate_svg_text('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')
    assert validate_svg_text('<svg xmlns="http://www.w3.org/2000/svg" onload="x()"/>')
    assert validate_svg_text(
        '<svg xmlns="http://www.w3.org/2000/svg"><path href="https://example.com/a"/></svg>'
    )
    assert validate_svg_text('<svg xmlns="http://www.w3.org/2000/svg"><foreignObject/></svg>')
    assert validate_svg_text("<!DOCTYPE svg><svg/>")


def _authenticated_client(
    tmp_path: Path, *, pack_id: str = "demo-pack"
) -> tuple[RemoteService, TestClient, TestClient]:
    writes = write_pack(tmp_path / "packs", pack_id)
    assert writes.is_dir()
    listeners = ListenerSettings(panel_port=8765, admin_port=8766)
    service = RemoteService(
        options=ServiceOptions(
            listeners=listeners,
            ui_packs_dir=tmp_path / "packs",
            ui_pack_settings_dir=tmp_path / "settings",
        )
    )
    panel = TestClient(create_panel_app(service), base_url="http://127.0.0.1:8765")
    admin = TestClient(create_admin_app(service), base_url="http://127.0.0.1:8766")
    admin_origin = {"Origin": "http://127.0.0.1:8766"}
    panel_origin = {"Origin": "http://127.0.0.1:8765"}
    assert admin.post("/api/pairing/open", headers=admin_origin).status_code == 200
    assert (
        panel.post(
            "/api/pair/request",
            json={
                "schema_version": 2,
                "type": "pair.request",
                "request_id": "req-ui-pack-pair",
                "device_label": "test",
            },
            headers=panel_origin,
        ).status_code
        == 200
    )
    pending = admin.get("/api/status").json()["pending_pairings"][-1]
    assert (
        admin.post(
            f"/api/pairing/{pending['pairing_id']}/approve",
            json={"permission": "viewer"},
            headers=admin_origin,
        ).status_code
        == 200
    )
    assert panel.get("/api/pair/status").status_code == 200
    return service, panel, admin


def test_panel_ui_pack_routes_auth_headers_and_errors(tmp_path: Path) -> None:
    service, panel, admin = _authenticated_client(tmp_path)
    anonymous = TestClient(create_panel_app(service), base_url="http://127.0.0.1:8765")
    assert anonymous.get("/api/ui-packs").status_code == 401
    assert anonymous.get("/api/ui-packs/demo-pack/x/manifest").status_code == 401
    assert anonymous.get("/api/ui-packs/demo-pack/x/assets/pack.js").status_code == 401

    catalog_response = panel.get("/api/ui-packs")
    assert catalog_response.status_code == 200
    assert catalog_response.headers["Cache-Control"] == "private, no-store"
    assert catalog_response.headers["X-Content-Type-Options"] == "nosniff"
    catalog = catalog_response.json()
    assert catalog["default"] == "builtin:default"
    assert catalog["packs"][0]["id"] == "demo-pack"
    assert "path" not in json.dumps(catalog).lower()
    revision = catalog["packs"][0]["revision"]

    manifest_response = panel.get(f"/api/ui-packs/demo-pack/{revision}/manifest")
    assert manifest_response.status_code == 200
    assert manifest_response.headers["Cache-Control"] == "private, no-store"
    assert manifest_response.headers["X-Content-Type-Options"] == "nosniff"
    assert manifest_response.json()["settings"]["glow"] == 0.5
    assert manifest_response.json()["entry"].endswith("/assets/pack.js")

    js_response = panel.get(f"/api/ui-packs/demo-pack/{revision}/assets/pack.js")
    assert js_response.status_code == 200
    assert js_response.headers["content-type"].startswith("text/javascript")
    assert js_response.headers["Cache-Control"] == "private, no-store"
    assert js_response.headers["X-Content-Type-Options"] == "nosniff"
    css_response = panel.get(f"/api/ui-packs/demo-pack/{revision}/assets/pack.css")
    assert css_response.headers["content-type"].startswith("text/css")
    svg_response = panel.get(f"/api/ui-packs/demo-pack/{revision}/assets/assets/emblem.svg")
    assert svg_response.headers["content-type"].startswith("image/svg+xml")

    assert panel.get(f"/api/ui-packs/demo-pack/{revision}/assets/manifest.json").status_code == 404
    assert panel.get(f"/api/ui-packs/demo-pack/{revision}/assets/../manifest.json").status_code in {
        404,
        400,
    }
    assert panel.get("/api/ui-packs/demo-pack/oldrevision/manifest").status_code == 404
    assert panel.get("/api/ui-packs/unknown/rev/assets/pack.js").status_code == 404
    # 管理端不提供外观包路由
    assert admin.get("/api/ui-packs").status_code == 404


def test_preflight_reports_pack_counts_and_warnings(tmp_path: Path) -> None:
    packs_dir = tmp_path / "packs"
    settings_dir = tmp_path / "settings"
    settings_dir.mkdir()
    write_pack(packs_dir, "good-pack")
    bad = packs_dir / "bad-pack"
    bad.mkdir()
    (bad / "manifest.json").write_text("{", encoding="utf-8")
    (settings_dir / "good-pack.json").write_text(json.dumps({"glow": 99}), encoding="utf-8")
    settings = ServerSettings(
        ui_packs_dir=packs_dir,
        ui_pack_settings_dir=settings_dir,
        game_passphrase=None,
    )
    ok, lines = preflight_report(settings)
    assert ok
    assert any("组件外观包：1 个可用，跳过 1 个包" in line for line in lines)
    assert any("外观包跳过：bad-pack" in line for line in lines)
    assert any("外观包参数告警：good-pack: settings.glow.above_max" in line for line in lines)
    loaded = load_settings(
        {
            "SC_REMOTE_UI_PACKS_DIR": "packs",
            "SC_REMOTE_UI_PACK_SETTINGS_DIR": "settings",
        }
    )
    assert loaded.ui_packs_dir is not None
    assert loaded.ui_packs_dir.name == "packs"
    assert loaded.ui_pack_settings_dir is not None
    assert loaded.ui_pack_settings_dir.name == "settings"
