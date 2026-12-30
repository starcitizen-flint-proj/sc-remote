<script setup lang="ts">
import {
  computed,
  createApp,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  provide,
  reactive,
  ref,
  shallowRef,
  type Component,
} from "vue";

import type { JsonObject } from "../../contracts";
import { resolveNumberBinding } from "../../presets/binding";
import { UiValue } from "../../ui";
import type { UiTone } from "../../ui/tokens";
import HostPackBoundary from "./HostPackBoundary.vue";
import { loadPack } from "./loader";
import { buildValueViewModel } from "./models";
import {
  PackLoadError,
  type ConfirmPhase,
  type ConfirmViewModel,
  type LoadedPack,
  type PackLoadDiagnostic,
  type ValueViewModel,
} from "./protocol";
import { runtimeNamespace } from "./runtime";

declare global {
  interface Window {
    __POC_HOST__?: PocHostApi;
    __POC_LIFECYCLE__?: { mounted: number; unmounted: number };
    __POC_BENCH__?: {
      run(input: { view: "builtin" | "external"; iterations?: number }): Promise<Record<string, unknown>>;
    };
  }
}

interface FixtureEntry {
  id: string;
  revision: string;
  warnings?: string[];
  note?: string;
}

interface FixtureIndex {
  scenarios: Record<string, FixtureEntry>;
  faults: Record<string, FixtureEntry>;
}

interface PocHostApi {
  getStatus(): Record<string, unknown>;
  loadScenario(name: string, options?: { timeoutMs?: number }): Promise<Record<string, unknown>>;
  loadFault(name: string, options?: { timeoutMs?: number }): Promise<Record<string, unknown>>;
  restoreBuiltin(): Promise<Record<string, unknown>>;
  setValue(value: number | null, stale?: boolean): Record<string, unknown>;
  setInjected(value: string): Record<string, unknown>;
  setViewMounted(mounted: boolean): Promise<Record<string, unknown>>;
  setConfirmDisabled(disabled: boolean): Record<string, unknown>;
  resetConfirm(): Record<string, unknown>;
  resetLifecycle(): Record<string, unknown>;
  benchmark(input: { view: "builtin" | "external"; iterations?: number }): Promise<Record<string, unknown>>;
}

const PACK_RUNTIME_HELPERS = [
  "openBlock",
  "createElementBlock",
  "createElementVNode",
  "createVNode",
  "toDisplayString",
  "withModifiers",
  "Fragment",
  "Teleport",
  "Transition",
  "useId",
] as const;

const fixtureIndex = shallowRef<FixtureIndex | null>(null);
const pack = shallowRef<LoadedPack | null>(null);
const surface = ref<"builtin" | "external">("builtin");
const viewMounted = ref(true);
const renderFailed = ref(false);
const mountKey = ref(0);
const lifecycleVersion = ref(0);

const loadStatus = reactive({
  phase: "idle" as "idle" | "loading" | "ready" | "error",
  scenario: null as string | null,
  errorStage: null as string | null,
  errorCode: null as string | null,
  loadMs: null as number | null,
  diagnostics: [] as PackLoadDiagnostic[],
});

const state = ref<JsonObject>({
  frame: { stale: false },
  vehicle: { flight: { instruments: { speed: 178.4 } } },
});

const style = reactive({ background: true, border: false });
const injectedState = reactive({ value: "ctx-initial" });
const hostContextKey = "poc-host-context";
provide(hostContextKey, injectedState);

const valueConfig: JsonObject = {
  label: "速度",
  unit: "m/s",
  precision: 1,
  multiply: 1,
  warning_lamp: {
    enabled: true,
    ranges: [
      { value: 100, color: "Positive" },
      { value: 200, color: "Base" },
      { value: 300, color: "Critical" },
    ],
  },
};
const valueBinding: JsonObject = { path: "vehicle.flight.instruments.speed" };

