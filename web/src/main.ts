import { NormalizedStateStore } from "./state-store";

const store = new NormalizedStateStore();
const root = document.querySelector<HTMLElement>("#app");
if (root !== null) {
  root.textContent = store.needsSnapshot
    ? "sc-remote：等待配对与只读遥测（Phase 0 仅提供契约与状态库）"
    : "sc-remote";
}
