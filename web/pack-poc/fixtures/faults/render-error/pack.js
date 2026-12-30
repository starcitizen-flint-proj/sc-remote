globalThis.__SC_REMOTE_UI_PACK_RUNTIME__.__scRemoteUiPack.register({
  id: "poc-fault-render-error",
  version: "1.0.0",
  api_version: 1,
  components: {
    "value@1": {
      name: "BrokenRender",
      setup() {
        throw new Error("poc render boom");
      },
    },
  },
});
