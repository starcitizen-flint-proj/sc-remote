(function () {
  var runtime = globalThis.__SC_REMOTE_UI_PACK_RUNTIME__;
  runtime.__scRemoteUiPack.register({
    id: "e2e-pack",
    version: "1.0.0",
    api_version: 1,
    components: {
      "value@1": {
        name: "E2eValue",
        props: { model: Object, settings: Object, assets: Object },
        render: function () {
          var h = runtime.h;
          return h("div", { class: "e2e-pack-value", "data-glow": String(this.settings.glow) }, [
            h("img", { class: "e2e-pack-value__emblem", src: this.assets["assets/emblem.svg"], alt: "", width: 16, height: 16 }),
            h("span", { class: "e2e-pack-value__label" }, this.model.label || ""),
            h("span", { class: "e2e-pack-value__reading" }, this.model.valueText || "--"),
            h("span", { class: "e2e-pack-value__unit" }, this.model.unit || "")
          ]);
        }
      }
    }
  });
})();
