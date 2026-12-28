from __future__ import annotations

from pathlib import Path

import pytest
from sc_remote.config import (
    PassphraseError,
    load_settings,
    parse_env_file,
    parse_passphrase,
)
from sc_remote.network import detect_lan_hosts


def test_parse_passphrase_rules_and_hidden_display() -> None:
    assert parse_passphrase(None) is None
    assert parse_passphrase("   ") is None
    secret = parse_passphrase("  abc-123  ")
    assert secret is not None
    assert secret.reveal() == "abc-123"
    assert "abc-123" not in repr(secret)
    assert "abc-123" not in str(secret)
    assert "***" in repr(secret)

    with pytest.raises(PassphraseError):
        parse_passphrase("x" * 129)
    with pytest.raises(PassphraseError):
        parse_passphrase("bad\u00e9")
    with pytest.raises(PassphraseError):
        parse_passphrase("bad\npass")
    assert parse_passphrase("x" * 128) is not None


def test_parse_env_file(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join(
            [
                "# comment",
                "",
                " SC_REMOTE_GAME_PASSPHRASE = '  spaced  ' ",
                'SC_REMOTE_PANEL_PORT="9000"',
                "IGNORED_LINE",
            ]
        ),
        encoding="utf-8",
    )
    values = parse_env_file(env_file)
    assert values["SC_REMOTE_GAME_PASSPHRASE"] == "  spaced  "
    assert values["SC_REMOTE_PANEL_PORT"] == "9000"
    assert "IGNORED_LINE" not in values
    assert parse_env_file(tmp_path / "missing.env") == {}


def test_load_settings_env_overrides_file(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "\n".join(
            [
                "SC_REMOTE_GAME_PASSPHRASE=file-secret",
                "SC_REMOTE_PANEL_PORT=9000",
                "SC_REMOTE_GAME_ENDPOINT=127.0.0.1:2943",
            ]
        ),
        encoding="utf-8",
    )
    settings = load_settings(
        environ={
            "SC_REMOTE_GAME_PASSPHRASE": " env-secret ",
            "SC_REMOTE_ADMIN_PORT": "9001",
            "SC_REMOTE_LAN_HOSTS": "192.168.8.10, 192.168.8.11",
            "SC_REMOTE_RECORD_PATH": str(tmp_path / "rec.jsonl"),
            "SC_REMOTE_THEME_DIR": str(tmp_path / "themes"),
            "SC_REMOTE_SESSION_TTL_SECONDS": "60",
            "SC_REMOTE_PAIRING_WINDOW_SECONDS": "30",
            "SC_REMOTE_MAX_CLIENT_QUEUE": "16",
        },
        env_path=env_file,
    )
    assert settings.game_passphrase is not None
    assert settings.game_passphrase.reveal() == "env-secret"
    assert settings.panel_port == 9000
    assert settings.admin_port == 9001
    assert settings.game_endpoint == "127.0.0.1:2943"
    assert settings.lan_hosts == ("192.168.8.10", "192.168.8.11")
    assert settings.record_path == tmp_path / "rec.jsonl"
    assert settings.theme_dir == tmp_path / "themes"
    assert settings.session_ttl_seconds == 60
    assert settings.pairing_window_seconds == 30
    assert settings.max_client_queue == 16
    listeners = settings.listener_settings()
    assert listeners.panel_port == 9000
    assert listeners.lan_hosts == ("192.168.8.10", "192.168.8.11")


def test_load_settings_fallbacks_and_invalid_int() -> None:
    settings = load_settings(
        environ={"SC_TELEMETRY_PASSPHRASE": "legacy-secret"},
        env_path=Path("/nonexistent/.env"),
    )
    assert settings.game_endpoint == "127.0.0.1:2942"
    assert settings.panel_port == 8765
    assert settings.admin_port == 8766
    assert settings.game_passphrase is not None
    assert settings.game_passphrase.reveal() == "legacy-secret"
    assert isinstance(settings.lan_hosts, tuple)

    with pytest.raises(ValueError):
        load_settings(environ={"SC_REMOTE_PANEL_PORT": "abc"}, env_path=Path("/nonexistent/.env"))
    with pytest.raises(ValueError):
        load_settings(environ={"SC_REMOTE_PANEL_PORT": "0"}, env_path=Path("/nonexistent/.env"))


def test_detect_lan_hosts_returns_non_loopback_strings() -> None:
    hosts = detect_lan_hosts()
    assert isinstance(hosts, tuple)
    assert all(isinstance(host, str) and not host.startswith("127.") for host in hosts)
