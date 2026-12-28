"""服务端 Context Engine（纯领域，不依赖 Web 框架，不引用动作链路）。

保留自定义场景能力：引擎不接受固定上下文列表，所有场景都以 ContextRule
（id、优先级、只读匹配谓词、防抖、最小保持、是否可越过最小保持）注册；
内置 8 个场景由 context_rules.py 作为默认规则提供。

时间基准使用帧到达时间 received_at（不是墙钟），保证回放/Mock 可重现。
"""

from __future__ import annotations

import re
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, Literal

from .timestamps import TimestampError, format_timestamp

CONTEXT_ID_RE = re.compile(r"^[a-z][a-z0-9_]{0,47}$")
TransitionReason = Literal["initial", "entered", "priority", "debounced", "restored"]


@dataclass(frozen=True, slots=True)
class ContextRule:
    """一个场景上下文的声明式规则；matches 只读规范化状态，不得有任何副作用。"""

    context_id: str
    priority: int
    matches: Callable[[Mapping[str, Any]], bool]
    enter_debounce_ms: int = 0
    min_hold_ms: int = 0
    preempts_min_hold: bool = False

    def __post_init__(self) -> None:
        if not CONTEXT_ID_RE.fullmatch(self.context_id):
            raise ValueError(f"非法 context_id：{self.context_id!r}（需符合契约 contextId 格式）")
        if not 0 <= self.priority <= 100:
            raise ValueError("priority 必须在 0..100 之间")
        if self.enter_debounce_ms < 0 or self.min_hold_ms < 0:
            raise ValueError("enter_debounce_ms/min_hold_ms 不能为负")
        if not callable(self.matches):
            raise TypeError("matches 必须是可调用谓词")


@dataclass(frozen=True, slots=True)
class ContextTransition:
    context_id: str
    previous_context_id: str | None
    priority: int
    reason: TransitionReason
    state_version: int
    occurred_at: datetime
    game_connection_id: str

    def to_message(self) -> dict[str, Any]:
        """转为契约 `context.changed` 消息形状（字段与 contracts/v2/messages.schema.json 对齐）。"""
        try:
            occurred_at = format_timestamp(self.occurred_at)
        except TimestampError as exc:  # pragma: no cover - 构造时已校验时区
            raise ValueError(str(exc)) from exc
        message: dict[str, Any] = {
            "schema_version": 2,
            "type": "context.changed",
            "game_connection_id": self.game_connection_id,
            "state_version": self.state_version,
            "context_id": self.context_id,
            "priority": self.priority,
            "reason": self.reason,
            "occurred_at": occurred_at,
        }
        if self.previous_context_id is not None:
            message["previous_context_id"] = self.previous_context_id
        return message


def _elapsed_ms(start: datetime, end: datetime) -> float:
    return max(0.0, (end - start) / timedelta(milliseconds=1))


