from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EXPORTER = ROOT / "tools" / "export_agent_kb.py"
VERSION_FILE = ROOT / "server" / "src" / "sc_remote" / "version.py"


def _run(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(EXPORTER), *args],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )


def _read_version() -> str:
    for line in VERSION_FILE.read_text(encoding="utf-8").splitlines():
        if line.startswith("VERSION"):
            return line.partition("=")[2].strip().strip('"')
    raise AssertionError("version.py 缺少 VERSION")


def _tree(directory: Path) -> dict[str, bytes]:
    return {
        path.relative_to(directory).as_posix(): path.read_bytes()
        for path in sorted(directory.rglob("*"))
        if path.is_file()
    }


def test_agent_kb_export_content(tmp_path: Path) -> None:
    out = tmp_path / "agent-knowledge-base"
    result = _run("--out", str(out))
    assert result.returncode == 0, result.stdout + result.stderr
    assert (out / "AGENTS.md").is_file()
    assert (out / "manifest.json").is_file()
    assert (out / "reference" / "components.md").is_file()
    assert (out / "reference" / "ui-packs.md").is_file()
    assert (out / "data" / "preset.schema.json").read_bytes() == (
        ROOT / "contracts" / "presets" / "v1" / "preset.schema.json"
    ).read_bytes()

    manifest = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
    schema = json.loads(
        (ROOT / "contracts" / "presets" / "v1" / "preset.schema.json").read_text(encoding="utf-8")
    )
    fixture = json.loads(
        (ROOT / "tests" / "fixtures" / "preset-validation-cases.json").read_text(encoding="utf-8")
    )
    paths = json.loads(
        (ROOT / "catalog" / "paths" / "v1" / "paths.json").read_text(encoding="utf-8")
    )
    actions = json.loads(
        (ROOT / "catalog" / "actions" / "v1" / "actions.json").read_text(encoding="utf-8")
    )
    assert manifest == {
        "name": "sc-remote-agent-knowledge-base",
        "manifest_version": 1,
        "product_version": _read_version(),
        "preset_schema_version": schema["properties"]["schema_version"]["const"],
        "state_schema_version": paths["schema_version"],
        "paths_catalog_version": paths["version"],
        "actions_catalog_version": actions["version"],
        "ui_packs_api_version": 1,
        "ui_packs_catalog_version": 1,
        "validation_cases_version": fixture["version"],
        "agent_catalog_version": 1,
        "commit": manifest["commit"],
    }
    assert isinstance(manifest["commit"], str) and manifest["commit"]

    entry = json.loads(
        (ROOT / "catalog" / "agent" / "v1" / "entry.json").read_text(encoding="utf-8")
    )
    agents = (out / "AGENTS.md").read_text(encoding="utf-8")
    for rule in entry["boundary"]:
        assert rule in agents
    for item in entry["reading_order"]:
        relative = item["path"]
        if relative != "manifest.json":
            assert (out / relative).is_file(), relative
        assert relative in agents

    components_md = (out / "reference" / "components.md").read_text(encoding="utf-8")
    component_files = sorted((ROOT / "catalog" / "presets" / "v1" / "components").glob("*.json"))
    for path in component_files:
        component = json.loads(path.read_text(encoding="utf-8"))
        assert f"## {component['component']}@{component['component_version']}" in components_md
        assert (
            path.read_bytes()
            == (out / "data" / "catalog" / "presets" / "v1" / "components" / path.name).read_bytes()
        )

    paths_md = (out / "reference" / "paths.md").read_text(encoding="utf-8")
    for entry_item in paths["paths"]:
        assert entry_item["path"] in paths_md

    actions_md = (out / "reference" / "actions.md").read_text(encoding="utf-8")
    for action in actions["actions"]:
        assert action["action_name"] in actions_md

    ui_packs_md = (out / "reference" / "ui-packs.md").read_text(encoding="utf-8")
    recommendations = json.loads(
        (ROOT / "catalog" / "ui-packs" / "v1" / "recommendations.json").read_text(encoding="utf-8")
    )
    assert recommendations["disclaimer"] in ui_packs_md
    for name in ("intro", "usage", "development", "recommendations"):
        source = ROOT / "catalog" / "ui-packs" / "v1" / f"{name}.json"
        assert (
            source.read_bytes()
            == (out / "data" / "catalog" / "ui-packs" / "v1" / source.name).read_bytes()
        )

    for relative, content in _tree(out).items():
        text = content.decode("utf-8")
        assert str(ROOT) not in text, relative
        assert "SC_REMOTE_GAME_PASSPHRASE" not in text, relative


def test_agent_kb_check_detects_drift(tmp_path: Path) -> None:
    out = tmp_path / "agent-knowledge-base"
    assert _run("--out", str(out)).returncode == 0
    check = _run("--check", "--out", str(out))
    assert check.returncode == 0, check.stdout + check.stderr

    agents = out / "AGENTS.md"
    agents.write_text(agents.read_text(encoding="utf-8") + "\n手工改动\n", encoding="utf-8")
    drifted = _run("--check", "--out", str(out))
    assert drifted.returncode == 1
    assert "AGENTS.md" in drifted.stdout

    agents.unlink()
    missing = _run("--check", "--out", str(out))
    assert missing.returncode == 1
    assert "缺少文件：AGENTS.md" in missing.stdout

    stray = out / "stray.txt"
    stray.write_text("x", encoding="utf-8")
    extra = _run("--check", "--out", str(out))
    assert extra.returncode == 1
    assert "多余文件：stray.txt" in extra.stdout


def test_agent_kb_output_is_deterministic(tmp_path: Path) -> None:
    first = tmp_path / "first"
    second = tmp_path / "second"
    assert _run("--out", str(first)).returncode == 0
    assert _run("--out", str(second)).returncode == 0
    assert _tree(first) == _tree(second)


def test_agent_kb_check_missing_output_directory(tmp_path: Path) -> None:
    result = _run("--check", "--out", str(tmp_path / "absent"))
    assert result.returncode == 1
    assert "缺少输出目录" in result.stdout
