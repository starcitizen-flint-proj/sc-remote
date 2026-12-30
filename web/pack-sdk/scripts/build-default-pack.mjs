import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SDK_ROOT = resolve(HERE, "..");
const WEB_ROOT = resolve(SDK_ROOT, "..");
const REPO_ROOT = resolve(WEB_ROOT, "..");
const BUILD_ROOT = resolve(REPO_ROOT, "build", "ui-packs");
const STAGE = resolve(BUILD_ROOT, "_default-src");
const OUT = resolve(BUILD_ROOT, "default");

rmSync(STAGE, { recursive: true, force: true });
mkdirSync(join(STAGE, "tools"), { recursive: true });

const viewsSource = resolve(WEB_ROOT, "src", "packs", "default", "views");
const viewFiles = readdirSync(viewsSource)
  .filter((name) => name.endsWith(".vue"))
  .sort();
if (viewFiles.length !== 17) {
  console.error(`[default-pack] 期望 17 个默认视图，实际 ${viewFiles.length}`);
  process.exit(1);
}

function rewriteToolImports(source) {
  return source
    .replaceAll('from "../../api/types"', 'from "./types"')
    .replaceAll('"../../../ui/components/button.css"', '"./tools/button.css"')
    .replaceAll('"../../../ui/icons/UiIcon.vue"', '"./tools/UiIcon.vue"')
    .replaceAll('"../../../ui/', '"./tools/');
}

for (const file of viewFiles) {
  const source = readFileSync(join(viewsSource, file), "utf8");
  writeFileSync(join(STAGE, file), rewriteToolImports(source));
}
copyFileSync(resolve(WEB_ROOT, "src", "packs", "api", "types.ts"), join(STAGE, "types.ts"));

const toolFiles = [
  "sizing.ts",
  "progress.ts",
  "useElementSize.ts",
  "useElementHeight.ts",
  "useProgressHeightFit.ts",
  "useButtonVisual.ts",
  "buttonFeedback.ts",
  "buttonLayout.ts",
];
for (const file of toolFiles) {
  copyFileSync(resolve(WEB_ROOT, "src", "ui", file), join(STAGE, "tools", file));
}
copyFileSync(
  resolve(WEB_ROOT, "src", "ui", "components", "button.css"),
  join(STAGE, "tools", "button.css"),
);

// tokens 在 SDK 内只依赖公开槽位变量命名，不引入宿主 themes 目录。
const tokensSource = readFileSync(resolve(WEB_ROOT, "src", "ui", "tokens.ts"), "utf8");
const tokensLocal = tokensSource.replace(
  'import { THEME_SLOT_CSS_VARIABLES } from "../themes/resolve";',
  `const THEME_SLOT_CSS_VARIABLES = {
  Base: "--sc-base",
  Positive: "--sc-positive",
  Moderate: "--sc-moderate",
  Critical: "--sc-critical",
  Accent1: "--sc-accent1",
  Accent2: "--sc-accent2",
  Bright: "--sc-bright",
  Disabled: "--sc-disabled",
  Selected: "--sc-selected",
  Background: "--sc-background",
} as const;`,
);
if (tokensLocal === tokensSource) {
  console.error("[default-pack] tokens 适配失败：未找到 themes 导入");
  process.exit(1);
}
writeFileSync(join(STAGE, "tools", "tokens.ts"), tokensLocal);

writeFileSync(
  join(STAGE, "tools", "UiIcon.vue"),
  `<script setup lang="ts">
import { computed, ref, shallowRef, watch, type Component } from "vue";

const props = withDefaults(
  defineProps<{
    name?: string;
    size?: number | string;
    strokeWidth?: number;
    label?: string;
  }>(),
  { name: undefined, size: 20, strokeWidth: 2, label: undefined },
);

interface HostRuntimeGlobal {
  __SC_REMOTE_UI_PACK_RUNTIME__?: {
    __scRemoteUiPack?: { icons?: { load(name: string): Promise<Component> } };
  };
}

const icon = shallowRef<Component | null>(null);
let requestToken = 0;

watch(
  () => props.name,
  async (name) => {
    const token = ++requestToken;
    try {
      const runtime = (globalThis as unknown as HostRuntimeGlobal)
        .__SC_REMOTE_UI_PACK_RUNTIME__;
      const loaded = await runtime?.__scRemoteUiPack?.icons?.load(name ?? "circle");
      if (token === requestToken) icon.value = loaded ?? null;
    } catch {
      if (token === requestToken) icon.value = null;
    }
  },
  { immediate: true },
);

const dimension = computed(() =>
  typeof props.size === "number" ? \`\${props.size}px\` : (props.size ?? "20px"),
);
const resolvedName = computed(() => props.name ?? "circle");
</script>

<template>
  <span
    class="ui-icon"
    :style="{ width: dimension, height: dimension }"
    :data-icon="resolvedName"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    :aria-hidden="label ? undefined : 'true'"
  >
    <component v-if="icon" :is="icon" :size="size" :stroke-width="strokeWidth" />
  </span>
</template>

<style scoped>
.ui-icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  line-height: 0;
  vertical-align: middle;
}
.ui-icon > :deep(svg) {
  display: block;
  width: 100%;
  height: 100%;
}
</style>
`,
);

