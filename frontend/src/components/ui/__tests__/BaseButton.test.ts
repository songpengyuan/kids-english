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
