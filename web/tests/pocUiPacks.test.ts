// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";

import {
  finalizePackCss,
  scopePackCss,
} from "../pack-poc/scripts/css-scope";
import { validateResolvedManifest, vueVersionCompatible } from "../src/poc/ui-packs/loader";
import { buildValueViewModel } from "../src/poc/ui-packs/models";

const PACK_ID = "demo-pack";
const REVISION = "abc123abc123";

function rawManifest(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const base = `/api/ui-packs/${PACK_ID}/${REVISION}/assets`;
  return {
    api_version: 1,
    id: PACK_ID,
    revision: REVISION,
    name: "测试包",
    version: "1.0.0",
    vue: "^3.5.0",
    components: ["value@1"],
    entry: `${base}/pack.js`,
    styles: [`${base}/pack.css`],
    assets: { "assets/emblem.svg": `${base}/assets/emblem.svg` },
    settings: { glow: 0.5, accent: "#4aa8ff", scanlines: true, font: "poc" },
    ...overrides,
  };
}

describe("P0 外观包协议校验", () => {
  it("接受合法清单并冻结公开参数", () => {
    const manifest = validateResolvedManifest(rawManifest(), {
      packId: PACK_ID,
      revision: REVISION,
    });
    expect(manifest.id).toBe(PACK_ID);
    expect(manifest.revision).toBe(REVISION);
    expect(manifest.components).toEqual(["value@1"]);
    expect(manifest.styles).toEqual([`/api/ui-packs/${PACK_ID}/${REVISION}/assets/pack.css`]);
    expect(Object.isFrozen(manifest.settings)).toBe(true);
    expect(manifest.settings).toEqual({
      glow: 0.5,
      accent: "#4aa8ff",
      scanlines: true,
      font: "poc",
    });
  });

  it("拒绝身份、API 版本、Vue 版本、跨源 URL 与非法参数", () => {
    const context = { packId: PACK_ID, revision: REVISION };
    const expectCode = (overrides: Record<string, unknown>, code: string) => {
      try {
        validateResolvedManifest(rawManifest(overrides), context);
        throw new Error("expected failure");
      } catch (error) {
        expect((error as { code?: string }).code).toBe(code);
      }
    };
    expectCode({ id: "other-pack" }, "manifest_identity_mismatch");
    expectCode({ api_version: 2 }, "unsupported_api_version");
    expectCode({ vue: "^4.0.0" }, "vue_version_incompatible");
    expectCode({ entry: "https://example.com/pack.js" }, "invalid_entry_url");
    expectCode({ entry: "/api/ui-packs/other/abc/assets/pack.js" }, "invalid_entry_url");
    expectCode({ styles: ["/api/ui-packs/demo-pack/x/assets/pack.css"] }, "invalid_style_url");
    expectCode({ components: [] }, "invalid_components");
    expectCode({ components: ["value@1", "value@1"] }, "invalid_components");
    expectCode({ settings: { glow: Number.NEGATIVE_INFINITY } }, "invalid_setting_value");
  });

  it("按受测 Vue 范围判断兼容性", () => {
    expect(vueVersionCompatible("^3.5.0", "3.5.48")).toBe(true);
    expect(vueVersionCompatible("3.5.48", "3.5.48")).toBe(true);
    expect(vueVersionCompatible("3.5.47", "3.5.48")).toBe(false);
    expect(vueVersionCompatible("^3.6.0", "3.5.48")).toBe(false);
    expect(vueVersionCompatible("^4.0.0", "3.5.48")).toBe(false);
    expect(vueVersionCompatible("invalid", "3.5.48")).toBe(false);
  });
});

describe("P0 包级 CSS 作用域", () => {
  it("为所有选择器加包作用域前缀，并统一改写动画名", () => {
    const scoped = scopePackCss(
      `.box { color: red; background: url("./assets/tex.png"); }
       .box::after { animation: spin 1s linear infinite; }`,
      "demo-pack",
      "1.0.0",
    );
    expect(scoped).toContain('[data-sc-ui-pack="demo-pack@1.0.0"] .box');
    expect(scoped).toContain("url(\"./assets/tex.png\")");
    const finalized = finalizePackCss(
      `${scoped}\n@keyframes spin { to { transform: rotate(360deg); } }`,
      "demo-pack",
    );
    expect(finalized).toContain("@keyframes demo-pack-spin");
    expect(finalized).toContain("animation: demo-pack-spin 1s linear infinite");
  });

  it("拒绝全局选择器、远程 URL、@import 与未加前缀的字体", () => {
    expect(() => scopePackCss("body { color: red; }", "demo-pack", "1.0.0")).toThrow();
    expect(() => scopePackCss(":root { color: red; }", "demo-pack", "1.0.0")).toThrow();
    expect(() =>
      scopePackCss('.box { background: url("https://example.com/a.png"); }', "demo-pack", "1.0.0"),
    ).toThrow();
    expect(() => scopePackCss('@import "./other.css";', "demo-pack", "1.0.0")).toThrow();
    expect(() =>
      scopePackCss(
        '@font-face { font-family: "other-font"; src: url("./assets/a.woff2"); }',
        "demo-pack",
        "1.0.0",
      ),
    ).toThrow();
  });
});

describe("P0 数值视图模型", () => {
  const config = {
    label: "速度",
    unit: "m/s",
    precision: 1,
    multiply: 2,
    warning_lamp: {
      enabled: true,
      ranges: [
        { value: 100, color: "Positive" },
        { value: 200, color: "Critical" },
      ],
    },
  };
  const binding = { path: "vehicle.flight.instruments.speed" };
  const style = { background: true, border: false };

  it("按精度与倍率格式化，原值判断警示区间", () => {
    const model = buildValueViewModel(
      config,
      binding,
      { frame: { stale: false }, vehicle: { flight: { instruments: { speed: 90 } } } },
      style,
    );
    expect(model.valueText).toBe("180.0");
    expect(model.valid).toBe(true);
    expect(model.lampColor).toBe("Positive");
  });

  it("缺失、非数值与 STALE 统一输出 -- 且不显示警示灯", () => {
    const missing = buildValueViewModel(config, binding, null, style);
    expect(missing.valueText).toBe("--");
    expect(missing.valid).toBe(false);
    expect(missing.lampColor).toBeNull();
    const stale = buildValueViewModel(
      config,
      binding,
      { frame: { stale: true }, vehicle: { flight: { instruments: { speed: 90 } } } },
      style,
    );
    expect(stale.valueText).toBe("--");
    expect(stale.stale).toBe(true);
    expect(stale.lampColor).toBeNull();
  });
});
