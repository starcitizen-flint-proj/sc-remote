import { createApp } from "vue";

import "../../styles/main.css";
import "./poc.css";
import HostApp from "./HostApp.vue";
import { installPackRuntime } from "./runtime";

installPackRuntime();
createApp(HostApp).mount("#app");
