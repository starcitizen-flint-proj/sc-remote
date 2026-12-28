<script setup lang="ts">
import { darkTheme, NConfigProvider } from "naive-ui";
import { RouterView } from "vue-router";

import { DEFAULT_THEME_SLOTS } from "./themes/baseline";
import { buildNaiveThemeOverrides } from "./themes/naive";

// 配对页与未授权页面固定使用基线深色主题。
const themeOverrides = buildNaiveThemeOverrides(DEFAULT_THEME_SLOTS);
</script>

<template>
  <NConfigProvider :theme="darkTheme" :theme-overrides="themeOverrides">
    <RouterView />
  </NConfigProvider>
</template>
