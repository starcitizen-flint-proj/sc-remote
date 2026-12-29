<script setup lang="ts">
import { NButton, NCard } from "naive-ui";
import { onBeforeUnmount, ref } from "vue";
import { useRouter } from "vue-router";

import { ApiError, describeDeviceLabel, pollPairingStatus, requestPairing } from "../api/pairing";
import StatusBadge from "../components/StatusBadge.vue";
import type { PairPendingMessage } from "../contracts";
import { useSessionStore } from "../stores/session";

type PairPhase =
  | "idle"
  | "requesting"
  | "waiting"
  | "approved"
  | "rejected"
  | "expired"
  | "cancelled"
  | "error";

const router = useRouter();
const session = useSessionStore();
const phase = ref<PairPhase>("idle");
const pending = ref<PairPendingMessage | null>(null);
const message = ref("");
let timer: ReturnType<typeof setInterval> | null = null;
let polling = false;

function stopPolling(): void {
  if (timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "请求失败，请检查与游戏机的网络连接后重试";
}

function statusMessage(status: string): string {
  if (status === "rejected") return "游戏机已拒绝本次配对请求";
  if (status === "expired") return "配对请求已过期，请让游戏机重新打开配对窗口";
  if (status === "cancelled") return "配对请求已取消";
  return "配对未完成";
}

async function poll(): Promise<void> {
  if (polling) return;
  polling = true;
  try {
    const response = await pollPairingStatus();
    if (response.kind === "pending") return;
    stopPolling();
    phase.value = response.message.status;
    if (response.message.status === "approved") {
      await session.refreshSession();
      if (session.authenticated) {
        await router.replace({ name: "panel" });
      } else {
        phase.value = "error";
        message.value = "配对已确认，但会话尚未生效，请重试";
      }
    } else {
      message.value = statusMessage(response.message.status);
    }
  } catch (error) {
    stopPolling();
    phase.value = "error";
    message.value = describeError(error);
  } finally {
    polling = false;
  }
}

async function startPairing(): Promise<void> {
  stopPolling();
  phase.value = "requesting";
  message.value = "";
  pending.value = null;
  try {
    pending.value = await requestPairing(describeDeviceLabel());
    phase.value = "waiting";
    timer = setInterval(() => {
      void poll();
    }, 1000);
  } catch (error) {
    phase.value = "error";
    message.value = describeError(error);
  }
}

onBeforeUnmount(stopPolling);
</script>

<template>
  <main class="app-shell app-shell--narrow">
    <header class="app-shell__header">
      <div>
        <p class="app-shell__eyebrow">设备配对</p>
        <h1 class="app-shell__title">与游戏机确认访问权限</h1>
      </div>
      <StatusBadge
        :label="phase === 'waiting' ? '等待游戏机确认' : phase === 'approved' ? '已授权' : '未配对'"
        :tone="phase === 'waiting' ? 'warn' : phase === 'approved' ? 'ok' : 'neutral'"
      />
    </header>

    <NCard title="设备配对" size="small" class="panel-card">
      <template v-if="phase === 'idle' || phase === 'error'">
        <p class="hint">
          请先在游戏机的本机管理入口打开两分钟配对窗口，然后点击开始配对；平板或手机需要与游戏机处于同一可信网络。
        </p>
        <p v-if="message" class="error-text" role="alert">{{ message }}</p>
        <div class="actions">
          <NButton type="primary" size="small" @click="startPairing">开始配对</NButton>
        </div>
      </template>

      <template v-else-if="phase === 'requesting'">
        <p class="hint">正在向游戏机发起配对请求…</p>
      </template>

      <template v-else-if="phase === 'waiting' && pending">
        <p class="hint">请核对游戏机管理入口上显示的六位核对码，并在游戏机上确认权限：</p>
        <div class="verification-code" data-testid="verification-code">
          {{ pending.verification_code }}
        </div>
        <p class="hint">请求将在 {{ pending.expires_at }} 前有效。</p>
        <div class="actions">
          <NButton size="small" @click="startPairing">重新发起</NButton>
        </div>
      </template>

      <template v-else>
        <p class="error-text" role="alert">{{ message }}</p>
        <div class="actions">
          <NButton type="primary" size="small" @click="startPairing">重新发起配对</NButton>
        </div>
      </template>
    </NCard>
  </main>
</template>
