/* web/design 正式对照页共用脚本：仅负责主题色板切换，不承载最终实现逻辑 */
(function () {
  const THEMES = [
    ["AEGS", "#6cb8c7", "#ddf0f4", "#63f6ff", "#00ff00", "#fffd6c", "#db193b", "#253d42", "#1a1a1a"],
    ["ANVL", "#36ffd0", "#86e3fc", "#5ca9de", "#76d96e", "#ffea53", "#fa1b1f", "#132d44", "#08111c"],
    ["ARGO", "#f16604", "#c0dec2", "#887d1c", "#59ff65", "#ffd726", "#db3432", "#21292b", "#181b1b"],
    ["BANU", "#ff4300", "#ffffc9", "#eef73d", "#21ab64", "#fecf21", "#d31f5c", "#48170c", "#11090f"],
    ["CNOU", "#ebfafb", "#efefef", "#dbf73d", "#4fb12e", "#fed352", "#ed3132", "#252d31", "#080919"],
    ["CRUS", "#0084dd", "#d3deea", "#0be3f9", "#51b267", "#fee752", "#ce2127", "#373a3d", "#000657"],
    ["DEFAULT", "#b3e5fc", "#e8edf2", "#4aa8ff", "#4cc38a", "#f0b429", "#e5544b", "#526675", "#080808"],
    ["DRAK", "#ff9e39", "#ffffe0", "#f3504d", "#cfd300", "#ff9e39", "#fd3326", "#140d05", "#261b0a"],
    ["ESPR", "#f70c2d", "#fffefd", "#788ca7", "#52b187", "#fee752", "#ce2127", "#2b3135", "#0f1014"],
    ["GAMA", "#a56dfd", "#fffefd", "#71def7", "#52b167", "#fee752", "#ce2127", "#331e53", "#110d24"],
    ["GAMA_2026", "#a56dfd", "#fffefd", "#71def7", "#52b167", "#fee752", "#ce2127", "#331e53", "#110d24"],
    ["GREY", "#7ebf3f", "#e3ffe0", "#7ebf3f", "#7ebf3f", "#ffff00", "#c1342b", "#051406", "#000a00"],
    ["GRIN", "#93caa0", "#fffefd", "#fcf19e", "#52b167", "#fee752", "#f93838", "#302f21", "#120d1b"],
    ["KRIG", "#dddbb7", "#48e4ac", "#48e4ac", "#51b267", "#fee752", "#ce2127", "#1e261e", "#161f19"],
    ["MISC", "#c2a957", "#fffefd", "#00d7c8", "#40e031", "#ffe100", "#ff0049", "#281b16", "#1b1a17"],
    ["MRAI", "#4488ea", "#fffefd", "#20edf8", "#52b167", "#fee752", "#ce2127", "#262c56", "#0e0e2e"],
    ["MRAI_2025", "#2e7797", "#fffefd", "#58e4ff", "#51b267", "#fee752", "#fc3333", "#1a1a35", "#10102f"],
    ["ORIG", "#77a9f4", "#fffefd", "#78b0de", "#78c263", "#e0e675", "#ea7b61", "#202020", "#172232"],
    ["ORIG_2026", "#a1ccff", "#fffefc", "#77153d", "#41c889", "#f9f871", "#d11562", "#202020", "#0e1213"],
    ["RSI", "#918dd1", "#fffefd", "#f19220", "#60bc59", "#fee777", "#f26722", "#2c3560", "#0e1213"],
    ["RSI_2025", "#aba7d5", "#fffefd", "#ff9300", "#00b462", "#ffe856", "#ff3535", "#233261", "#040a0b"],
    ["TMBL", "#ee4925", "#fffefd", "#13b4e3", "#34a85e", "#eabc31", "#db0035", "#2d424b", "#0e0909"],
    ["VNCL", "#b982fb", "#e3d0f9", "#9ea8f9", "#c9ff91", "#ffbb00", "#f50900", "#2d2438", "#302142"],
    ["XNAA", "#2b92cc", "#f9faf7", "#a0d223", "#27a84a", "#e7ab22", "#be2626", "#0e3649", "#111f19"],
  ].map(([id, base, bright, accent1, positive, moderate, critical, disabled, bg]) => ({
    id, base, bright, accent1, positive, moderate, critical, disabled, bg,
  }));

  function liftHex(hex, amount) {
    return "#" + [1, 3, 5].map((i) =>
      Math.min(255, parseInt(hex.slice(i, i + 2), 16) + amount).toString(16).padStart(2, "0")
    ).join("");
  }

  function applyTheme(theme) {
    const root = document.documentElement;
    root.style.setProperty("--bg", theme.bg);
    root.style.setProperty("--base", theme.base);
    root.style.setProperty("--bright", theme.bright);
    root.style.setProperty("--accent1", theme.accent1);
    root.style.setProperty("--positive", theme.positive);
    root.style.setProperty("--moderate", theme.moderate);
    root.style.setProperty("--critical", theme.critical);
    root.style.setProperty("--disabled", theme.disabled);
    // 特殊派生色：Background + (14, 14, 14)
    root.style.setProperty("--data-surface", liftHex(theme.bg, 14));
  }

  function initThemeSelect() {
    const select = document.getElementById("theme-select");
    if (!select) return;
    select.innerHTML = THEMES.map((t) => `<option value="${t.id}">${t.id}</option>`).join("");
    select.value = "DEFAULT";
    select.addEventListener("change", () => {
      const theme = THEMES.find((x) => x.id === select.value) || THEMES[0];
      applyTheme(theme);
    });
    applyTheme(THEMES.find((t) => t.id === "DEFAULT"));
  }

  function initLabelOffsetSelect() {
    const select = document.getElementById("label-offset-select");
    if (!select) return;
    select.innerHTML = Array.from({ length: 7 }, (_, i) => {
      const offset = -12 + i;
      return `<option value="${offset}">主字号 ${offset}px</option>`;
    }).join("");
    select.value = "-8";
    const apply = () => {
      document.documentElement.style.setProperty("--label-offset", `${select.value}px`);
    };
    select.addEventListener("change", apply);
    apply();
  }

  window.ValueDemo = { THEMES, applyTheme, initThemeSelect, initLabelOffsetSelect };
  function init() {
    initThemeSelect();
    initLabelOffsetSelect();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
