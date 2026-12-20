<script setup lang="ts">
import { NButton, NCard } from "naive-ui";
import { useRouter } from "vue-router";

import StatusBadge from "../components/StatusBadge.vue";

const router = useRouter();
</script>

<template>
  <main class="app-shell app-shell--narrow">
    <header class="app-shell__header">
      <div>
        <p class="app-shell__eyebrow">设备配对</p>
        <h1 class="app-shell__title">与游戏机确认访问权限</h1>
      </div>
      <StatusBadge label="配对流程待接入" tone="warn" />
    </header>

    <NCard title="Phase 1A 配对页占位" size="small" class="panel-card">
      <p class="hint">
        配对请求、核对码与授权窗口将在服务端配对协议落地后接入；当前仅提供路由骨架。
      </p>
      <div class="actions">
        <NButton size="small" @click="router.push({ name: 'panel' })">返回面板</NButton>
      </div>
    </NCard>
  </main>
</template>
