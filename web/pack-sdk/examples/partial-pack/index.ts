import "./styles.css";

import ConfirmView from "./ConfirmView.vue";
import { hostRuntime } from "./pack-types";
import ValueFlip from "./ValueFlip.vue";

hostRuntime().register({
  id: "partial-pack",
  version: "1.0.0",
  api_version: 1,
  components: {
    "value@1": ValueFlip,
    "confirm@1": ConfirmView,
  },
});
