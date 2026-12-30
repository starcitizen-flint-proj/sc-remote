import postcss, { type AtRule, type Root, type Rule } from "postcss";

const EXTERNAL_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const GLOBAL_SELECTOR = /(?:^|[\s>+~])(?:html|body|:root)(?=$|[\s.#:[>+~])/i;

function fontFamilyNames(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim().replace(/^['"]|['"]$/g, ""))
    .filter((part) => part.length > 0);
}

/**
 * P0 原型用的包级 CSS 作用域插件：所有选择器挂在 `[data-sc-ui-pack="<id>@<version>"]`
 * 下；动画名加包名前缀并同步改写 animation 声明；拒绝全局选择器、@import 与外部 URL。
 */
export function scopePackCss(css: string, id: string, version: string): string {
  const root: Root = postcss.parse(css);
  applyScope(root, id, version);
  return root.toString();
}

function applyScope(root: Root, id: string, version: string): void {
  const scopeId = `${id}@${version}`;
  const scopePrefix = `${id}-`;

  root.walkAtRules((atRule) => {
    const name = atRule.name.toLowerCase();
    if (name === "import") {
      throw new Error(`包 CSS 不允许 @import：${id}`);
    }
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

  root.walkRules((rule: Rule) => {
    const parent = rule.parent as AtRule | Root | undefined;
    if (parent?.type === "atrule") {
      const parentName = (parent as AtRule).name.toLowerCase();
      if (parentName.endsWith("keyframes")) return;
    }
    const selectors = rule.selectors;
    if (selectors.some((selector) => GLOBAL_SELECTOR.test(selector))) {
      throw new Error(`包 CSS 不允许全局选择器：${selectors.join(", ")}`);
    }
    rule.selectors = selectors.map((selector) => `[data-sc-ui-pack="${scopeId}"] ${selector}`);
  });
}

/** 对打包后的完整 CSS 统一给 animation 名加包名前缀（跨文件收集 @keyframes）。 */
export function finalizePackCss(css: string, id: string): string {
  const prefix = `${id}-`;
  const root: Root = postcss.parse(css);
  const keyframes = new Map<string, string>();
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
        next = next.replace(
          new RegExp(`(^|[\\s,])${escaped}(?=$|[\\s,])`, "g"),
          `$1${renamed}`,
        );
      }
      decl.value = next;
    });
  }
  return root.toString();
}

export function scopedPackCssPostcss(id: string, version: string) {
  return {
    postcssPlugin: "sc-remote-poc-pack-css-scope",
    Once(root: Root) {
      applyScope(root, id, version);
    },
  };
}
