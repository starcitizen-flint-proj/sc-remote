import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

import { checkPackDirectory } from "./validate-pack.mjs";

const SDK_ROOT = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const packDir = resolve(process.argv[2] ?? "");
const port = Number(process.argv[3] ?? 8780);
if (!process.argv[2]) {
  console.error("用法：node preview.mjs <built-pack-dir> [port]");
  process.exit(2);
}
const report = checkPackDirectory(packDir);
if (!report.ok) {
  console.error(report.errors.join("\n"));
  process.exit(1);
}
const manifest = report.manifest;
const vueFile = require.resolve("vue/dist/vue.global.prod.js");
const MIME = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function html() {
  const manifestJson = JSON.stringify(manifest).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>${manifest.name} · 离线预览</title>
<link rel="stylesheet" href="/pack.css"></head>
<body style="font-family: sans-serif; background: #080808; color: #e8edf2; padding: 20px">
<h1>${manifest.name}</h1><p>id=${manifest.id} version=${manifest.version} revision-preview</p>
<div id="app"></div>
<script src="/vue.global.prod.js"></script>
<script>
const manifest = ${manifestJson};
const runtime = Object.assign({}, Vue, {
  __scRemoteUiPack: {
    apiVersion: 1,
    register(pack) { window.__PREVIEW_PACK__ = pack; },
    icons: { load() { return Promise.resolve({ render() { return null; } }); } }
  }
});
window.__SC_REMOTE_UI_PACK_RUNTIME__ = runtime;
</script>
<script src="/pack.js"></script>
<script>
const registered = window.__PREVIEW_PACK__ || { components: {} };
const App = {
  data() { return { manifest, keys: Object.keys(registered.components), models: {} }; },
  mounted() {
    this.keys.forEach((key) => {
      if (key === "value@1") this.models[key] = { label: "速度", unit: "m/s", valueText: "178.4", valid: true, stale: false, lampColor: "Base", showBackground: true, outerBorder: false };
      if (key === "confirm@1") this.models[key] = { label: "确认操作", icon: "triangle-alert", color: "Base", orientation: "auto", outerBorder: false, disabled: false, disabledReason: null, sending: false, result: null, armed: false, locking: false, fadeBack: false, endFade: false, progress: 100, events: { onClick() {} } };
      if (!this.models[key]) this.models[key] = { label: key, text: key, unit: "", valueText: "0", valid: true, stale: false, value: 0, min: 0, max: 1, samples: [], now: Date.now(), labelColor: "Base" };
    });
  },
  template: \`<section>
    <p>已导出组件：{{ keys.join(", ") }}</p>
    <div style="display:flex; flex-wrap:wrap; gap:16px">
      <div v-for="key in keys" :key="key" style="width:320px; height:88px; border:1px dashed #444; padding:8px">
        <div :data-sc-ui-pack="manifest.id + '@' + manifest.version" style="width:100%;height:100%">
          <component :is="registered.components[key]" :model="models[key]" :settings="{}" :assets="{}" />
        </div>
        <small>{{ key }}</small>
      </div>
    </div>
  </section>\`
};
Vue.createApp(App).mount("#app");
</script></body></html>`;
}

const server = createServer((req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(html());
    return;
  }
  if (url.pathname === "/vue.global.prod.js") {
    res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8" });
    res.end(readFileSync(vueFile));
    return;
  }
  const relative = decodeURIComponent(url.pathname.slice(1));
  if (!relative || relative.includes("..") || relative.includes("\\")) {
    res.writeHead(404); res.end(); return;
  }
  const target = join(packDir, normalize(relative));
  if (!existsSync(target) || !statSync(target).isFile()) {
    res.writeHead(404); res.end(); return;
  }
  res.writeHead(200, { "Content-Type": MIME[extname(target)] ?? "application/octet-stream" });
  res.end(readFileSync(target));
});
server.listen(port, "127.0.0.1", () => {
  console.log(`[pack-sdk] 离线预览：http://127.0.0.1:${port}/（仅本机回环）`);
});
