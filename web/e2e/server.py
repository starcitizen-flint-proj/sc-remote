"""真实浏览器 E2E 的本地服务端夹具。

启动真实的 sc-remote 面板 / 管理入口 / WebSocket 服务，注入可控的合成遥测与
FakeActionTransport，供 Playwright 在完整浏览器中验证配对、默认预设自动切换、
编辑、主题、动作保护与诊断等流程。仅供 E2E 使用，不进入生产启动链路。
"""

from __future__ import annotations

import asyncio
import atexit
import os
import shutil
import sys
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import uvicorn
from fastapi import FastAPI
from fastapi.responses import JSONResponse

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "server" / "src"))

from sc_remote.access import ListenerSettings  # noqa: E402
from sc_remote.actions import ActionTransportResponse, TriggerableActionSpec  # noqa: E402
from sc_remote.admin_app import create_admin_app  # noqa: E402
from sc_remote.panel_app import create_panel_app  # noqa: E402
from sc_remote.service import RemoteService, ServiceOptions  # noqa: E402
from sc_remote.telemetry import ConnectionOpened, FrameReceived  # noqa: E402

PANEL_PORT = int(os.environ.get("SC_REMOTE_E2E_PANEL_PORT", "8875"))
ADMIN_PORT = int(os.environ.get("SC_REMOTE_E2E_ADMIN_PORT", "8876"))
CONTROL_PORT = int(os.environ.get("SC_REMOTE_E2E_CONTROL_PORT", "8877"))
WEB_DIST = ROOT / "web" / "dist"
UI_PACK_FIXTURE_ROOT = ROOT / "web" / "e2e" / "fixtures" / "ui-packs"


def prepare_ui_pack_fixture_dirs() -> tuple[Path, Path]:
    base = Path(tempfile.mkdtemp(prefix="sc-remote-e2e-ui-packs-"))
    packs = base / "packs"
    settings = base / "settings"
    shutil.copytree(UI_PACK_FIXTURE_ROOT / "packs", packs)
    shutil.copytree(UI_PACK_FIXTURE_ROOT / "settings", settings)
    default_pack = ROOT / "build" / "ui-packs" / "default"
    if (default_pack / "manifest.json").is_file():
        shutil.copytree(default_pack, packs / "default")
    atexit.register(shutil.rmtree, base, ignore_errors=True)
    return packs, settings


START_TIME = datetime(2026, 12, 20, 0, 0, 0, tzinfo=UTC)

SPECS: dict[str, TriggerableActionSpec] = {
    "v_lights": TriggerableActionSpec("v_lights", "lights_controller", False),
    "v_toggle_landing_system": TriggerableActionSpec(
        "v_toggle_landing_system", "spaceship_movement", False
    ),
    "v_ifcs_vector_decoupling_toggle": TriggerableActionSpec(
        "v_ifcs_vector_decoupling_toggle", "spaceship_movement", False
    ),
    "v_vtol_toggle": TriggerableActionSpec("v_vtol_toggle", "spaceship_movement", False),
    "v_power_toggle_weapons": TriggerableActionSpec(
        "v_power_toggle_weapons", "spaceship_power", False
    ),
    "v_power_toggle_shields": TriggerableActionSpec(
        "v_power_toggle_shields", "spaceship_power", False
    ),
    "v_weapon_gimbals_state_toggle": TriggerableActionSpec(
        "v_weapon_gimbals_state_toggle", "spaceship_weapons", False
    ),
    "v_ifcs_toggle_gforce_safety": TriggerableActionSpec(
        "v_ifcs_toggle_gforce_safety", "spaceship_movement", False
    ),
    "v_light_amplification_toggle": TriggerableActionSpec(
        "v_light_amplification_toggle", "seat_general", False
    ),
    "v_charge": TriggerableActionSpec("v_charge", "spaceship_power", True),
    "v_quantum_jump": TriggerableActionSpec("v_quantum_jump", "spaceship_quantum", False),
}

SCENARIOS = {
    "menu_loading",
    "turret",
    "quantum_travel",
    "mining",
    "salvage",
    "ship_combat",
    "ship_flight",
    "on_foot",
}

OPERATOR_MODES = {
    "ship_flight": "ACTOR_OPERATOR_MODE_FLIGHT",
    "ship_combat": "ACTOR_OPERATOR_MODE_COMBAT",
    "quantum_travel": "ACTOR_OPERATOR_MODE_QUANTUM_NAVIGATION",
    "turret": "ACTOR_OPERATOR_MODE_TURRET",
    "mining": "ACTOR_OPERATOR_MODE_MINING",
    "salvage": "ACTOR_OPERATOR_MODE_SALVAGE",
    "menu_loading": "ACTOR_OPERATOR_MODE_FLIGHT",
}


