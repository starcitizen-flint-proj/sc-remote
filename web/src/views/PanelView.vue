<script setup lang="ts">
import { NButton, NCard } from "naive-ui";
import { computed } from "vue";
import { useRouter } from "vue-router";

import StatusBadge from "../components/StatusBadge.vue";
import { useNormalizedState } from "../stores/normalizedState";
import { useSessionStore } from "../stores/session";

const router = useRouter();
const normalized = useNormalizedState();
const session = useSessionStore();

const connectionLabel = computed(() =>
  normalized.connectionId === null ? "游戏未连接" : `游戏连接 ${normalized.connectionId}`,
);
const sessionLabel = computed(() => {
  if (!session.authenticated) return "未配对";
  return session.permission === "controller" ? "控制权限" : "只读权限";
});
</script>

<template>
  <main class="app-shell">
    <header class="app-shell__header">
      <div>
        <p class="app-shell__eyebrow">STAR CITIZEN REMOTE PANEL · 非官方项目</p>
        <h1 class="app-shell__title">sc-remote</h1>
      </div>
      <div class="app-shell__badges">
        <StatusBadge :label="connectionLabel" :tone="normalized.connectionId ? 'ok' : 'neutral'" />
        <StatusBadge :label="sessionLabel" :tone="session.canControl ? 'warn' : 'neutral'" />
      </div>
    </header>

    <NCard title="只读面板 · Phase 1A 骨架" size="small" class="panel-card">
      <dl class="facts">
        <div>
          <dt>状态版本</dt>
          <dd>{{ normalized.version ?? "—" }}</dd>
        </div>
        <div>
          <dt>规范化状态</dt>
          <dd>{{ normalized.state ? "已建立" : "等待快照" }}</dd>
        </div>
        <div>
          <dt>本地预设</dt>
          <dd>待接入组件注册表与预设读写</dd>
        </div>
      </dl>
      <p class="hint">
        当前仅提供路由、Pinia 与契约状态适配骨架；本页不提供任何真实游戏动作。
      </p>
      <div class="actions">
        <NButton size="small" @click="router.push({ name: 'pair' })">配对页占位</NButton>
      </div>
    </NCard>
  </main>
</template>
