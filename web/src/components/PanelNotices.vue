<script setup lang="ts">
import { useNoticeStore } from "../stores/notices";
import { UiNotice } from "../ui";

const notices = useNoticeStore();
</script>

<template>
  <div class="panel-notices" aria-live="polite">
    <UiNotice
      v-if="notices.current"
      :key="notices.current.id"
      :scene="notices.current.scene"
      :text="notices.current.text"
      :reason="notices.current.reason"
      @close="notices.dismiss(notices.current.id)"
    />
  </div>
</template>

<style scoped>
.panel-notices {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 90;
  display: flex;
  flex-direction: column;
  align-items: center;
  pointer-events: none;
  transform: translateX(-50%);
}

.panel-notices :deep(.ui-notice--visible) {
  pointer-events: auto;
}
</style>