const rawNumeric = computed(() => resolveNumberBinding(state.value, "vehicle.flight.instruments.speed"));
const valueModel = computed<ValueViewModel>(() =>
  buildValueViewModel(valueConfig, valueBinding, state.value, {
    background: style.background,
    border: style.border,
  }),
);
const builtinProps = computed(() => ({
  label: valueModel.value.label,
  unit: valueModel.value.unit,
  precision: typeof valueConfig.precision === "number" ? valueConfig.precision : 0,
  multiply: typeof valueConfig.multiply === "number" ? valueConfig.multiply : 1,
  value: rawNumeric.value.value,
  stale: rawNumeric.value.stale,
  lampColor: valueModel.value.lampColor as UiTone | null,
  showBackground: style.background,
  outerBorder: style.border,
}));

const activeValue = computed<Component | null>(() => {
  const loaded = pack.value;
  if (loaded === null) return null;
  return loaded.components["value@1"] ?? null;
});
const activeConfirm = computed<Component | null>(() => {
  const loaded = pack.value;
  if (loaded === null) return null;
  return loaded.components["confirm@1"] ?? null;
});

const confirmSim = reactive({
  label: "自毁序列",
  icon: "triangle-alert",
  phase: "idle" as ConfirmPhase,
  progress: 0,
  disabled: false,
  disabledReason: "需要控制权限",
  result: null as "success" | "error" | "unknown" | null,
  sentCount: 0,
  clickCount: 0,
  trustedClicks: 0,
  unavailableClicks: 0,
  lastTarget: "",
  deadline: 0,
});
let confirmTimer: number | null = null;
let resultTimer: number | null = null;

function clearConfirmTimer(): void {
  if (confirmTimer !== null) {
    window.clearInterval(confirmTimer);
    confirmTimer = null;
  }
}

function resetConfirmSim(): void {
  clearConfirmTimer();
  if (resultTimer !== null) {
    window.clearTimeout(resultTimer);
    resultTimer = null;
  }
  confirmSim.phase = "idle";
  confirmSim.progress = 0;
  confirmSim.result = null;
  confirmSim.sentCount = 0;
  confirmSim.clickCount = 0;
  confirmSim.trustedClicks = 0;
  confirmSim.unavailableClicks = 0;
  confirmSim.lastTarget = "";
  confirmSim.deadline = 0;
}

function handleConfirmClick(event: MouseEvent): void {
  if (!event.isTrusted) return;
  confirmSim.clickCount += 1;
  confirmSim.trustedClicks += 1;
  confirmSim.lastTarget = (event.currentTarget as HTMLElement | null)?.tagName ?? "";
  if (confirmSim.disabled) {
    confirmSim.unavailableClicks += 1;
    return;
  }
  if (confirmSim.phase === "confirming") {
    if (performance.now() <= confirmSim.deadline) {
      clearConfirmTimer();
      confirmSim.phase = "sending";
      confirmSim.progress = 1;
      confirmSim.sentCount += 1;
      window.setTimeout(() => {
        confirmSim.phase = "idle";
        confirmSim.result = "success";
        confirmSim.progress = 0;
        if (resultTimer !== null) window.clearTimeout(resultTimer);
        resultTimer = window.setTimeout(() => {
          resultTimer = null;
          if (confirmSim.result === "success") confirmSim.result = null;
        }, 300);
      }, 60);
    } else {
      clearConfirmTimer();
      confirmSim.phase = "idle";
      confirmSim.progress = 0;
    }
    return;
  }
  if (confirmSim.phase !== "idle") return;
  confirmSim.phase = "confirming";
  confirmSim.progress = 1;
  confirmSim.deadline = performance.now() + 1200;
  clearConfirmTimer();
  confirmTimer = window.setInterval(() => {
    const remaining = confirmSim.deadline - performance.now();
    if (remaining <= 0) {
      clearConfirmTimer();
      if (confirmSim.phase === "confirming") {
        confirmSim.phase = "idle";
        confirmSim.progress = 0;
      }
      return;
    }
    confirmSim.progress = remaining / 1200;
  }, 50);
}

const confirmModel = computed<ConfirmViewModel>(() => ({
  label: confirmSim.label,
  icon: confirmSim.icon,
  phase: confirmSim.phase,
  progress: confirmSim.progress,
  disabled: confirmSim.disabled,
  disabledReason: confirmSim.disabled ? confirmSim.disabledReason : null,
  result: confirmSim.result,
  showBackground: style.background,
  outerBorder: style.border,
  events: { onClick: handleConfirmClick },
}));