class FakeActionTransport:
    def __init__(self) -> None:
        self.status = 1
        self.calls: list[tuple[str, int | None]] = []

    @property
    def connection_id(self) -> str | None:
        return "conn-e2e"

    @property
    def action_specs(self) -> dict[str, TriggerableActionSpec]:
        return SPECS

    async def trigger_game_action(
        self, action_name: str, hold_ms: int | None
    ) -> ActionTransportResponse:
        self.calls.append((action_name, hold_ms))
        return ActionTransportResponse(status=self.status, message="")


def build_frame(scenario: str, sequence: int, speed: float) -> dict[str, Any]:
    game_state = "GAME_STATE_LOADING" if scenario == "menu_loading" else "GAME_STATE_IN_GAME"
    frame: dict[str, Any] = {
        "header": {
            "sequence": str(sequence),
            "game_time_unix_ms": str(1_766_188_800_000 + sequence * 2_000),
        },
        "game": {"state": game_state, "menu_open": False, "game_mode": "SC_Default"},
    }
    vitals = {
        "health": {"current": 100, "max": 100},
        "oxygen": {"current": 100, "max": 100},
        "hunger": {"current": 80, "max": 100},
        "thirst": {"current": 75, "max": 100},
        "body_temperature": {"current": 37, "max": 42},
        "heart_rate": 72,
        "gravity": 1,
        "pressure": 1,
        "intoxication_level": 0,
    }
    environment = {
        "external_temperature": -42,
        "ambient_radiation_rate": 0,
        "breathable_atmosphere": False,
    }
    if scenario == "on_foot":
        frame["actor"] = {
            "vitals": vitals,
            "state": {"locomotion": "ACTOR_LOCOMOTION_STATE_ON_FOOT"},
            "environment": environment,
        }
        return frame

    quantum_state = (
        "QUANTUM_TRAVEL_STATE_ALIGNING"
        if scenario == "quantum_travel"
        else "QUANTUM_TRAVEL_STATE_IDLE"
    )
    frame["vehicle"] = {
        "state": {
            "name": "RSI Aurora Mk I MR",
            "class_name": "RSI_Aurora_MR",
            "manufacturer": "Roberts Space Industries",
            "type": "VEHICLE_TYPE_SPACESHIP",
            "lights_enabled": True,
            "doors": {
                "open_state": "DOOR_OPEN_STATE_CLOSED",
                "lock_state": "DOOR_LOCK_STATE_UNLOCKED",
            },
            "flight": {
                "state": {
                    "is_landed": False,
                    "gear": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED",
                    "vtol": "VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED",
                },
                "settings": {
                    "ifcs_coupled": {"enabled": True, "active": True},
                    "ifcs_g_safe": {"enabled": True, "active": True},
                },
                "instruments": {
                    "speed": speed,
                    "hydrogen_fuel": 0.82,
                    "quantum_fuel": 0.5,
                    "g_meter": {"current": 1.2, "max": 3.4},
                    "boost": {"engaged": False, "output": 0, "reserves": 0.9, "critical": False},
                    "altitude": 12000.0,
                    "radar_altitude": 1417.0,
                    "heading": 271.5,
                },
            },
            "power": {
                "powerplants": True,
                "engines": True,
                "weapons": True,
                "coolers": True,
                "life_support": True,
                "gravity_generators": True,
                "sensors": True,
                "shield_generators": True,
                "shield_emitters": True,
            },
            "shields": {"level": 0.85, "faces": [0.9, 0.8, 0.85, 0.85]},
            "health": 0.95,
            "master_mode": {"mode": "VEHICLE_MASTER_MODE_SCM", "spooled": True},
            "quantum_travel": {
                "state": quantum_state,
                "spool_ratio": 0.5 if scenario == "quantum_travel" else 0,
                "calibration_ratio": 0.4 if scenario == "quantum_travel" else 0,
                "destination": {"id": "stan1", "display_name": "Hurston"},
                "eta_seconds": 42 if scenario == "quantum_travel" else 0,
                "remaining_distance_m": 12000 if scenario == "quantum_travel" else 0,
            },
        }
    }
    frame["actor"] = {
        "vitals": vitals,
        "state": {
            "locomotion": "ACTOR_LOCOMOTION_STATE_SEATED",
            "operator_mode": OPERATOR_MODES[scenario],
            "seat_name": "Pilot",
        },
        "environment": environment,
    }
    frame["weapons"] = {
        "settings": {"gimbals_locked": False},
        "preset_index": 0,
        "preset_name": "All Weapons",
    }
    if scenario == "turret":
        frame["turret"] = {"light_amplification": True}
    return frame