class ContextEngine:
    """按优先级/防抖/最小保持推导当前场景并产出 `context.changed`。

    状态机规则：
    1. 每帧计算所有 matches 为真的规则，取 priority 最高者（同优先级按注册顺序先者）为目标；
    2. 当前无上下文时，首个目标立即以 reason=initial 切换（不等防抖）；
    3. 目标与当前不同：目标需连续保持 enter_debounce_ms，且当前上下文已满足 min_hold_ms
       （或目标规则 preempts_min_hold=True）；目标中途消失则清空待定计时；
    4. 切换原因：
       - initial：连接内首次建立上下文；或新订阅者补发当前上下文；
       - priority：目标优先级高于当前（当前被挂起，压入挂起栈）；
       - restored：目标等于挂起栈顶（此前被高优先级抢占的上下文恢复）；
       - entered：其它正常切换（清空挂起栈）；
       - debounced：契约保留枚举值，v1 不产出；
    5. 没有任何候选时保持当前上下文，不产生事件；
    6. 断线/新连接时清空当前上下文、挂起栈与待定计时；新连接首事件 reason=initial。
    """

    def __init__(
        self,
        rules: Iterable[ContextRule] = (),
        *,
        connection_id: str | None = None,
    ) -> None:
        self._rules: dict[str, ContextRule] = {}
        self._connection_id = connection_id
        self._current: ContextRule | None = None
        self._current_since: datetime | None = None
        self._pending_id: str | None = None
        self._pending_since: datetime | None = None
        self._suspended: list[str] = []
        for rule in rules:
            self.register(rule)

    def register(self, rule: ContextRule, *, replace: bool = False) -> None:
        if not isinstance(rule, ContextRule):
            raise TypeError("必须注册 ContextRule")
        if rule.context_id in self._rules and not replace:
            raise ValueError(f"context_id 已注册：{rule.context_id}")
        self._rules[rule.context_id] = rule
        if self._current is not None and self._current.context_id in self._rules:
            self._current = self._rules[self._current.context_id]
        if self._pending_id is not None and self._pending_id not in self._rules:
            self._pending_id = None
            self._pending_since = None

    @property
    def rules(self) -> tuple[ContextRule, ...]:
        return tuple(self._rules.values())

    @property
    def connection_id(self) -> str | None:
        return self._connection_id

    @property
    def current_context_id(self) -> str | None:
        return self._current.context_id if self._current is not None else None

    @property
    def suspended_context_ids(self) -> tuple[str, ...]:
        return tuple(self._suspended)

    # --- 连接生命周期 ---
    def connection_opened(self, connection_id: str) -> None:
        if not connection_id:
            raise ValueError("connection_id 不能为空")
        self._connection_id = connection_id
        self._reset_context()

    def connection_closed(self) -> None:
        self._connection_id = None
        self._reset_context()

    def _reset_context(self) -> None:
        self._current = None
        self._current_since = None
        self._pending_id = None
        self._pending_since = None
        self._suspended.clear()

    def replay_for_subscriber(
        self, state_version: int, occurred_at: datetime
    ) -> dict[str, Any] | None:
        """新订阅者已有当前上下文时补发一条只发给该订阅者的 initial 事件。"""
        if self._current is None or self._connection_id is None:
            return None
        if not isinstance(state_version, int) or state_version < 0:
            raise ValueError("state_version 必须是非负整数")
        if occurred_at.tzinfo is None:
            raise ValueError("occurred_at 必须是带时区的时间")
        return ContextTransition(
            context_id=self._current.context_id,
            previous_context_id=None,
            priority=self._current.priority,
            reason="initial",
            state_version=state_version,
            occurred_at=occurred_at,
            game_connection_id=self._connection_id,
        ).to_message()

    # --- 每帧观察 ---
    def observe(
        self,
        state: Mapping[str, Any],
        state_version: int,
        occurred_at: datetime,
    ) -> list[ContextTransition]:
        if self._connection_id is None:
            raise RuntimeError("observe 前必须先 connection_opened 或提供 connection_id")
        if not isinstance(state, Mapping):
            raise TypeError("state 必须是映射")
        if not isinstance(state_version, int) or state_version < 0:
            raise ValueError("state_version 必须是非负整数")
        if occurred_at.tzinfo is None:
            raise ValueError("occurred_at 必须是带时区的时间")

        target = self._pick_target(state)
        if self._current is None:
            if target is None:
                return []
            return [
                self._switch(
                    target,
                    previous=None,
                    reason="initial",
                    state_version=state_version,
                    occurred_at=occurred_at,
                )
            ]

        if target is None:
            self._clear_pending()
            return []
        if target.context_id == self._current.context_id:
            self._clear_pending()
            return []

        if self._pending_id != target.context_id or self._pending_since is None:
            self._pending_id = target.context_id
            self._pending_since = occurred_at
        since = self._pending_since
        debounce_ok = _elapsed_ms(since, occurred_at) >= target.enter_debounce_ms
        hold_ok = self._current_since is not None and (
            _elapsed_ms(self._current_since, occurred_at) >= self._current.min_hold_ms
            or target.preempts_min_hold
        )
        if not (debounce_ok and hold_ok):
            return []

        current = self._current
        if target.priority > current.priority:
            reason: TransitionReason = "priority"
            self._suspended.append(current.context_id)
        elif self._suspended and self._suspended[-1] == target.context_id:
            reason = "restored"
            self._suspended.pop()
        else:
            reason = "entered"
            self._suspended.clear()
        return [
            self._switch(
                target,
                previous=current.context_id,
                reason=reason,
                state_version=state_version,
                occurred_at=occurred_at,
            )
        ]

    def _pick_target(self, state: Mapping[str, Any]) -> ContextRule | None:
        best: ContextRule | None = None
        for rule in self._rules.values():
            if not rule.matches(state):
                continue
            if best is None or rule.priority > best.priority:
                best = rule
        return best

    def _switch(
        self,
        target: ContextRule,
        *,
        previous: str | None,
        reason: TransitionReason,
        state_version: int,
        occurred_at: datetime,
    ) -> ContextTransition:
        self._current = target
        self._current_since = occurred_at
        self._clear_pending()
        assert self._connection_id is not None
        return ContextTransition(
            context_id=target.context_id,
            previous_context_id=previous,
            priority=target.priority,
            reason=reason,
            state_version=state_version,
            occurred_at=occurred_at,
            game_connection_id=self._connection_id,
        )

    def _clear_pending(self) -> None:
        self._pending_id = None
        self._pending_since = None
