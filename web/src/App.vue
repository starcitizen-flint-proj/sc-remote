<script setup lang="ts">
import { darkTheme, NConfigProvider } from "naive-ui";
import type { GlobalThemeOverrides } from "naive-ui";
import { RouterView } from "vue-router";

const themeOverrides: GlobalThemeOverrides = {
  common: {
    primaryColor: "#38bdf8",
    primaryColorHover: "#7dd3fc",
    bodyColor: "#0b1016",
    cardColor: "#121a24",
    modalColor: "#121a24",
    borderColor: "#243244",
    textColorBase: "#e6edf7",
    borderRadius: "6px",
  },
};
</script>

<template>
  <NConfigProvider :theme="darkTheme" :theme-overrides="themeOverrides">
    <RouterView />
  </NConfigProvider>
</template>
