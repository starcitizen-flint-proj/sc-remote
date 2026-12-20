"""游戏机本机回环管理入口：监听范围、配对确认、会话撤销与状态查看。"""

from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, Response

from .service import RemoteService
from .timestamps import format_timestamp
from .web_security import loopback_host_allowed, loopback_origin_allowed

ADMIN_HTML = """<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>sc-remote 本机管理</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 2rem; background: #0b1016; color: #e6edf7; }
    section { margin-bottom: 1.5rem; padding: 1rem; border: 1px solid #243244; border-radius: 6px; background: #121a24; }
    button { margin: 0.25rem; padding: 0.4rem 0.8rem; cursor: pointer; }
    pre { white-space: pre-wrap; }
    .row { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; padding: 0.5rem 0; border-top: 1px solid #243244; }
    .row:first-child { border-top: 0; }
    .code { font-size: 1.4rem; letter-spacing: 0.2em; color: #7dd3fc; }
  </style>
</head>
<body>
  <h1>sc-remote 本机管理</h1>
  <section>
    <h2>监听与配对</h2>
    <button onclick="call('/api/lan/enable')">开启局域网访问</button>
    <button onclick="call('/api/lan/disable')">关闭局域网访问</button>
    <button onclick="call('/api/pairing/open')">打开两分钟配对窗口</button>
    <button onclick="call('/api/pairing/close')">关闭配对窗口</button>
    <button onclick="call('/api/sessions/revoke-all')">全部下线</button>
    <button onclick="refresh()">刷新</button>
  </section>
  <section>
    <h2>待确认配对</h2>
    <div id="pairings">加载中…</div>
  </section>
  <section>
    <h2>活动会话</h2>
    <div id="sessions">加载中…</div>
  </section>
  <section>
    <h2>实时动作白名单</h2>
    <div id="actions">加载中…</div>
  </section>
  <section>
    <h2>动作审计</h2>
    <div id="audit">加载中…</div>
  </section>
  <section>
    <h2>状态</h2>
    <pre id="summary">加载中…</pre>
  </section>
  <script>
    function makeButton(label, handler) {
      const btn = document.createElement('button');
      btn.textContent = label;
      btn.addEventListener('click', handler);
      return btn;
    }
    async function call(path, body) {
      await fetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body || {})
      });
      await refresh();
    }
    async function approve(id, permission) {
      await call('/api/pairing/' + encodeURIComponent(id) + '/approve', { permission });
    }
    async function reject(id) {
      await call('/api/pairing/' + encodeURIComponent(id) + '/reject');
    }
    async function revoke(id) {
      await call('/api/sessions/' + encodeURIComponent(id) + '/revoke');
    }
    async function setPermission(id, permission) {
      await call('/api/sessions/' + encodeURIComponent(id) + '/permission', { permission });
    }
    async function refresh() {
      try {
        const res = await fetch('/api/status');
        const data = await res.json();
        const pairings = document.getElementById('pairings');
        const sessions = document.getElementById('sessions');
        pairings.replaceChildren();
        sessions.replaceChildren();
        for (const p of data.pending_pairings || []) {
          const row = document.createElement('div');
          row.className = 'row';
          const info = document.createElement('span');
          info.textContent = (p.device_label || '未命名设备') + ' · 配对 ' + p.pairing_id + ' · 核对码 ';
          const code = document.createElement('span');
          code.className = 'code';
          code.textContent = p.verification_code;
          row.append(info, code,
            makeButton('批准只读', () => approve(p.pairing_id, 'viewer')),
            makeButton('批准控制', () => approve(p.pairing_id, 'controller')),
            makeButton('拒绝', () => reject(p.pairing_id)));
          pairings.appendChild(row);
        }
        if (!pairings.childElementCount) pairings.textContent = '当前没有待确认请求';
        for (const s of data.sessions || []) {
          const row = document.createElement('div');
          row.className = 'row';
          const info = document.createElement('span');
          info.textContent = s.session_id + ' · ' + s.permission + ' · 到期 ' + s.expires_at;
          row.append(info,
            makeButton('授权控制', () => setPermission(s.session_id, 'controller')),
            makeButton('降权只读', () => setPermission(s.session_id, 'viewer')),
            makeButton('撤销', () => revoke(s.session_id)));
          sessions.appendChild(row);
        }
        if (!sessions.childElementCount) sessions.textContent = '当前没有活动会话';
        const actions = document.getElementById('actions');
        actions.replaceChildren();
        for (const action of data.actions || []) {
          const row = document.createElement('div');
          row.className = 'row';
          const info = document.createElement('span');
          info.textContent = action.action_name + ' · ' + (action.category || '未分类') + ' · ' +
            (action.holdable ? '可按住' : '普通点击');
          row.append(info);
          actions.appendChild(row);
        }
        if (!actions.childElementCount) {
          actions.textContent = '当前无实时动作白名单（游戏未连接或非 live 模式）';
        }
        const auditRes = await fetch('/api/audit');
        const auditData = await auditRes.json();
        const audit = document.getElementById('audit');
        audit.replaceChildren();
        for (const entry of (auditData.entries || []).slice().reverse()) {
          const row = document.createElement('div');
          row.className = 'row';
          const info = document.createElement('span');
          info.textContent = entry.time + ' · ' + entry.client_ref + ' · ' +
            entry.request_id + ' · ' + entry.action_name +
            (entry.hold_ms != null ? (' · hold ' + entry.hold_ms + 'ms') : '') +
            ' · ' + entry.outcome +
            (entry.error_code ? (' · ' + entry.error_code) : '');
          row.append(info);
          audit.appendChild(row);
        }
        if (!audit.childElementCount) audit.textContent = '当前没有动作审计记录';
        const summary = Object.assign({}, data);
        delete summary.pending_pairings;
        delete summary.sessions;
        delete summary.actions;
        document.getElementById('summary').textContent = JSON.stringify(summary, null, 2);
      } catch (error) {
        document.getElementById('summary').textContent = '加载失败：' + error;
      }
    }
    refresh();
    setInterval(refresh, 2000);
  </script>
</body>
</html>
"""


