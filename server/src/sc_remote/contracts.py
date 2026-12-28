"""契约 schema 加载与消息校验。"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import jsonschema
from jsonschema import Draft202012Validator, FormatChecker

from .integers import decimal64
from .timestamps import format_timestamp, parse_timestamp

REPO_ROOT = Path(__file__).resolve().parents[3]
SCHEMA_PATH = REPO_ROOT / "contracts" / "v2" / "messages.schema.json"
EXAMPLES_DIR = REPO_ROOT / "contracts" / "v2" / "examples"
_formats = FormatChecker()


@_formats.checks("date-time", raises=ValueError)
def _timestamp(value: object) -> bool:
    return not isinstance(value, str) or format_timestamp(parse_timestamp(value)) == value


@_formats.checks("uint64-decimal", raises=ValueError)
def _uint64(value: object) -> bool:
    return not isinstance(value, str) or decimal64(value, signed=False) == value


@_formats.checks("int64-decimal", raises=ValueError)
def _int64(value: object) -> bool:
    return not isinstance(value, str) or decimal64(value, signed=True) == value


class ContractViolation(ValueError):
    """消息不符合当前版本的 JSON schema。"""


@lru_cache(maxsize=1)
def load_schema() -> dict[str, Any]:
    with SCHEMA_PATH.open(encoding="utf-8") as handle:
        data: Any = json.load(handle)
    if not isinstance(data, dict):
        raise ContractViolation("契约 schema 顶层必须是对象")
    return data


@lru_cache(maxsize=1)
def get_validator() -> Draft202012Validator:
    schema = load_schema()
    Draft202012Validator.check_schema(schema)
    return Draft202012Validator(schema, format_checker=_formats)


def validate_message(message: Any) -> None:
    """校验 JSON 可序列化性、消息结构和单条消息内的跨字段约束。"""
    try:
        json.dumps(message, allow_nan=False)
    except ValueError, TypeError:
        raise ContractViolation("契约消息包含非有限数或无法序列化的值") from None

    error = next(get_validator().iter_errors(message), None)
    if error is not None:
        path = "/".join(str(part) for part in error.path) or "<root>"
        # 顶层 oneOf 的默认错误文本包含整条消息，不回显消息内容。
        raise ContractViolation(f"契约消息不合法（{path}）：{error.validator}")

    if message["type"] == "delta" and message["state_version"] != message["base_version"] + 1:
        raise ContractViolation("state_version 必须等于 base_version + 1")
    if "session" in message:
        session = message["session"]
        # 两个时间戳均已校验为定长、毫秒精度的 UTC 字符串。
        if session["expires_at"] <= session["issued_at"]:
            raise ContractViolation("session/expires_at 必须晚于 issued_at")


def load_example(name: str) -> Any:
    path = EXAMPLES_DIR / name
    with path.open(encoding="utf-8") as handle:
        data: Any = json.load(handle)
    return data


def assert_valid(message: Any) -> None:
    """校验并在失败时抛出 jsonschema 的原始错误（供外部调用兼容）。"""
    try:
        validate_message(message)
    except ContractViolation as exc:
        raise jsonschema.ValidationError(str(exc)) from exc
