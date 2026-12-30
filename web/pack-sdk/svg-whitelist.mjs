const SVG_NS = "http://www.w3.org/2000/svg";
const ALLOWED_ELEMENTS = new Set([
  "svg","g","defs","title","desc","path","rect","circle","ellipse","line","polyline","polygon",
  "linearGradient","radialGradient","stop","clipPath","mask",
]);
const ALLOWED_ATTRIBUTES = new Set([
  "viewBox","width","height","x","y","x1","y1","x2","y2","cx","cy","r","rx","ry","d","points",
  "fill","stroke","stroke-width","stroke-linecap","stroke-linejoin","stroke-opacity",
  "stroke-dasharray","stroke-dashoffset","fill-opacity","fill-rule","opacity","transform",
  "id","offset","stop-color","stop-opacity","gradientUnits","clip-path","mask","preserveAspectRatio",
]);
const FORBIDDEN_ATTRIBUTES = new Set(["href","xlink:href","style","src"]);
const URL_INTERNAL = /^url\(#[A-Za-z_][A-Za-z0-9_.-]*\)$/;
const EXTERNAL_MARKERS = ["javascript:", "http://", "https://", "//", "data:", "blob:"];

export function validateSvgText(text) {
  const issues = [];
  const upper = text.toUpperCase();
  if (upper.includes("<!DOCTYPE") || upper.includes("<!ENTITY")) issues.push("不允许 DOCTYPE/ENTITY");
  const cleaned = text.replace(/<!--[\s\S]*?-->/g, "");
  const tagPattern = /<\s*(\/?)\s*([A-Za-z][\w:.-]*)([^>]*)>/g;
  const root = /<\s*([A-Za-z][\w:.-]*)/.exec(cleaned);
  if (!root || root[1] !== "svg") issues.push("根元素必须是 svg");
  for (const match of cleaned.matchAll(tagPattern)) {
    const closing = match[1] === "/";
    const tag = match[2] ?? "";
    if (tag.includes(":")) {
      issues.push(`不允许命名空间元素：${tag}`);
      continue;
    }
    if (!ALLOWED_ELEMENTS.has(tag)) issues.push(`不允许元素：${tag}`);
    if (closing) continue;
    const attrs = match[3] ?? "";
    if (attrs.trim().startsWith("xmlns") && tag === "svg") {
      // 根 xmlns 由正则拆分可能混入属性串，逐属性解析时处理
    }
    const attrPattern = /([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
    for (const attr of attrs.matchAll(attrPattern)) {
      const name = attr[1] ?? "";
      const value = attr[3] ?? attr[4] ?? "";
      if (name === "xmlns" && tag === "svg" && value === SVG_NS) continue;
      if (name.includes(":")) {
        issues.push(`不允许命名空间属性：${name}`);
        continue;
      }
      if (name.startsWith("on")) {
        issues.push(`不允许事件属性：${name}`);
        continue;
      }
      if (FORBIDDEN_ATTRIBUTES.has(name)) {
        issues.push(`不允许属性：${name}`);
        continue;
      }
      if (!ALLOWED_ATTRIBUTES.has(name)) {
        issues.push(`不允许属性：${name}`);
        continue;
      }
      const lowered = value.trim().toLowerCase();
      if (EXTERNAL_MARKERS.some((marker) => lowered.includes(marker))) {
        issues.push(`属性 ${name} 含外部引用`);
      } else if (lowered.includes("url(") && !URL_INTERNAL.test(lowered)) {
        issues.push(`属性 ${name} 只允许内部 url(#id)`);
      }
    }
  }
  if (/<\s*script/i.test(cleaned)) issues.push("不允许脚本");
  return [...new Set(issues)];
}