async function ensureFixtureIndex(): Promise<FixtureIndex> {
  if (fixtureIndex.value !== null) return fixtureIndex.value;
  const response = await fetch("/poc-fixtures/index.json", { cache: "no-store" });
  if (!response.ok) throw new Error("fixture_index_failed");
  const data = (await response.json()) as FixtureIndex;
  fixtureIndex.value = data;
  return data;
}

function lifecycleCounters(): { mounted: number; unmounted: number } {
  window.__POC_LIFECYCLE__ ??= { mounted: 0, unmounted: 0 };
  return window.__POC_LIFECYCLE__;
}

function lifecycleSummary(): string {
  const counters = lifecycleCounters();
  return `${lifecycleVersion.value}:${counters.mounted}/${counters.unmounted}`;
}

function statusSnapshot(): Record<string, unknown> {
  const loaded = pack.value;
  const runtime = runtimeNamespace();
  const missingHelpers = PACK_RUNTIME_HELPERS.filter((name) => !(name in runtime));
  return {
    phase: loadStatus.phase,
    surface: surface.value,
    scenario: loadStatus.scenario,
    packId: loaded?.manifest.id ?? null,
    revision: loaded?.manifest.revision ?? null,
    version: loaded?.manifest.version ?? null,
    settings: loaded ? { ...loaded.manifest.settings } : null,
    assetKeys: loaded ? Object.keys(loaded.manifest.assets) : [],
    loadMs: loadStatus.loadMs,
    errorStage: loadStatus.errorStage,
    errorCode: loadStatus.errorCode,
    diagnostics: loadStatus.diagnostics.map((item) => ({ ...item })),
    styleLinkCount: document.querySelectorAll("link[data-sc-ui-pack]").length,
    styleLinkHrefs: Array.from(document.querySelectorAll<HTMLLinkElement>("link[data-sc-ui-pack]")).map(
      (link) => link.getAttribute("href"),
    ),
    scriptCount: document.querySelectorAll("script[data-sc-ui-pack]").length,
    packScopeCount: document.querySelectorAll('[data-sc-ui-pack="poc-pack@1.0.0"]').length,
    viewMounted: viewMounted.value,
    renderFailed: renderFailed.value,
    lifecycle: { ...lifecycleCounters() },
    valueText: valueModel.value.valueText,
    valueValid: valueModel.value.valid,
    valueStale: valueModel.value.stale,
    valueLampColor: valueModel.value.lampColor,
    injected: injectedState.value,
    missingRuntimeHelpers: missingHelpers,
    runtimeKeys: Object.keys(runtime).length,
    confirm: {
      phase: confirmSim.phase,
      progress: confirmSim.progress,
      disabled: confirmSim.disabled,
      result: confirmSim.result,
      sentCount: confirmSim.sentCount,
      clickCount: confirmSim.clickCount,
      trustedClicks: confirmSim.trustedClicks,
      unavailableClicks: confirmSim.unavailableClicks,
      lastTarget: confirmSim.lastTarget,
    },
  };
}

async function unloadPack(): Promise<void> {
  surface.value = "builtin";
  await nextTick();
  pack.value?.dispose();
  pack.value = null;
  renderFailed.value = false;
}

async function loadByName(name: string, fault: boolean, options?: { timeoutMs?: number }): Promise<Record<string, unknown>> {
  await unloadPack();
  loadStatus.phase = "loading";
  loadStatus.scenario = name;
  loadStatus.errorStage = null;
  loadStatus.errorCode = null;
  loadStatus.loadMs = null;
  loadStatus.diagnostics = [];
  viewMounted.value = true;
  mountKey.value += 1;
  const started = performance.now();
  try {
    const index = await ensureFixtureIndex();
    const entry = fault ? index.faults[name] : index.scenarios[name];
    if (entry === undefined) {
      loadStatus.phase = "error";
      loadStatus.errorStage = "manifest";
      loadStatus.errorCode = "fixture_missing";
      return statusSnapshot();
    }
    const loaded = await loadPack(entry.id, entry.revision, {
      timeoutMs: options?.timeoutMs,
      onDiagnostic: (diagnostic) => loadStatus.diagnostics.push(diagnostic),
    });
    pack.value = loaded;
    surface.value = "external";
    loadStatus.phase = "ready";
    await nextTick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    loadStatus.loadMs = Math.round((performance.now() - started) * 100) / 100;
  } catch (error) {
    surface.value = "builtin";
    loadStatus.phase = "error";
    if (error instanceof PackLoadError) {
      loadStatus.errorStage = error.stage;
      loadStatus.errorCode = error.code;
    } else {
      loadStatus.errorStage = "runtime";
      loadStatus.errorCode = "unexpected";
    }
  }
  return statusSnapshot();
}