def create_admin_app(service: RemoteService) -> FastAPI:
    app = FastAPI(title="sc-remote admin", docs_url=None, redoc_url=None, openapi_url=None)

    @app.middleware("http")
    async def guard(request: Request, call_next: Any) -> Response:
        settings = service.access.settings
        if not loopback_host_allowed(request.headers.get("host"), settings.admin_port):
            return JSONResponse(status_code=403, content={"error": "forbidden_host"})
        if request.method not in ("GET", "HEAD", "OPTIONS") and not loopback_origin_allowed(
            request.headers.get("origin"), settings.admin_port
        ):
            return JSONResponse(status_code=403, content={"error": "forbidden_origin"})
        response: Response = await call_next(request)
        return response

    def status_payload() -> dict[str, Any]:
        settings = service.access.settings
        window = service.sessions.pairing_window_expires_at
        specs = service.actions.current_action_specs()
        return {
            "lan_enabled": service.access.lan_enabled,
            "panel_host": settings.panel_host,
            "panel_port": settings.panel_port,
            "admin_host": settings.admin_host,
            "admin_port": settings.admin_port,
            "lan_hosts": list(settings.lan_hosts),
            "pairing_window_expires_at": format_timestamp(window) if window else None,
            "pending_pairings": service.sessions.list_pending_pairings(service.now()),
            "sessions": service.sessions.list_sessions(service.now()),
            "game_connection_id": service.normalizer.connection_id,
            "live_connection_id": service.actions.live_connection_id,
            "has_state": service.normalizer.state is not None,
            "actions": [
                {
                    "action_name": spec.action_name,
                    "category": spec.category,
                    "holdable": spec.holdable,
                }
                for spec in sorted(specs.values(), key=lambda item: item.action_name)
            ],
        }

    @app.get("/", include_in_schema=False)
    async def index() -> HTMLResponse:
        return HTMLResponse(ADMIN_HTML)

    @app.get("/api/status")
    async def status() -> JSONResponse:
        return JSONResponse(content=status_payload())

    @app.post("/api/lan/enable")
    async def enable_lan() -> JSONResponse:
        service.access.enable_lan()
        return JSONResponse(content=status_payload())

    @app.post("/api/lan/disable")
    async def disable_lan() -> JSONResponse:
        service.access.disable_lan()
        return JSONResponse(content=status_payload())

    @app.post("/api/pairing/open")
    async def open_pairing() -> JSONResponse:
        service.sessions.open_pairing_window(service.now())
        return JSONResponse(content=status_payload())

    @app.post("/api/pairing/close")
    async def close_pairing() -> JSONResponse:
        service.sessions.close_pairing_window(service.now())
        return JSONResponse(content=status_payload())

    @app.post("/api/pairing/{pairing_id}/approve")
    async def approve_pairing(pairing_id: str, request: Request) -> JSONResponse:
        try:
            body: Any = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "invalid_json"})
        permission = body.get("permission") if isinstance(body, dict) else None
        if permission not in ("viewer", "controller"):
            return JSONResponse(status_code=400, content={"error": "invalid_permission"})
        session = service.sessions.approve_pairing(pairing_id, permission, now=service.now())
        if session is None:
            return JSONResponse(status_code=404, content={"error": "pairing_not_found"})
        return JSONResponse(content=status_payload())

    @app.post("/api/pairing/{pairing_id}/reject")
    async def reject_pairing(pairing_id: str) -> JSONResponse:
        if not service.sessions.reject_pairing(pairing_id, now=service.now()):
            return JSONResponse(status_code=404, content={"error": "pairing_not_found"})
        return JSONResponse(content=status_payload())

    @app.post("/api/sessions/{session_id}/revoke")
    async def revoke_session(session_id: str) -> JSONResponse:
        if not service.sessions.revoke_session(session_id, now=service.now()):
            return JSONResponse(status_code=404, content={"error": "session_not_found"})
        return JSONResponse(content=status_payload())

    @app.post("/api/sessions/{session_id}/permission")
    async def set_session_permission(session_id: str, request: Request) -> JSONResponse:
        try:
            body: Any = await request.json()
        except Exception:
            return JSONResponse(status_code=400, content={"error": "invalid_json"})
        permission = body.get("permission") if isinstance(body, dict) else None
        if permission not in ("viewer", "controller"):
            return JSONResponse(status_code=400, content={"error": "invalid_permission"})
        session = service.sessions.set_permission(session_id, permission, now=service.now())
        if session is None:
            return JSONResponse(status_code=404, content={"error": "session_not_found"})
        return JSONResponse(content=status_payload())

    @app.get("/api/audit")
    async def audit_entries() -> JSONResponse:
        return JSONResponse(content={"entries": service.actions.audit.entries()})

    @app.post("/api/sessions/revoke-all")
    async def revoke_all() -> JSONResponse:
        revoked = service.sessions.revoke_all()
        payload = status_payload()
        payload["revoked"] = revoked
        return JSONResponse(content=payload)

    return app
