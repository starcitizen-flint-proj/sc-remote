import { computed, ref } from "vue";

import { computeButtonLayout, type ButtonLayoutResult } from "./buttonLayout";
import type { ButtonOrientation } from "./buttonLayout";
import {
  UI_OUTER_BORDER_COLOR,
  UI_SURFACE_BACKGROUND,
  uiToneCssValue,
  UI_TONES,
  type UiTone,
} from "./tokens";
import { useElementSize } from "./useElementSize";

export interface UseButtonVisualOptions {
  label: () => string;
  sub: () => string;
  orientation: () => ButtonOrientation;
  color?: () => UiTone | null | undefined;
  outerBorder?: () => boolean;
  kind?: "normal" | "switch";
  hasIcon?: () => boolean;
  stateColor?: () => UiTone | null | undefined;
}

/** 输入组件共用：尺寸观测、方向与档位排版、CSS 变量生成。 */
export function useButtonVisual(options: UseButtonVisualOptions) {
  const root = ref<HTMLElement | null>(null);
  const { width, height } = useElementSize(root);

  const layout = computed<ButtonLayoutResult>(() =>
    computeButtonLayout({
      label: options.label(),
      sub: options.sub(),
      width: width.value,
      height: height.value,
      orientation: options.orientation(),
      kind: options.kind ?? "normal",
      outerBorder: options.outerBorder?.() ?? false,
      hasIcon: options.hasIcon?.() ?? true,
    }),
  );

  const fallbackTone = (value: UiTone | null | undefined, fallback: UiTone): UiTone =>
    value && UI_TONES.includes(value) ? value : fallback;

  const styleVars = computed<Record<string, string>>(() => {
    const layoutValue = layout.value;
    const stateColor = fallbackTone(options.stateColor?.(), "Base");
    const configured = options.color?.();
    const themeTone = fallbackTone(configured ?? stateColor, "Base");
    const iconTone = fallbackTone(options.stateColor?.() ?? configured, themeTone);
    const inset = (options.outerBorder?.() ?? false) ? 4 : 3;
    const tone = uiToneCssValue(themeTone);
    const bg = "var(--sc-background, #080808)";
    const iconCss = uiToneCssValue(iconTone);
    return {
      "--ui-btn-theme": tone,
      "--ui-btn-state": uiToneCssValue(stateColor),
      "--ui-btn-icon-color": iconCss,
      "--ui-btn-icon-sending": `color-mix(in srgb, ${iconCss} 50%, ${bg} 50%)`,
      "--ui-btn-face-normal": `color-mix(in srgb, ${tone} 20%, ${bg} 80%)`,
      "--ui-btn-face-active": `color-mix(in srgb, ${tone} 30%, ${bg} 70%)`,
      "--ui-btn-fill": `color-mix(in srgb, ${tone} 50%, ${bg} 50%)`,
      "--ui-btn-thin": `color-mix(in srgb, ${tone} 50%, ${bg} 50%)`,
      "--ui-btn-thin-hi": `color-mix(in srgb, ${tone} 67%, ${bg} 33%)`,
      "--ui-btn-sub-color": `color-mix(in srgb, ${tone} 80%, ${bg} 20%)`,
      "--ui-btn-bright": uiToneCssValue("Bright"),
      "--ui-btn-border": UI_OUTER_BORDER_COLOR,
      "--ui-btn-surface": UI_SURFACE_BACKGROUND,
      "--ui-btn-main-fs": `${layoutValue.fontSize}px`,
      "--ui-btn-icon-size": `${layoutValue.iconSize}px`,
      "--ui-btn-icon-gap": `${layoutValue.iconGap}px`,
      "--ui-btn-sub-fs": `${layoutValue.subFont}px`,
      "--ui-btn-bw": `${layoutValue.bottomBorder}px`,
      "--ui-btn-pad-x": `${layoutValue.padX}px`,
      "--ui-btn-corner": `${layoutValue.corner}px`,
      "--ui-btn-inset": `${inset}px`,
      "--ui-btn-clamp": String(layoutValue.clampLines),
      "--ui-btn-stop": "0%",
    };
  });

  return { root, width, height, layout, styleVars };
}
