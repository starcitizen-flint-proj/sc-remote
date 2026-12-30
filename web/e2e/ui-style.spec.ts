import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { openSettings, pairViaUi, setScenario } from "./helpers";

const MATRIX_ORIGIN = "http://127.0.0.1:8891";
const REVIEW_DIR = join(process.cwd(), "test-results", "ui-review");
const SUITES = [
  "titleText",
  "valueLamp",
  "progress",
  "circleTrace",
  "staticInput",
  "notices",
  "tierBoundaries",
];
const KNOWN_SPEC_GAPS: Readonly<Record<string, ReadonlySet<string>>> = {};

interface Violation {
  caseId: string;
  kind: string;
  detail: string;
}

mkdirSync(REVIEW_DIR, { recursive: true });

async function openMatrix(page: Page, suite: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${MATRIX_ORIGIN}/ui-matrix.html?suite=${suite}`);
  await page.locator(".matrix-case").first().waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(600);
}

test.describe("UI 样式矩阵", () => {
  for (const suite of SUITES) {
    test(`${suite}：几何、裁剪与重叠检查`, async ({ page }) => {
      await openMatrix(page, suite);
      const violations = await page.evaluate((): Violation[] => {
        const out: Violation[] = [];
        const TEXT_SELECTOR = [
          ".ui-title__text",
          ".ui-text__content",
          ".ui-text__empty",
          ".ui-value__label",
          ".ui-value__num",
          ".ui-value__unit",
          ".ui-lamp__main",
          ".ui-lamp__hint",
          ".ui-progress__label",
          ".ui-progress__num",
          ".ui-progress__unit",
          ".ui-progress-fill__label",
          ".ui-progress-fill__num",
          ".ui-progress-fill__unit",
          ".ui-progress-circle__label",
          ".ui-progress-circle__num",
          ".ui-progress-circle__unit",
          ".ui-trace__label",
          ".ui-trace__num",
          ".ui-trace__unit",
          ".ui-btn__label",
          ".ui-btn__sub",
          ".ui-placeholder__text",
          ".ui-notice__text",
        ].join(",");
        const isVisible = (el: Element): boolean => {
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0.5 && rect.height > 0.5;
        };
        const rectText = (r: DOMRect): string =>
          `${r.left.toFixed(1)},${r.top.toFixed(1)} ${r.width.toFixed(1)}x${r.height.toFixed(1)}`;
        const intersect = (a: DOMRect, b: DOMRect): number => {
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          return w > 0 && h > 0 ? w * h : 0;
        };
        for (const caseEl of Array.from(document.querySelectorAll<HTMLElement>(".matrix-case"))) {
          const caseId = caseEl.dataset.case ?? "";
          const frame = caseEl.querySelector<HTMLElement>(".matrix-frame");
          const root = frame?.firstElementChild as HTMLElement | null;
          if (!frame || !root) {
            out.push({ caseId, kind: "missing-root", detail: "未渲染组件根节点" });
            continue;
          }
          const expectedW = Number(caseEl.dataset.w);
          const expectedH = Number(caseEl.dataset.h);
          const autoHeight = caseEl.dataset.component === "notice";
          if (
            Math.abs(root.offsetWidth - expectedW) > 1 ||
            (!autoHeight && Math.abs(root.offsetHeight - expectedH) > 1)
          ) {
            out.push({
              caseId,
              kind: "root-size",
              detail: `期望 ${expectedW}×${expectedH}，实际 ${root.offsetWidth}×${root.offsetHeight}`,
            });
          }
          const hasOuter = /outer-border/.test(root.className);
          const expectTier = caseEl.dataset.expectTier;
          if (expectTier && root.getAttribute("data-tier") !== expectTier) {
            out.push({
              caseId,
              kind: "tier",
              detail: `期望档位 ${expectTier}，实际 ${root.getAttribute("data-tier") ?? "无"}`,
            });
          }
          const stage = root.querySelector<HTMLElement>(".ui-progress-circle__stage");
          if (stage && (root.classList.contains("ui-progress-circle"))) {
            const shortSide = Math.min(root.offsetWidth, root.offsetHeight);
            const outerInset = hasOuter ? 4 : 3;
            const expected = shortSide - outerInset * 2;
            const actual = stage.offsetWidth;
            if (Math.abs(actual - expected) > 1) {
              out.push({
                caseId,
                kind: "circle-stage-size",
                detail: `期望圆环边长 ${expected}px，实际 ${actual}px`,
              });
            }
          }
          const rootRect = root.getBoundingClientRect();
          const inset = hasOuter ? 4 : 3;
          const verticalInset = root.getAttribute("data-tier") === "micro" ? 1 : inset;
          const contentBoundary = {
            left: rootRect.left + inset,
            top: rootRect.top + verticalInset,
            right: rootRect.right - inset,
            bottom: rootRect.bottom - verticalInset,
          };
          const texts = Array.from(root.querySelectorAll<HTMLElement>(TEXT_SELECTOR)).filter(
            (el) => isVisible(el) && !el.classList.contains("ui-btn__sub--hidden"),
          );
          for (const el of texts) {
            if (el.closest(".ui-text__inner")) continue;
            const rect = el.getBoundingClientRect();
            const padStyle = getComputedStyle(el);
            // padding-block + 负 margin 是给字形上下伸部留的墨迹空间，边界判断排除该 padding。
            const inkTop = rect.top + (Number.parseFloat(padStyle.paddingTop) || 0);
            const inkBottom = rect.bottom - (Number.parseFloat(padStyle.paddingBottom) || 0);
            const tol = 1.5;
            if (
              rect.left < contentBoundary.left - tol ||
              rect.right > contentBoundary.right + tol ||
              inkTop < contentBoundary.top - tol ||
              inkBottom > contentBoundary.bottom + tol
            ) {
              // line-clamp / ellipsis 造成的内容盒超出由 overflow 裁切属于规则允许的截断。
              const style = getComputedStyle(el);
              const allowsEllipsis =
                style.textOverflow === "ellipsis" ||
                style.webkitLineClamp !== "none" ||
                el.classList.contains("ui-btn__label--clamp");
              const horizontalOnly =
                rect.left < contentBoundary.left - tol || rect.right > contentBoundary.right + tol;
              // UI_STYLE 3.4.5 / 3.8.3 溢出兜底：标记 overflow 后允许横向溢出（不静默缩字号）。
              const overflowFallback = /--overflow\b/.test(root.className);
              if (!(allowsEllipsis && horizontalOnly) && !overflowFallback) {
                out.push({
                  caseId,
                  kind: "text-out-of-bounds",
                  detail: `${el.className || el.tagName} ${rectText(rect)} 超出内容区 ${JSON.stringify(contentBoundary)}`,
                });
              }
            }
            const style = getComputedStyle(el);
            const clamped =
              style.webkitLineClamp !== "none" || el.classList.contains("ui-btn__label--clamp");
            if (
              style.overflow === "hidden" &&
              el.clientHeight > 0 &&
              el.scrollHeight > el.clientHeight + 1 &&
              !el.classList.contains("ui-text__content") &&
              !clamped
            ) {
              out.push({
                caseId,
                kind: "text-clipped",
                detail: `${el.className || el.tagName} scrollHeight=${el.scrollHeight} clientHeight=${el.clientHeight}`,
              });
            }
          }
          for (let i = 0; i < texts.length; i += 1) {
            for (let j = i + 1; j < texts.length; j += 1) {
              const a = texts[i];
              const b = texts[j];
              if (!a || !b) continue;
              if (a.contains(b) || b.contains(a)) continue;
              const ar = a.getBoundingClientRect();
              const br = b.getBoundingClientRect();
              const area = intersect(ar, br);
              const overlapW = Math.min(ar.right, br.right) - Math.max(ar.left, br.left);
              const overlapH = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top);
              if (area > 1 && overlapW > 1 && overlapH > 1) {
                out.push({
                  caseId,
                  kind: "text-overlap",
                  detail: `${a.className} 与 ${b.className} 重叠 ${area.toFixed(1)}px²`,
                });
              }
            }
          }
          const lamp = root.querySelector<HTMLElement>(".ui-value__lamp");
          const content = root.querySelector<HTMLElement>(".ui-value__content");
          if (lamp && content && isVisible(lamp) && isVisible(content)) {
            const area = intersect(lamp.getBoundingClientRect(), content.getBoundingClientRect());
            if (area > 1) {
              out.push({ caseId, kind: "lamp-overlap", detail: `警示灯与内容重叠 ${area.toFixed(1)}px²` });
            }
          }
          const overflow = /--overflow\b/.test(root.className);
          const ellipsis = root.querySelector<HTMLElement>(".ui-value__ellipsis, .ui-lamp__ellipsis");
          if (overflow) {
            if (!ellipsis || !isVisible(ellipsis) || ellipsis.textContent !== "…") {
              out.push({ caseId, kind: "overflow-ellipsis", detail: "溢出兜底缺少可见省略号" });
            } else {
              const ellipsisRect = ellipsis.getBoundingClientRect();
              if (
                ellipsisRect.left < rootRect.left - 0.5 ||
                ellipsisRect.right > rootRect.right + 0.5 ||
                ellipsisRect.top < rootRect.top - 0.5 ||
                ellipsisRect.bottom > rootRect.bottom + 0.5
              ) {
                out.push({ caseId, kind: "overflow-ellipsis", detail: "省略号超出组件边界" });
              }
              if (lamp && isVisible(lamp) && intersect(ellipsisRect, lamp.getBoundingClientRect()) > 0.5) {
                out.push({ caseId, kind: "overflow-ellipsis", detail: "省略号与警示灯重叠" });
              }
            }
          } else if (ellipsis) {
            out.push({ caseId, kind: "overflow-ellipsis", detail: "非溢出状态不应显示省略号" });
          }
          if (root.classList.contains("ui-progress")) {
            const mode = root.getAttribute("data-height-mode");
            if (caseId === "bar-narrow" && mode !== "compact") {
              out.push({ caseId, kind: "progress-height-mode", detail: `期望 compact，实际 ${mode}` });
            }
            if (caseId === "seg-narrow" && mode !== "hide-unit") {
              out.push({ caseId, kind: "progress-height-mode", detail: `期望 hide-unit，实际 ${mode}` });
            }
            if (caseId === "seg-narrow" && root.querySelector(".ui-progress__unit")) {
              out.push({ caseId, kind: "progress-height-mode", detail: "hide-unit 模式仍渲染了单位" });
            }
          }
        }
        return out;
      });
      const gapCases = KNOWN_SPEC_GAPS[suite] ?? new Set<string>();
      const knownGaps = violations.filter((item) => gapCases.has(item.caseId));
      const strict = violations.filter((item) => !gapCases.has(item.caseId));
      const reportPath = join(REVIEW_DIR, `audit-${suite}.json`);
      writeFileSync(reportPath, JSON.stringify({ strict, knownGaps }, null, 2));
      await page.screenshot({ path: join(REVIEW_DIR, `matrix-${suite}.png`), fullPage: true });
      if (suite === "circleTrace") {
        await expect(page.locator('[data-case="circle-xl"] .ui-progress-circle__center')).toBeVisible();
      }
      expect(strict, `几何问题见 ${reportPath}`).toEqual([]);
    });
  }
});

test.describe("按钮方向试排", () => {
  test("仅纵向布局且竖排单列才计入更优，多列换行不算", async ({ page }) => {
    await openMatrix(page, "orientationProbe");
    const rows = await page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>(".orientation-probe")).map((el) => ({
        case: el.dataset.case ?? "",
        component: el.dataset.component ?? "",
        kind: el.dataset.kind ?? "",
        autoOrientation: el.dataset.autoOrientation,
        autoTier: el.dataset.autoTier,
        autoFontSize: Number(el.dataset.autoFontSize),
        currentVerticalTier: el.dataset.currentVerticalTier,
        currentVerticalFontSize: Number(el.dataset.currentVerticalFontSize),
        currentVerticalTruncated: el.dataset.currentVerticalTruncated === "true",
        verticalTextTier: el.dataset.verticalTextTier,
        verticalTextFontSize: Number(el.dataset.verticalTextFontSize),
        verticalTextTruncated: el.dataset.verticalTextTruncated === "true",
        verticalTextSubVisible: el.dataset.verticalTextSubVisible === "true",
        verticalTextColumns: Number(el.dataset.verticalTextColumns),
        verticalTextSingleColumn: el.dataset.verticalTextSingleColumn === "true",
        verticalTextBetter: el.dataset.verticalTextBetter === "true",
        fixesTruncation: el.dataset.fixesTruncation === "true",
      })),
    );
    const reportPath = join(REVIEW_DIR, "orientation-probe.json");
    writeFileSync(reportPath, JSON.stringify(rows, null, 2));
    await page.screenshot({ path: join(REVIEW_DIR, "matrix-orientationProbe.png"), fullPage: true });

    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      // 只评估纵向布局按钮，而且当前用例集里没有任何单列且字号更大的“更优”结果。
      expect(row.autoOrientation, row.case).toBe("vertical");
      expect(row.verticalTextBetter, row.case).toBe(false);
      if (row.verticalTextColumns > 1) {
        expect(row.verticalTextSingleColumn, row.case).toBe(false);
        expect(row.fixesTruncation, row.case).toBe(false);
      }
    }
    const byCase = Object.fromEntries(rows.map((row) => [row.case, row]));

    // 此前会被判成“更优”的多列用例现在必须被排除：列数 2，不算更优。
    for (const caseId of [
      "probe-tap-80x160-hold5",
      "probe-tap-80x160-fuel6",
      "probe-tap-48x72-lock2",
      "probe-hold-80x160-hold5",
      "probe-timed_hold-80x160-hold5",
      "probe-confirm-80x160-hold5",
      "probe-switch-120x200-hold5",
    ]) {
      expect(byCase[caseId], caseId).toMatchObject({
        verticalTextColumns: 2,
        verticalTextSingleColumn: false,
        verticalTextBetter: false,
      });
    }
    // 单列竖排：可以修复截断，但没有字号提升，因此也不算“更优尺寸”。
    expect(byCase["probe-tap-28x69-lights"]).toMatchObject({
      currentVerticalTruncated: true,
      verticalTextFontSize: 12,
      verticalTextColumns: 1,
      verticalTextSingleColumn: true,
      verticalTextTruncated: false,
      fixesTruncation: true,
      verticalTextBetter: false,
    });
    expect(byCase["probe-tap-28x81-lock4"]).toMatchObject({
      currentVerticalTruncated: true,
      verticalTextColumns: 1,
      verticalTextSingleColumn: true,
      verticalTextTruncated: false,
      fixesTruncation: true,
      verticalTextBetter: false,
    });

    // 其他输入组件的副文本槽位仍在预览内可见，且多列竖排不改变结论。
    for (const [caseId, expectedSub] of [
      ["probe-hold-80x160-hold5", "HOLD"],
      ["probe-timed_hold-80x160-hold5", "DELY"],
      ["probe-confirm-80x160-hold5", "CONF"],
      ["probe-switch-120x200-hold5", "ON"],
    ] as const) {
      const card = page.locator(`[data-case="${caseId}"]`);
      expect(byCase[caseId]?.verticalTextSubVisible, caseId).toBe(true);
      const sub = card.locator(".probe-vtext__sub");
      await expect(sub).toHaveText(expectedSub);
      const previewBox = await card.locator(".probe-vtext").boundingBox();
      const subBox = await sub.boundingBox();
      const labelBox = await card.locator(".probe-vtext__label").boundingBox();
      expect(previewBox, `${caseId} 预览盒`).toBeTruthy();
      expect(subBox, `${caseId} 副文本盒`).toBeTruthy();
      expect(labelBox, `${caseId} 主文本盒`).toBeTruthy();
      expect(subBox!.y).toBeGreaterThanOrEqual(previewBox!.y);
      expect(subBox!.y + subBox!.height).toBeLessThanOrEqual(
        previewBox!.y + previewBox!.height + 0.5,
      );
      expect(labelBox!.y + labelBox!.height).toBeLessThanOrEqual(subBox!.y + 0.5);
      await expect(card.locator(".probe-card--current .ui-btn")).toHaveAttribute(
        "data-orientation",
        "vertical",
      );
    }

    const preview = page.locator('[data-case="probe-tap-28x69-lights"] .probe-vtext__label');
    const previewStyle = await preview.evaluate((el) => {
      const style = getComputedStyle(el);
      return { fontSize: style.fontSize, writingMode: style.writingMode };
    });
    expect(previewStyle.fontSize).toBe("12px");
    expect(previewStyle.writingMode).toBe("vertical-rl");
    expect(reportPath.length).toBeGreaterThan(0);
  });
});

test.describe("UI 样式交互态", () => {
  test("悬停、按下与禁用态", async ({ page }) => {
    await openMatrix(page, "staticInput");
    const tap = page.locator('[data-case="tap-h-56"] .ui-btn');
    const pseudo = async (prop: "border-top-color" | "background-color"): Promise<string> =>
      tap.evaluate((el, name) => getComputedStyle(el, "::before").getPropertyValue(name), prop);
    const normalBorder = await pseudo("border-top-color");
    const normalBg = await pseudo("background-color");
    await tap.hover();
    await page.waitForTimeout(120);
    const hoverBorder = await pseudo("border-top-color");
    expect(hoverBorder).not.toBe(normalBorder);
    await page.mouse.down();
    await page.waitForTimeout(120);
    const activeBg = await pseudo("background-color");
    expect(activeBg).not.toBe(normalBg);
    await page.mouse.up();
    await page.waitForTimeout(120);
    expect(await pseudo("background-color")).toBe(normalBg);

    const switchButton = page.locator('[data-case="switch-on"] .ui-btn');
    const switchBorder = async (): Promise<{ left: string; top: string }> =>
      switchButton.evaluate((el) => {
        const style = getComputedStyle(el, "::before");
        return { left: style.borderLeftColor, top: style.borderTopColor };
      });
    const switchNormal = await switchBorder();
    await switchButton.hover();
    await page.waitForTimeout(120);
    const switchHover = await switchBorder();
    expect(switchHover.top).not.toBe(switchNormal.top);
    expect(switchHover.left).toBe(switchNormal.left);

    const disabled = page.locator('[data-case="tap-disabled"] .ui-btn');
    const disabledOpacity = await disabled.evaluate((el) => getComputedStyle(el).opacity);
    expect(disabledOpacity).toBe("0.5");
    const disabledBorder = await disabled.evaluate(
      (el) => getComputedStyle(el, "::before").borderTopColor,
    );
    await disabled.hover({ force: true });
    await page.waitForTimeout(120);
    expect(
      await disabled.evaluate((el) => getComputedStyle(el, "::before").borderTopColor),
    ).toBe(disabledBorder);
  });

  test("hold 按住替换图标并旋转，松开与移出恢复", async ({ page }) => {
    await openMatrix(page, "staticInput");
    const hold = page.locator('[data-case="hold-h"] .ui-btn');
    const box = await hold.boundingBox();
    expect(box).toBeTruthy();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await expect(hold).toHaveClass(/ui-btn--holding/);
    await expect
      .poll(() =>
        hold.locator(".ui-btn__icon-normal").evaluate((el) => getComputedStyle(el).opacity),
      )
      .toBe("0");
    const down = await hold.evaluate((el) => {
      const loader = el.querySelector<HTMLElement>(".ui-btn__icon-loader");
      return {
        loaderOpacity: loader ? getComputedStyle(loader).opacity : null,
        loaderAnimation: loader ? getComputedStyle(loader).animationName : null,
        loaderIcon: loader?.dataset.icon ?? null,
      };
    });
    expect(down.loaderOpacity).toBe("1");
    expect(down.loaderAnimation).toContain("ui-btn-spin");
    expect(down.loaderIcon).toBe("refresh-cw");
    await page.mouse.up();
    await expect(hold).not.toHaveClass(/ui-btn--holding/);
    await expect
      .poll(() =>
        hold.locator(".ui-btn__icon-normal").evaluate((el) => getComputedStyle(el).opacity),
      )
      .toBe("1");

    // 按下后移出指针应取消按住，不保持旋转态。
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await expect(hold).toHaveClass(/ui-btn--holding/);
    await page.mouse.move(box!.x - 20, box!.y - 20);
    await expect(hold).not.toHaveClass(/ui-btn--holding/);
    await page.mouse.up();
  });

  test("timed_hold 冷却覆盖层推进与结束恢复", async ({ page }) => {
    await openMatrix(page, "staticInput");
    const button = page.locator('[data-case="timed-h"] .ui-btn');
    const box = await button.boundingBox();
    expect(box).toBeTruthy();
    await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
    await page.mouse.down();
    await expect(button).toHaveAttribute("data-state", "running");
    const stopOf = (): Promise<number> =>
      button.evaluate((el) =>
        Number.parseFloat(getComputedStyle(el).getPropertyValue("--ui-btn-stop")),
      );
    const fillOpacity = (): Promise<string> =>
      button.locator(".ui-btn__fill").evaluate((el) => getComputedStyle(el).opacity);
    await expect.poll(fillOpacity, { timeout: 600 }).toBe("1");
    const first = await stopOf();
    await page.waitForTimeout(300);
    const second = await stopOf();
    expect(second).toBeGreaterThan(first);
    await page.mouse.up();
    // 松开不打断冷却。
    await expect(button).toHaveAttribute("data-state", "running");
    // 冷却结束进入 160ms 恢复，再回到 idle。
    await expect(button).toHaveAttribute("data-state", /fading|idle/, { timeout: 3000 });
    await expect(button).toHaveAttribute("data-state", "idle", { timeout: 1500 });
    expect(await stopOf()).toBe(0);
    expect(await fillOpacity()).toBe("0");
  });

  test("confirm 确认倒计时、二次确认与超时取消", async ({ page }) => {
    await openMatrix(page, "staticInput");
    const button = page.locator('[data-case="confirm-h"] .ui-btn');
    await button.click();
    await expect(button).toHaveAttribute("data-state", "armed");
    await expect(button).toHaveAttribute("aria-pressed", "true");
    const stopOf = (): Promise<number> =>
      button.evaluate((el) =>
        Number.parseFloat(getComputedStyle(el).getPropertyValue("--ui-btn-stop")),
      );
    await expect
      .poll(() =>
        button.locator(".ui-btn__icon-confirm").evaluate((el) => getComputedStyle(el).opacity),
      )
      .toBe("1");
    const icon = await button.locator(".ui-btn__icon-confirm").evaluate((el) => ({
      animation: getComputedStyle(el).animationName,
      icon: (el as HTMLElement).dataset.icon,
    }));
    expect(icon.animation).toContain("ui-btn-confirm-pulse");
    expect(icon.icon).toBe("pointer");
    const initialStop = await stopOf();
    await page.waitForTimeout(350);
    expect(await stopOf()).toBeLessThan(initialStop);
    await button.click();
    await expect(button).toHaveAttribute("data-state", "locking");
    await expect(button).not.toHaveClass(/ui-btn--armed/);
    await expect(button).toHaveAttribute("data-state", "idle", { timeout: 1000 });

    await openMatrix(page, "interactive");
    const short = page.locator('[data-case="lab-confirm-short"] .ui-btn');
    await short.click();
    await expect(short).toHaveAttribute("data-state", "armed");
    await expect(short).toHaveAttribute("data-state", /locking|idle/, { timeout: 1500 });
    await expect(short).toHaveAttribute("data-state", "idle", { timeout: 1000 });
    await expect(short).toHaveAttribute("aria-pressed", "false");
    expect(await short.locator(".ui-btn__icon-confirm").evaluate((el) => getComputedStyle(el).opacity)).toBe("0");
  });

  test("发送中图标变色与结果图标反馈时序", async ({ page }) => {
    await openMatrix(page, "interactive");
    const root = page.locator('[data-case="lab-result"] .ui-btn');
    const normalColor = await root
      .locator(".ui-btn__icon-wrap")
      .evaluate((el) => getComputedStyle(el).color);
    await page.locator('[data-lab-sending="true"]').click();
    await expect(root).toHaveClass(/ui-btn--sending/);
    const sendingColor = await root
      .locator(".ui-btn__icon-wrap")
      .evaluate((el) => getComputedStyle(el).color);
    expect(sendingColor).not.toBe(normalColor);
    await page.locator('[data-lab-sending="false"]').click();
    await expect(root).not.toHaveClass(/ui-btn--sending/);
    expect(
      await root.locator(".ui-btn__icon-wrap").evaluate((el) => getComputedStyle(el).color),
    ).toBe(normalColor);

    for (const [result, iconName] of [
      ["success", "check"],
      ["error", "x"],
      ["unknown", "question-mark"],
    ] as const) {
      await page.locator(`[data-lab-result="${result}"]`).click();
      // 50ms 交叉淡化完成后处于 100ms 静态显示期（总计 200ms）。
      await page.waitForTimeout(70);
      const shown = await root.evaluate((el) => {
        const icon = el.querySelector<HTMLElement>(".ui-btn__icon-result");
        const normal = el.querySelector<HTMLElement>(".ui-btn__icon-normal");
        return {
          hasResult: el.classList.contains("ui-btn--result"),
          icon: icon?.dataset.icon ?? null,
          opacity: icon ? getComputedStyle(icon).opacity : null,
          normalOpacity: normal ? getComputedStyle(normal).opacity : null,
        };
      });
      expect(shown.hasResult).toBe(true);
      expect(shown.icon).toBe(iconName);
      expect(shown.opacity).toBe("1");
      expect(shown.normalOpacity).toBe("0");
      await page.waitForTimeout(220);
      await expect(root).not.toHaveClass(/ui-btn--result/);
      expect(await root.locator(".ui-btn__icon-result").count()).toBe(0);
      await page.locator('[data-lab-result="clear"]').click();
      await page.waitForTimeout(20);
    }
  });
});

async function panelShot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(REVIEW_DIR, `${name}.png`), fullPage: false });
}

test.describe("UI 样式面板场景", () => {
  test("竖屏副屏与各档缩放", async ({ page, request }) => {
    await page.setViewportSize({ width: 960, height: 1440 });
    await setScenario(request, "ship_flight");
    await pairViaUi(page, request, { permission: "viewer" });
    await panelShot(page, "panel-portrait-960x1440");
    await openSettings(page);
    const dialog = page.getByRole("dialog", { name: "面板设置" });
    await dialog.getByRole("button", { name: "放大" }).click();
    for (let i = 0; i < 9; i += 1) await dialog.getByRole("button", { name: "放大" }).click();
    await expect(dialog.getByTestId("zoom-percent")).toHaveText("150%");
    await dialog.getByRole("button", { name: "关闭" }).click();
    await panelShot(page, "panel-portrait-zoom150");
  });

  test("桌面宽屏", async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await setScenario(request, "ship_flight");
    await pairViaUi(page, request, { permission: "viewer" });
    await panelShot(page, "panel-desktop-1440x900");
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(400);
    await panelShot(page, "panel-desktop-1920x1080");
  });

  test("移动端竖屏与设置抽屉", async ({ page, request }) => {
    await page.setViewportSize({ width: 800, height: 1200 });
    await setScenario(request, "on_foot");
    await pairViaUi(page, request, { permission: "viewer" });
    await panelShot(page, "panel-mobile-800x1200");
    await openSettings(page);
    await panelShot(page, "panel-mobile-settings-drawer");
  });

  test("细网格预设与编辑网格", async ({ page, request }) => {
    await page.setViewportSize({ width: 960, height: 1440 });
    const raw = JSON.parse(
      readFileSync(join(process.cwd(), "..", "contracts", "presets", "v1", "defaults.json"), "utf8"),
    ) as { presets: Array<{ id: string; preset: Record<string, unknown> }> };
    const base = raw.presets.find((item) => item.id === "default");
    expect(base).toBeTruthy();
    const fine = structuredClone(base!);
    fine.id = "fine-grid";
    const preset = fine.preset as {
      name: string;
      style: Record<string, unknown>;
      layout: Record<string, unknown>;
      components: Array<{ placement: { x: number; w: number } }>;
    };
    preset.name = "细网格总览";
    preset.style.border = true;
    preset.layout = { type: "grid", columns: 24, rows: 40, cell_size: 36 };
    for (const component of preset.components) {
      component.placement.x = Math.min(24 - component.placement.w, Math.round(component.placement.x * 1.5));
    }
    const entries = [{ id: "fine-grid", preset: fine.preset }];
    await page.goto(`${new URL(page.url()).origin}/pair`).catch(() => undefined);
    await page.goto("/pair");
    await page.evaluate((data) => {
      localStorage.setItem("sc-remote.presets.v1", JSON.stringify(data.entries));
      localStorage.setItem(
        "sc-remote.preset-selection.v1",
        JSON.stringify({ active_preset_id: "fine-grid", pinned: true }),
      );
    }, { entries });
    await setScenario(request, "ship_flight");
    await pairViaUi(page, request, { permission: "viewer" });
    await expect(page.locator(".preset-canvas")).toHaveAttribute("style", /864px/);
    await panelShot(page, "panel-fine-grid-36");
    await page.getByRole("button", { name: "编辑布局" }).click();
    await page.waitForTimeout(300);
    await panelShot(page, "panel-fine-grid-edit");
  });
});
