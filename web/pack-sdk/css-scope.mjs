import postcss from "postcss";

const EXTERNAL_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const GLOBAL_SELECTOR = /(?:^|[\s>+~])(?:html|body|:root)(?=$|[\s.#:[>+~])/i;

function fontFamilyNames(value) {
  return value
    .split(",")
    .map((part) => part.trim().replace(/^['"]|['"]$/g, ""))
    .filter((part) => part.length > 0);
}

function applyScope(root, id, version) {
  const scopeId = `${id}@${version}`;
  const scopePrefix = `${id}-`;

  root.walkAtRules((atRule) => {
    const name = atRule.name.toLowerCase();
    if (name === "import") throw new Error(`包 CSS 不允许 @import：${id}`);
    if (name === "font-face") {
      atRule.walkDecls("font-family", (decl) => {
        const names = fontFamilyNames(decl.value);
        if (names.length !== 1 || !(names[0] ?? "").startsWith(scopePrefix)) {
          throw new Error(`@font-face 字体名必须以 ${scopePrefix} 开头：${id}`);
        }
      });
    }
  });

  root.walkDecls((decl) => {
    if (decl.value.includes("url(")) {
      for (const match of decl.value.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) {
        const target = match[1]?.trim() ?? "";
        if (target.startsWith("#")) continue;
        if (EXTERNAL_URL.test(target) || !target.startsWith("./")) {
          throw new Error(`包 CSS 只允许 ./ 相对资源 URL（${target}）：${id}`);
        }
      }
    }
  });

  root.walkRules((rule) => {
    const parent = rule.parent;
    if (parent?.type === "atrule" && parent.name.toLowerCase().endsWith("keyframes")) return;
    const selectors = rule.selectors;
    if (selectors.some((selector) => GLOBAL_SELECTOR.test(selector))) {
      throw new Error(`包 CSS 不允许全局选择器：${selectors.join(", ")}`);
    }
    rule.selectors = selectors.map((selector) => `[data-sc-ui-pack="${scopeId}"] ${selector}`);
  });
}

export function scopePackCss(css, id, version) {
  const root = postcss.parse(css);
  applyScope(root, id, version);
  return root.toString();
}

export function scopedPackCssPostcss(id, version) {
  return {
    postcssPlugin: "sc-remote-pack-css-scope",
    Once(root) {
      applyScope(root, id, version);
    },
  };
}

export function finalizePackCss(css, id) {
  const prefix = `${id}-`;
  const root = postcss.parse(css);
  const keyframes = new Map();
  root.walkAtRules((atRule) => {
    const name = atRule.name.toLowerCase();
    if (name !== "keyframes" && name !== "-webkit-keyframes") return;
    const original = atRule.params.trim();
    if (original.startsWith(prefix)) return;
    const renamed = `${prefix}${original}`;
    keyframes.set(original, renamed);
    atRule.params = renamed;
  });
  if (keyframes.size > 0) {
    root.walkDecls(/^animation(?:-name)?$/, (decl) => {
      let next = decl.value;
      for (const [original, renamed] of keyframes) {
        const escaped = original.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        next = next.replace(new RegExp(`(^|[\\s,])${escaped}(?=$|[\\s,])`, "g"), `$1${renamed}`);
      }
      decl.value = next;
    });
  }
  return root.toString();
}