const KEY_BY_VIEW = {
  TitleView: "title",
  TextView: "text",
  IconView: "icon",
  LineView: "line",
  ValueView: "value",
  LampView: "lamp",
  ProgressBarView: "progress_bar",
  ProgressSegmentedView: "progress_segmented",
  ProgressFillView: "progress_fill",
  ProgressCircleView: "progress_circle",
  ProgressCircleSegmentedView: "progress_circle_segmented",
  TraceView: "trace",
  TapView: "tap",
  HoldView: "hold",
  TimedHoldView: "timed_hold",
  ConfirmView: "confirm",
  SwitchView: "switch",
};
const componentKeys = viewFiles.map((file) => {
  const base = file.replace(/\.vue$/, "");
  const componentName = KEY_BY_VIEW[base];
  if (!componentName) {
    console.error(`[default-pack] 未知默认视图：${base}`);
    process.exit(1);
  }
  return { file, base, key: `${componentName}@1` };
});
const expectedKeys = [
  "title@1",
  "text@1",
  "icon@1",
  "line@1",
  "value@1",
  "lamp@1",
  "progress_bar@1",
  "progress_segmented@1",
  "progress_fill@1",
  "progress_circle@1",
  "progress_circle_segmented@1",
  "trace@1",
  "tap@1",
  "hold@1",
  "timed_hold@1",
  "confirm@1",
  "switch@1",
];
const mappedKeys = componentKeys.map((item) => item.key).sort();
if (JSON.stringify(mappedKeys) !== JSON.stringify([...expectedKeys].sort())) {
  console.error("[default-pack] 默认视图键映射不完整", mappedKeys);
  process.exit(1);
}

const imports = componentKeys
  .map((item, index) => `import View${index} from "./${item.file}";`)
  .join("\n");
const registry = componentKeys
  .map((item, index) => `    ${JSON.stringify(item.key)}: View${index},`)
  .join("\n");
writeFileSync(
  join(STAGE, "index.ts"),
  `import { hostRuntime } from "./runtime";

${imports}

hostRuntime().register({
  id: "default",
  version: "1.0.0",
  api_version: 1,
  components: {
${registry}
  },
});
`,
);
writeFileSync(
  join(STAGE, "runtime.ts"),
  `import type { Component } from "vue";

interface RuntimeBridge {
  register(pack: {
    id: string;
    version: string;
    api_version: number;
    components: Record<string, Component>;
  }): void;
}

export function hostRuntime(): RuntimeBridge {
  const runtime = globalThis as unknown as {
    __SC_REMOTE_UI_PACK_RUNTIME__?: { __scRemoteUiPack?: RuntimeBridge };
  };
  const bridge = runtime.__SC_REMOTE_UI_PACK_RUNTIME__?.__scRemoteUiPack;
  if (!bridge) throw new Error("宿主外观包运行时不可用");
  return bridge;
}
`,
);

writeFileSync(
  join(STAGE, "manifest.json"),
  `${JSON.stringify(
    {
      api_version: 1,
      id: "default",
      name: "内置默认外观包",
      version: "1.0.0",
      entry: "pack.js",
      styles: ["pack.css"],
      assets: [],
      components: expectedKeys,
      vue: "^3.5.0",
    },
    null,
    2,
  )}\n`,
);

const result = spawnSync(
  process.execPath,
  [
    resolve(SDK_ROOT, "build-pack.mjs"),
    "--src",
    STAGE,
    "--out",
    OUT,
    "--report",
    resolve(BUILD_ROOT, "default.build.json"),
  ],
  { stdio: "inherit", cwd: SDK_ROOT },
);
process.exit(result.status ?? 1);
