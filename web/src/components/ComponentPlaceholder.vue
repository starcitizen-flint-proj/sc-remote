<script setup lang="ts">
defineProps<{
  title: string;
  message: string;
}>();
</script>

<template>
  <div class="metric-card metric-card--placeholder" role="status">
    <div class="metric-label">{{ title }}</div>
    <div class="placeholder-message">{{ message }}</div>
  </div>
</template>
