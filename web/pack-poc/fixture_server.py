"""P0 原型夹具服务：FastAPI 提供构建后的原型宿主与只读包端点。"""

from __future__ import annotations

import argparse
import re
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles

HERE = Path(__file__).resolve().parent
GENERATED_DIR = HERE / ".generated"
DIST_HOST = HERE / "dist-host"

ID_RE = re.compile(r"^[a-z][a-z0-9-]{0,63}$")
REVISION_RE = re.compile(r"^[a-f0-9]{12}$")

MIME_TYPES: dict[str, str] = {
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webp": "image/webp",
    ".woff2": "font/woff2",
}

COMMON_HEADERS = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
}


def _not_found() -> Response:
    return Response(status_code=404, content=b"", headers=COMMON_HEADERS)


def _file_response(path: Path, media_type: str | None = None) -> Response:
    if not path.is_file():
        return _not_found()
    headers = dict(COMMON_HEADERS)
    if media_type is None:
        media_type = MIME_TYPES.get(path.suffix.lower(), "application/octet-stream")
    return FileResponse(path, media_type=media_type, headers=headers)


def _safe_snapshot_file(pack_id: str, revision: str, relative: str) -> Path | None:
    if ID_RE.fullmatch(pack_id) is None or REVISION_RE.fullmatch(revision) is None:
        return None
    if not relative or relative.startswith("/") or "\\" in relative:
        return None
    parts = Path(relative).parts
    if any(part in ("", ".", "..") for part in parts):
        return None
    snapshot_dir = (GENERATED_DIR / "snapshots" / pack_id / revision).resolve()
    target = (snapshot_dir / relative).resolve()
    if not target.is_relative_to(snapshot_dir):
        return None
    return target


def create_fixture_app() -> FastAPI:
    app = FastAPI(
        title="sc-remote P0 ui-pack fixture", docs_url=None, redoc_url=None, openapi_url=None
    )

    if (DIST_HOST / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=DIST_HOST / "assets"), name="poc-host-assets")

    @app.get("/")
    @app.get("/poc-ui-packs.html")
    async def poc_host_page() -> Response:
        return _file_response(DIST_HOST / "poc-ui-packs.html", "text/html; charset=utf-8")

    @app.get("/poc-fixtures/index.json")
    async def fixture_index() -> Response:
        return _file_response(GENERATED_DIR / "index.json", "application/json; charset=utf-8")

    @app.get("/api/ui-packs/{pack_id}/{revision}/manifest")
    async def pack_manifest(pack_id: str, revision: str) -> Response:
        target = _safe_snapshot_file(pack_id, revision, "manifest.json")
        if target is None:
            return _not_found()
        return _file_response(target, "application/json; charset=utf-8")

    @app.get("/api/ui-packs/{pack_id}/{revision}/assets/{asset_path:path}")
    async def pack_asset(pack_id: str, revision: str, asset_path: str) -> Response:
        target = _safe_snapshot_file(pack_id, revision, asset_path)
        if target is None:
            return _not_found()
        return _file_response(target)

    return app


def main() -> None:
    parser = argparse.ArgumentParser(description="sc-remote P0 ui-pack fixture server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8895)
    args = parser.parse_args()
    app: Any = create_fixture_app()
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
