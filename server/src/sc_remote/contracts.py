"""契约 schema 加载与消息校验。"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

import jsonschema
from jsonschema import Draft202012Validator

REPO_ROOT = Path(__file__).resolve().parents[3]
SCHEMA_PATH = REPO_ROOT / "contracts" / "v1" / "messages.schema.json"
EXAMPLES_DIR = REPO_ROOT / "contracts" / "v1" / "examples"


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
    return Draft202012Validator(schema)


def validate_message(message: Any) -> None:
    """校验单条契约消息；失败时抛出含 JSON 路径的 ContractViolation。"""
    errors = sorted(get_validator().iter_errors(message), key=lambda err: list(err.path))
    if not errors:
        return
    first = errors[0]
    path = "/".join(str(part) for part in first.path) or "<root>"
    raise ContractViolation(f"契约消息不合法（{path}）：{first.message}")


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