function handleInstanceFailed(componentKey: string): void {
  renderFailed.value = true;
  loadStatus.errorStage = "runtime";
  loadStatus.errorCode = `component_render_failed:${componentKey}`;
}

async function restoreBuiltin(): Promise<Record<string, unknown>> {
  await unloadPack();
  loadStatus.phase = "idle";
  loadStatus.scenario = null;
  loadStatus.errorStage = null;
  loadStatus.errorCode = null;
  return statusSnapshot();
}

function setValue(value: number | null, stale = false): Record<string, unknown> {
  state.value = {
    frame: { stale },
    vehicle: { flight: { instruments: { speed: value } } },
  };
  return statusSnapshot();
}

async function setViewMounted(mounted: boolean): Promise<Record<string, unknown>> {
  viewMounted.value = mounted;
  await nextTick();
  return statusSnapshot();
}

function setInjected(value: string): Record<string, unknown> {
  injectedState.value = value;
  return statusSnapshot();
}

function setConfirmDisabled(disabled: boolean): Record<string, unknown> {
  confirmSim.disabled = disabled;
  return statusSnapshot();
}

function resetConfirm(): Record<string, unknown> {
  resetConfirmSim();
  return statusSnapshot();
}

function resetLifecycle(): Record<string, unknown> {
  window.__POC_LIFECYCLE__ = { mounted: 0, unmounted: 0 };
  lifecycleVersion.value += 1;
  return statusSnapshot();
}

async function runBenchmark(input: {
  view: "builtin" | "external";
  iterations?: number;
}): Promise<Record<string, unknown>> {
  const iterations = Math.max(1, Math.min(500, input.iterations ?? 120));
  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.left = "-9999px";
  host.style.top = "0";
  host.style.width = "340px";
  host.style.height = "88px";
  document.body.appendChild(host);
  const container = document.createElement("div");
  container.style.width = "340px";
  container.style.height = "88px";
  host.appendChild(container);
  const stateValue = reactive({ speed: 100, stale: false });
  const loaded = pack.value;
  if (input.view === "external" && loaded === null) {
    host.remove();
    throw new Error("benchmark_external_requires_loaded_pack");
  }
  const component: Component =
    input.view === "builtin"
      ? UiValue
      : (loaded?.components["value@1"] as Component);
  const scopeId = loaded ? `${loaded.manifest.id}@${loaded.manifest.version}` : null;
  const renderProps = (): Record<string, unknown> => {
    const current = { frame: { stale: stateValue.stale }, vehicle: { flight: { instruments: { speed: stateValue.speed } } } };
    if (input.view === "builtin") {
      const model = buildValueViewModel(valueConfig, valueBinding, current, { background: true, border: false });
      const numeric = resolveNumberBinding(current, "vehicle.flight.instruments.speed");
      return {
        label: model.label,
        unit: model.unit,
        precision: 1,
        multiply: 1,
        value: numeric.value,
        stale: numeric.stale,
        lampColor: model.lampColor as UiTone | null,
        showBackground: true,
        outerBorder: false,
      };
    }
    const model = buildValueViewModel(valueConfig, valueBinding, current, { background: true, border: false });
    return {
      model,
      settings: loaded!.manifest.settings,
      assets: loaded!.manifest.assets,
    };
  };
  const app = createApp({
    render() {
      if (input.view === "external" && scopeId !== null) {
        return h("div", { "data-sc-ui-pack": scopeId }, [h(component, renderProps())]);
      }
      return h(component, renderProps());
    },
  });
  const raf = (): Promise<void> =>
    new Promise((resolve) => requestAnimationFrame(() => resolve()));
  const startMount = performance.now();
  app.mount(container);
  await nextTick();
  await raf();
  const firstRenderMs = performance.now() - startMount;
  const updatesStart = performance.now();
  for (let index = 0; index < iterations; index += 1) {
    stateValue.speed = 100 + index * 0.5;
    stateValue.stale = index % 17 === 0;
    await nextTick();
  }
  await raf();
  const updatesTotalMs = performance.now() - updatesStart;
  app.unmount();
  host.remove();
  return {
    view: input.view,
    iterations,
    firstRenderMs: Math.round(firstRenderMs * 100) / 100,
    updatesTotalMs: Math.round(updatesTotalMs * 100) / 100,
    updatesAvgMs: Math.round((updatesTotalMs / iterations) * 1000) / 1000,
  };
}

