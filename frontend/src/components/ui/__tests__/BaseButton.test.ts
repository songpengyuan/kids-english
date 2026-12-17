// @vitest-environment jsdom
/**
 * BaseButton 迁移回归：内部委托 shadcn Button 原语后，
 * 对外 props / class 标记 / click 事件 / 禁用语义必须保持原契约。
 */
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import BaseButton from "../BaseButton.vue";
import BaseDrawer from "../BaseDrawer.vue";

describe("BaseButton（shadcn Button 原语委托）", () => {
  it("保留 .k-btn* 标记类，同时使用原语工具类与软胶面", () => {
    const w = mount(BaseButton, {
      props: { variant: "orange", size: "lg", block: true },
      slots: { default: "开始" },
    });
    expect(w.element.tagName).toBe("BUTTON");
    expect(w.classes()).toEqual(expect.arrayContaining(["k-btn", "k-btn-orange", "k-btn-lg", "k-btn-block"]));
    expect(w.classes()).toEqual(expect.arrayContaining(["min-h-tap", "k-surface", "w-full", "text-title"]));
    expect(w.attributes("data-haptic")).toBeDefined();
  });

  it("disabled 透传并去掉 data-haptic；点击 emit('click')", async () => {
    const w = mount(BaseButton, { props: { disabled: true } });
    expect(w.attributes("disabled")).toBeDefined();
    expect(w.attributes("data-haptic")).toBeUndefined();
    await w.trigger("click");
    expect(w.emitted("click")).toBeUndefined();

    const ok = mount(BaseButton, { slots: { default: "好" } });
    await ok.trigger("click");
    expect(ok.emitted("click")).toHaveLength(1);
  });
});

describe("BaseDrawer（reka-ui Dialog 委托）", () => {
  it("open 时渲染对话框语义，点关闭 emit close", async () => {
    const w = mount(BaseDrawer, {
      props: { open: true, title: "播放列表" },
      slots: { default: "<p>内容</p>" },
    });
    const dialog = w.find('[role="dialog"]');
    expect(dialog.exists()).toBe(true);
    expect(w.text()).toContain("播放列表");
    await w.find(".drawer-close").trigger("click");
    expect(w.emitted("close")).toHaveLength(1);
  });

  it("open=false 不渲染遮罩", () => {
    const w = mount(BaseDrawer, { props: { open: false, title: "x" } });
    expect(w.find(".drawer-mask").exists()).toBe(false);
  });
});

describe("BaseButton 的 plain 变体（自定义外观的可点块）", () => {
  it("只带标记类，不叠组件库视觉、不叠触感叠层", () => {
    const w = mount(BaseButton, { props: { variant: "plain" }, slots: { default: "x" } });
    expect(w.element.tagName).toBe("BUTTON");
    expect(w.classes()).toEqual(expect.arrayContaining(["k-btn", "k-btn-plain"]));
    // plain 的意义就是"外观归调用方"：不应出现库的最小高度/圆角/软胶面
    expect(w.classes()).not.toContain("min-h-tap");
    expect(w.classes()).not.toContain("k-surface");
    // data-haptic 会往按钮里插透明 switch 子元素，plain 默认不叠（防双震/改 DOM）
    expect(w.attributes("data-haptic")).toBeUndefined();
    expect(w.findAll("input")).toHaveLength(0);
  });

  it("需要触感时可显式打开", () => {
    const w = mount(BaseButton, { props: { variant: "plain", haptic: true } });
    expect(w.attributes("data-haptic")).toBe("");
  });

  it("点击冒泡事件带原生 MouseEvent（@click.stop 才能工作）", async () => {
    const w = mount(BaseButton, { props: { variant: "plain" } });
    await w.trigger("click");
    const ev = w.emitted("click")![0][0] as MouseEvent;
    expect(ev).toBeInstanceOf(Event);
    expect(typeof ev.stopPropagation).toBe("function");
  });

  it("type 透传：表单里的提交按钮仍是 submit", () => {
    const w = mount(BaseButton, { props: { variant: "plain", type: "submit" } });
    expect(w.attributes("type")).toBe("submit");
  });
});
