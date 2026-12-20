"""协议帧与连接事件的独立 JSONL 录制（规范化之前）。"""

from __future__ import annotations

import threading
from pathlib import Path
from typing import TextIO

from .telemetry import SourceEvent, dump_source_line


class JsonlRecorder:
    """把来源事件逐行写入本地 JSONL；不包含口令或会话秘密。"""

    def __init__(self, path: Path) -> None:
        self.path = path
        self._lock = threading.Lock()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._handle: TextIO = self.path.open("w", encoding="utf-8")
        # 句柄在 close() 时关闭；类型检查用 TextIO 描述。

    def record(self, event: SourceEvent) -> None:
        line = dump_source_line(event)
        with self._lock:
            self._handle.write(line + "\n")
            self._handle.flush()

    def close(self) -> None:
        with self._lock:
            if not self._handle.closed:
                self._handle.close()

    def __enter__(self) -> JsonlRecorder:
        return self

    def __exit__(self, *_: object) -> None:
        self.close()
