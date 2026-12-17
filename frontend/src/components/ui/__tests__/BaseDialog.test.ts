// @vitest-environment jsdom
/**
 * 通用对话框：点遮罩先播退场动画再 emit close；leaving 期间重复点击不再触发。
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { mount } from "@vue/test-utils";
import BaseDialog from "../BaseDialog.vue";

describe("BaseDialog", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("点遮罩 → 180ms 后 emit close", async () => {
    const wrapper = mount(BaseDialog, {
      props: { ariaLabel: "确认" },
      slots: { default: "<p>内容</p>" },
    });
    expect(wrapper.attributes("role")).toBeUndefined();
    // 无障碍名走 aria-labelledby（sr-only 标题），不再用 aria-label 硬挂
    expect(wrapper.find('[role="dialog"]').text()).toContain("确认");
    await wrapper.find(".app-dialog-mask").trigger("click");
    expect(wrapper.emitted("close")).toBeFalsy(); // 还没到退场结束
    vi.advanceTimersByTime(200);
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("退场动画期间重复点击只 emit 一次", async () => {
    const wrapper = mount(BaseDialog, { slots: { default: "<p>内容</p>" } });
    const mask = wrapper.find(".app-dialog-mask");
    await mask.trigger("click");
    await mask.trigger("click");
    vi.advanceTimersByTime(300);
    expect(wrapper.emitted("close")).toHaveLength(1);
  });

  it("slot 暴露 close()：点卡片里的按钮同样能关", async () => {
    const wrapper = mount(BaseDialog, {
      slots: { default: `<template #default="{ close }"><button @click="close">知道了</button></template>` },
    });
    await wrapper.find("button").trigger("click");
    vi.advanceTimersByTime(300);
    expect(wrapper.emitted("close")).toHaveLength(1);
  });
});
