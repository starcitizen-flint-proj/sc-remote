setTimeout(() => {
  globalThis.__SC_REMOTE_UI_PACK_RUNTIME__.__scRemoteUiPack.register({
    id: "poc-fault-timeout-late",
    version: "1.0.0",
    api_version: 1,
    components: { "value@1": { render() { return null; } } },
  });
}, 1200);