class E2EHarness:
    def __init__(self) -> None:
        ui_packs_dir, ui_pack_settings_dir = prepare_ui_pack_fixture_dirs()
        options = ServiceOptions(
            listeners=ListenerSettings(
                panel_host="127.0.0.1",
                panel_port=PANEL_PORT,
                admin_host="127.0.0.1",
                admin_port=ADMIN_PORT,
                lan_hosts=("127.0.0.1",),
            ),
            session_ttl_seconds=8 * 3600,
            pairing_window_seconds=120,
            ui_packs_dir=ui_packs_dir,
            ui_pack_settings_dir=ui_pack_settings_dir,
        )
        self.clock = datetime.now(UTC)
        self.service = RemoteService(options=options, now_fn=lambda: self.clock)
        self.transport = FakeActionTransport()
        self.sequence = 0
        self.virtual_time = START_TIME
        self.speed = 150.0
        self.service.set_action_transport(self.transport)
        self.service.handle_source_event(ConnectionOpened("conn-e2e", self.clock))
        self.apply_scenario("ship_flight")

    def advance_clock(self, milliseconds: int) -> datetime:
        self.clock = self.clock + timedelta(milliseconds=max(0, milliseconds))
        return self.clock

    def _next_frame(self, scenario: str) -> FrameReceived:
        self.sequence += 1
        self.speed = round(self.speed + 0.5, 1)
        self.virtual_time = self.virtual_time + timedelta(seconds=2)
        return FrameReceived(
            frame=build_frame(scenario, self.sequence, self.speed),
            received_at=self.virtual_time,
        )

    def apply_scenario(self, scenario: str) -> str | None:
        if scenario not in SCENARIOS:
            raise ValueError(f"未知场景：{scenario}")
        # 两帧跨过进入防抖与最小保持，确保上下文切换产生事件。
        self.service.handle_source_event(self._next_frame(scenario))
        self.service.handle_source_event(self._next_frame(scenario))
        return self.service.context.current_context_id


def create_control_app(harness: E2EHarness) -> FastAPI:
    app = FastAPI(title="sc-remote e2e control", docs_url=None, redoc_url=None, openapi_url=None)

    @app.post("/scenario/{name}")
    async def scenario(name: str) -> JSONResponse:
        try:
            context = harness.apply_scenario(name)
        except ValueError as exc:
            return JSONResponse(status_code=404, content={"error": str(exc)})
        return JSONResponse(content={"context_id": context})

    @app.post("/transport/{status}")
    async def transport_status(status: int) -> JSONResponse:
        harness.transport.status = status
        return JSONResponse(content={"status": status})

    @app.post("/clock/advance/{milliseconds}")
    async def clock_advance(milliseconds: int) -> JSONResponse:
        now = harness.advance_clock(milliseconds)
        return JSONResponse(content={"now": now.isoformat()})

    @app.get("/state")
    async def state() -> JSONResponse:
        return JSONResponse(
            content={
                "context_id": harness.service.context.current_context_id,
                "state_version": harness.service.normalizer.state_version,
                "sequence": harness.sequence,
                "action_calls": len(harness.transport.calls),
            }
        )

    return app


async def serve_all() -> None:
    harness = E2EHarness()
    panel_app = create_panel_app(harness.service, static_dir=WEB_DIST)
    admin_app = create_admin_app(harness.service)
    control_app = create_control_app(harness)
    configs = [
        uvicorn.Config(
            panel_app, host="127.0.0.1", port=PANEL_PORT, log_level="warning", lifespan="on"
        ),
        uvicorn.Config(
            admin_app, host="127.0.0.1", port=ADMIN_PORT, log_level="warning", lifespan="on"
        ),
        uvicorn.Config(
            control_app, host="127.0.0.1", port=CONTROL_PORT, log_level="warning", lifespan="on"
        ),
    ]
    servers = [uvicorn.Server(config) for config in configs]
    await asyncio.gather(*(server.serve() for server in servers))


if __name__ == "__main__":
    asyncio.run(serve_all())
