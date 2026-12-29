import { createPinia } from "pinia";
import { createApp } from "vue";

import App from "./App.vue";
import { registerExampleComponents } from "./examples/speedKmh";
import { router } from "./router";
import "./styles/main.css";

registerExampleComponents();

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount("#app");
