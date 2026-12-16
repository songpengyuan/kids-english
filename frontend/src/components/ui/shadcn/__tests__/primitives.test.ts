// @vitest-environment jsdom
/**
 * shadcn 原语契约测试：验证 reka-ui 行为 + cva 变体映射正确。
 * 这些测试锁定"迁移后行为不退化"，是后续替换的回归网。
 */
import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import Button from "../Button.vue";
import Tabs from "../Tabs.vue";
import Switch from "../Switch.vue";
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

describe("shadcn Switch", () => {
  it("reka-ui SwitchRoot 反映 checked 状态", () => {
    const w = mount(Switch, { props: { modelValue: true, ariaLabel: "音效" } });
    const sw = w.find('[role="switch"]');
    expect(sw.attributes("aria-checked")).toBe("true");
    expect(sw.attributes("aria-label")).toBe("音效");
  });
});
