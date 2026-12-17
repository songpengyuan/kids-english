// @vitest-environment jsdom
/**
 * BaseInput 契约：v-model（字符串/数字）、受控/非受控都能用。
 * 非受控是给播放器滑杆留的路（`:value` + `@input` 直连原生）。
 */
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import BaseInput from "../BaseInput.vue";

describe("BaseInput", () => {
  it("文本输入回传字符串", async () => {
    const w = mount(BaseInput, { props: { modelValue: "" } });
    const el = w.element as HTMLInputElement;
    el.value = "丞丞";
    await w.trigger("input");
    expect(w.emitted("update:modelValue")![0]).toEqual(["丞丞"]);
    expect(w.classes()).toContain("k-input");
  });

  it("range/number 回传 number（滑杆别把数值变成字符串）", async () => {
    const w = mount(BaseInput, { props: { modelValue: 0, type: "range", min: 0, max: 100 } });
    const el = w.element as HTMLInputElement;
    el.value = "42";
    await w.trigger("input");
    expect(w.emitted("update:modelValue")![0]).toEqual([42]);
  });

  it("非受控模式不写 value，原生 :value 才生效", () => {
    const w = mount(BaseInput, { props: { type: "range" }, attrs: { value: 30 } });
    expect((w.element as HTMLInputElement).value).toBe("30");
  });

  it("暴露原生元素与 focus()（家长门禁自动聚焦用）", () => {
    const w = mount(BaseInput, { props: { modelValue: "" } });
    expect((w.vm as unknown as { el: HTMLInputElement }).el).toBe(w.element);
    expect(typeof (w.vm as unknown as { focus: () => void }).focus).toBe("function");
  });
});
