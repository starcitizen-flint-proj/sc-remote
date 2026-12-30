"""组件外观包静态 SVG 白名单（仅按图片加载，不插入 HTML）。"""

from __future__ import annotations

import re
import xml.etree.ElementTree as ET

SVG_NS = "http://www.w3.org/2000/svg"

ALLOWED_ELEMENTS = frozenset(
    {
        "svg",
        "g",
        "defs",
        "title",
        "desc",
        "path",
        "rect",
        "circle",
        "ellipse",
        "line",
        "polyline",
        "polygon",
        "linearGradient",
        "radialGradient",
        "stop",
        "clipPath",
        "mask",
    }
)

ALLOWED_ATTRIBUTES = frozenset(
    {
        "viewBox",
        "width",
        "height",
        "x",
        "y",
        "x1",
        "y1",
        "x2",
        "y2",
        "cx",
        "cy",
        "r",
        "rx",
        "ry",
        "d",
        "points",
        "fill",
        "stroke",
        "stroke-width",
        "stroke-linecap",
        "stroke-linejoin",
        "stroke-opacity",
        "stroke-dasharray",
        "stroke-dashoffset",
        "fill-opacity",
        "fill-rule",
        "opacity",
        "transform",
        "id",
        "offset",
        "stop-color",
        "stop-opacity",
        "gradientUnits",
        "clip-path",
        "mask",
        "preserveAspectRatio",
    }
)

FORBIDDEN_ATTRIBUTES = frozenset({"href", "xlink:href", "style", "src"})
_URL_INTERNAL = re.compile(r"^url\(#[A-Za-z_][A-Za-z0-9_.-]*\)$")
_EXTERNAL_MARKERS = ("javascript:", "http://", "https://", "//", "data:", "blob:")


def validate_svg_text(text: str) -> list[str]:
    """返回问题列表；空列表表示通过白名单。"""
    issues: list[str] = []
    upper = text.upper()
    if "<!DOCTYPE" in upper or "<!ENTITY" in upper:
        issues.append("不允许 DOCTYPE/ENTITY")
    try:
        root = ET.fromstring(text)
    except ET.ParseError:
        return [*issues, "不是合法 XML"]
    if root.tag not in (f"{{{SVG_NS}}}svg", "svg"):
        issues.append("根元素必须是 svg")

    for element in root.iter():
        tag = element.tag
        if not isinstance(tag, str):
            issues.append("包含非法节点")
            continue
        if tag.startswith("{"):
            namespace, _, local = tag[1:].partition("}")
            if namespace != SVG_NS:
                issues.append(f"不允许命名空间：{namespace}")
                continue
        else:
            local = tag
        if local not in ALLOWED_ELEMENTS:
            issues.append(f"不允许元素：{local}")
        for raw_name, value in element.attrib.items():
            if raw_name.startswith("{"):
                issues.append(f"不允许命名空间属性：{raw_name}")
                continue
            if raw_name.startswith("on"):
                issues.append(f"不允许事件属性：{raw_name}")
                continue
            if raw_name in FORBIDDEN_ATTRIBUTES:
                issues.append(f"不允许属性：{raw_name}")
                continue
            if raw_name not in ALLOWED_ATTRIBUTES:
                issues.append(f"不允许属性：{raw_name}")
                continue
            lowered = value.strip().lower()
            if any(marker in lowered for marker in _EXTERNAL_MARKERS):
                issues.append(f"属性 {raw_name} 含外部引用")
                continue
            if "url(" in lowered and _URL_INTERNAL.fullmatch(lowered) is None:
                issues.append(f"属性 {raw_name} 只允许内部 url(#id)")
        if (
            local in ("title", "desc")
            and element.text
            and ("<" in element.text or ">" in element.text)
        ):
            issues.append(f"{local} 文本不允许标签摘要")
    return issues