const benchmarkApi = {
  run: runBenchmark,
};

const hostApi: PocHostApi = {
  getStatus: statusSnapshot,
  loadScenario: (name, options) => loadByName(name, false, options),
  loadFault: (name, options) => loadByName(name, true, options),
  restoreBuiltin,
  setValue,
  setInjected,
  setViewMounted,
  setConfirmDisabled,
  resetConfirm,
  resetLifecycle,
  benchmark: runBenchmark,
};

const statusText = computed(() => {
  const loaded = pack.value;
  return {
    surface: surface.value,
    phase: loadStatus.phase,
    pack: loaded ? `${loaded.manifest.id}@${loaded.manifest.version} (${loaded.manifest.revision})` : "builtin",
    error: loadStatus.errorCode,
    revision: loaded?.manifest.revision ?? "-",
  };
});

onMounted(async () => {
  window.__POC_HOST__ = hostApi;
  window.__POC_BENCH__ = benchmarkApi;
  lifecycleCounters();
  const query = new URLSearchParams(window.location.search);
  const scenario = query.get("scenario");
  if (scenario !== null) {
    const timeout = Number(query.get("timeoutMs"));
    await loadByName(scenario, false, Number.isFinite(timeout) && timeout > 0 ? { timeoutMs: timeout } : undefined);
  }
});

onBeforeUnmount(() => {
  clearConfirmTimer();
  if (resultTimer !== null) window.clearTimeout(resultTimer);
  pack.value?.dispose();
  delete window.__POC_HOST__;
  delete window.__POC_BENCH__;
});

const scenarioButtons = ["default", "valid", "invalid"];
</script>

