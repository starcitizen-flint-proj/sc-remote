(function () {
  var runtime = globalThis.__SC_REMOTE_UI_PACK_RUNTIME__;
  runtime.__scRemoteUiPack.register({
    id: "other-pack",
    version: "1.0.0",
    api_version: 1,
    components: {
      "value@1": {
        name: "OtherValue",
        props: { model: Object },
        render: function () {
          var h = runtime.h;
          return h("div", { class: "other-pack-value" }, [
            h("span", { class: "other-pack-value__reading" }, this.model.valueText || "--")
          ]);
        }
      }
    }
  });
})();
