from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG_PATH = ROOT / "catalog" / "paths" / "v1" / "paths.json"


def test_path_catalog_is_up_to_date() -> None:
    result = subprocess.run(
        [sys.executable, str(ROOT / "tools" / "gen_path_catalog.py"), "--check"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_path_catalog_output_shape() -> None:
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    assert catalog["version"] == 1
    assert catalog["schema_version"] == 2
    assert catalog["source_schema"] == "contracts/v2/messages.schema.json"
    paths = catalog["paths"]
    assert paths
    by_path = {entry["path"]: entry for entry in paths}
    assert len(by_path) == len(paths)
    assert by_path["vehicle.flight.instruments.speed"]["value_type"] == "number"
    assert by_path["vehicle.flight.instruments.speed"]["presence"] == "always"
    assert by_path["vehicle.flight.instruments.altitude"]["presence"] == "optional"
    assert by_path["vehicle.flight.state.gear"]["value_type"] == "enum"
    assert by_path["vehicle.flight.settings.ifcs_coupled.active"]["value_type"] == "boolean"
    assert "frame.received_at" not in by_path
    for entry in paths:
        assert entry["curated"] is bool(entry.get("label"))