<template>
  <main class="poc-page" data-testid="poc-page">
    <h1>P0 组件外观包验证宿主</h1>
    <p>
      隔离原型页面：验证独立构建的 <code>value@1</code> / <code>confirm@1</code> 外观包加载、替换与恢复。不会进入正式面板产物。
    </p>
    <div class="poc-toolbar">
      <button
        v-for="name in scenarioButtons"
        :key="name"
        type="button"
        :data-active="loadStatus.scenario === name ? 'true' : 'false'"
        :data-testid="`load-${name}`"
        @click="loadByName(name, false)"
      >
        加载 {{ name }}
      </button>
      <button type="button" data-testid="restore-builtin" @click="restoreBuiltin()">恢复内置</button>
      <button type="button" data-testid="speed-high" @click="setValue(245.6, false)">速度 245.6</button>
      <button type="button" data-testid="speed-missing" @click="setValue(null, false)">缺失值</button>
      <button type="button" data-testid="speed-stale" @click="setValue(178.4, true)">STALE</button>
      <button type="button" data-testid="context-toggle" @click="setInjected(injectedState.value === 'ctx-initial' ? 'ctx-updated' : 'ctx-initial')">
        切换注入上下文
      </button>
    </div>
    <div class="poc-status" data-testid="status">
      <span>surface: {{ statusText.surface }}</span>
      <span>phase: {{ statusText.phase }}</span>
      <span>pack: {{ statusText.pack }}</span>
      <span>revision: {{ statusText.revision }}</span>
      <span>error: {{ statusText.error ?? '-' }}</span>
      <span>styles: {{ statusSnapshot().styleLinkCount }} · scripts: {{ statusSnapshot().scriptCount }}</span>
      <span>loadMs: {{ loadStatus.loadMs ?? '-' }}</span>
      <span>injected: {{ injectedState.value }}</span>
    </div>

    <div class="poc-grid">
      <section class="poc-card">
        <h2>数值读数（内置与外部包相邻）</h2>
        <div class="poc-card__viewport" data-testid="builtin-value-slot">
          <UiValue v-bind="builtinProps" />
        </div>
        <div class="poc-card__viewport" data-testid="active-value-slot">
          <HostPackBoundary
            v-if="surface === 'external' && activeValue !== null && viewMounted"
            :key="`${pack?.manifest.revision}-${mountKey}`"
            :component="activeValue"
            component-key="value@1"
            :scope-id="`${pack?.manifest.id}@${pack?.manifest.version}`"
            :model="valueModel"
            :settings="pack?.manifest.settings ?? {}"
            :assets="pack?.manifest.assets ?? {}"
            @failed="handleInstanceFailed"
          >
            <template #fallback>
              <UiValue v-bind="builtinProps" />
            </template>
          </HostPackBoundary>
          <div v-else-if="surface === 'external' && !viewMounted" data-testid="view-unmounted">
            外部视图已卸载
          </div>
          <UiValue v-else v-bind="builtinProps" />
        </div>
        <div class="poc-card__captions">
          <span>使用中：<code data-testid="active-view-kind">{{ surface === 'external' ? '外部包' : '内置' }}</code></span>
          <span>值：<code data-testid="value-text">{{ valueModel.valueText }}</code></span>
          <span>有效：<code data-testid="value-valid">{{ valueModel.valid }}</code></span>
          <span>灯色：<code data-testid="value-lamp">{{ valueModel.lampColor ?? '-' }}</code></span>
          <span>样式表：<code data-testid="style-count">{{ statusSnapshot().styleLinkCount }}</code></span>
          <span>生命周期：<code data-testid="lifecycle">{{ lifecycleSummary() }}</code></span>
        </div>
      </section>

      <section class="poc-card">
        <h2>模拟确认按钮（宿主控制器与事件绑定）</h2>
        <div class="poc-card__confirm">
          <HostPackBoundary
            v-if="surface === 'external' && activeConfirm !== null && viewMounted"
            :key="`${pack?.manifest.revision}-${mountKey}-confirm`"
            :component="activeConfirm"
            component-key="confirm@1"
            :scope-id="`${pack?.manifest.id}@${pack?.manifest.version}`"
            :model="confirmModel"
            :settings="pack?.manifest.settings ?? {}"
            :assets="pack?.manifest.assets ?? {}"
            @failed="handleInstanceFailed"
          >
            <template #fallback>
              <div class="poc-pack-fallback">confirm@1 渲染失败，已回退</div>
            </template>
          </HostPackBoundary>
          <div v-else data-testid="confirm-placeholder" class="poc-pack-fallback">
            外部包 confirm@1 未加载
          </div>
        </div>
        <div class="poc-toolbar">
          <button type="button" data-testid="confirm-reset" @click="resetConfirm()">重置</button>
          <button type="button" data-testid="confirm-disable" @click="setConfirmDisabled(!confirmSim.disabled)">
            {{ confirmSim.disabled ? "恢复可用" : "禁用" }}
          </button>
        </div>
        <div class="poc-card__captions">
          <span>阶段：<code data-testid="confirm-phase">{{ confirmSim.phase }}</code></span>
          <span>模拟发送次数：<code data-testid="confirm-sent">{{ confirmSim.sentCount }}</code></span>
          <span>点击：<code data-testid="confirm-clicks">{{ confirmSim.clickCount }}</code></span>
          <span>禁用点击：<code data-testid="confirm-unavailable">{{ confirmSim.unavailableClicks }}</code></span>
          <span>结果：<code data-testid="confirm-result">{{ confirmSim.result ?? '-' }}</code></span>
        </div>
      </section>
    </div>
  </main>
</template>
