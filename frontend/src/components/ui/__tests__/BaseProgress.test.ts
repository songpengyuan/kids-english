// @vitest-environment jsdom
/**
 * BaseProgress 契约：语义（role=progressbar + aria 值）来自 reka Progress，
 * 皮肤仍是全局 `.progress` / `.fill`；越界值必须夹紧，否则轨道会被撑出容器。
 */
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import BaseProgress from "../BaseProgress.vue";

/** 取填充块的宽度百分比（Vue 会把 "30.00%" 规范化成 "30%"，所以读 style.width） */
function fillWidth(w: ReturnType<typeof mount>) {
  const el = w.find(".fill").element as HTMLElement;
  return Number.parseFloat(el.style.width);
}

describe("BaseProgress", () => {
  it("渲染成 progressbar，并把百分比写进填充块宽度", () => {
    const w = mount(BaseProgress, { props: { value: 3, max: 10, label: "复习进度" } });
    expect(w.attributes("role")).toBe("progressbar");
    expect(w.attributes("aria-label")).toBe("复习进度");
    expect(w.attributes("aria-valuenow")).toBe("3");
    expect(w.attributes("aria-valuemax")).toBe("10");
    expect(w.classes()).toContain("progress");
    expect(fillWidth(w)).toBe(30);
  });

  it("越界值夹到 0~100（超长不溢出、负数不反向）", () => {
    const over = mount(BaseProgress, { props: { value: 30, max: 10 } });
    expect(fillWidth(over)).toBe(100);
    const under = mount(BaseProgress, { props: { value: -5, max: 10 } });
    expect(fillWidth(under)).toBe(0);
  });

  it("max 传 0 也不炸（退化成按 100 算，不产生 NaN%）", () => {
    const w = mount(BaseProgress, { props: { value: 0, max: 0 } });
    expect(fillWidth(w)).toBe(0);
  });
});
