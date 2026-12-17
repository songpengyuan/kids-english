// @vitest-environment jsdom
/**
 * shadcn 原语契约测试：验证 reka-ui 行为 + cva 变体映射正确。
 * 这些测试锁定"迁移后行为不退化"，是后续替换的回归网。
 */
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import Button from "../Button.vue";
import Progress from "../Progress.vue";
import Switch from "../Switch.vue";
import Tabs from "../Tabs.vue";
import { buttonVariants } from "../button-variants";

describe("shadcn Button", () => {
  it("cva 变体产出正确的 surface 变量类", () => {
    expect(buttonVariants({ variant: "blue" })).toContain("[--surface-face:var(--blue)]");
    expect(buttonVariants({ variant: "blue" })).toContain("k-surface");
    expect(buttonVariants({ size: "lg" })).toContain("text-title");
    expect(buttonVariants({ block: true })).toContain("w-full");
  });

  it("渲染为原生 button 且带大热区与 data-haptic", () => {
    const w = mount(Button, { slots: { default: "点我" } });
    expect(w.element.tagName).toBe("BUTTON");
    expect(w.classes()).toContain("min-h-tap");
    expect(w.attributes("type")).toBe("button");
    expect(w.attributes("data-haptic")).toBe("");
  });

  it("disabled 时不标注 data-haptic（不吞关键点击）", () => {
    const w = mount(Button, { props: { disabled: true } });
    expect(w.attributes("disabled")).toBeDefined();
    expect(w.attributes("data-haptic")).toBeUndefined();
  });

  it("card + icon 变体用于图标开关；haptic=false 时不强加全局触感", () => {
    const w = mount(Button, {
      props: { variant: "card", size: "icon", haptic: false },
      slots: { default: "x" },
    });
    expect(w.classes()).toContain("rounded-capsule");
    expect(w.classes()).toContain("bg-card");
    expect(w.attributes("data-haptic")).toBeUndefined();
  });
});

describe("shadcn Tabs", () => {
  it("reka-ui TabsTrigger 带正确的 aria-selected 与 value", () => {
    const w = mount(Tabs, {
      props: {
        modelValue: "b",
        items: [
          { value: "a", label: "A" },
          { value: "b", label: "B" },
        ],
      },
    });
    const triggers = w.findAll('[role="tab"]');
    expect(triggers).toHaveLength(2);
    expect(triggers[1].attributes("aria-selected")).toBe("true");
    expect(triggers[0].attributes("aria-selected")).toBe("false");
  });
});

describe("shadcn Progress", () => {
  it("reka Progress 给出 progressbar 语义，填充按百分比给宽度（夹到 0~100）", () => {
    const w = mount(Progress, { props: { value: 25, max: 50, label: "音量" } });
    expect(w.attributes("role")).toBe("progressbar");
    expect(w.attributes("aria-label")).toBe("音量");
    const fill = w.element.lastElementChild as HTMLElement;
    expect(fill.dataset.state).toBe("loading");
    expect(fill.style.width).toBe("50%");

    const over = mount(Progress, { props: { value: 999, max: 10 } });
    expect((over.element.lastElementChild as HTMLElement).style.width).toBe("100%");
  });
});

describe("shadcn Switch", () => {
  it("role=switch：aria-checked 跟随 modelValue，标签透传为无障碍名", () => {
    const off = mount(Switch, { props: { modelValue: false, label: "静音乐乐鸟语音导览" } });
    const offBtn = off.find('[role="switch"]');
    expect(offBtn.exists()).toBe(true);
    expect(offBtn.attributes("aria-checked")).toBe("false");
    expect(offBtn.attributes("aria-label")).toBe("静音乐乐鸟语音导览");

    const on = mount(Switch, { props: { modelValue: true, label: "静音乐乐鸟语音导览" } });
    expect(on.find('[role="switch"]').attributes("aria-checked")).toBe("true");
  });

  it("点击触发 update:modelValue（切换行为交给 reka-ui，不手写 aria）", async () => {
    const w = mount(Switch, { props: { modelValue: true, label: "导览" } });
    const btn = w.find('[role="switch"]');
    await btn.trigger("click");
    expect(w.emitted("update:modelValue")).toEqual([[false]]);
    // 受控：父级没回写前状态不变
    expect(btn.attributes("aria-checked")).toBe("true");
  });
});
