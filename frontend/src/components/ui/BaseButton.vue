<script setup lang="ts">
/**
 * BaseButton —— 通用按钮（设计系统第 ③ 层，全站唯一的按钮来源）
 *
 * 迁移（2026-12-16）：视觉与行为统一委托给 shadcn-vue 的 Button 原语
 * （cva 变体 + `.k-surface` 软胶质感 + `data-haptic`/disabled 语义）。
 * 补口（2026-12-17）：新增 `variant="plain"` 与 `size="icon"`/`audience`/`type`，
 * 让"外观已自定义的可点块"也能进库——自此页面里不再允许出现裸 `<button>`。
 *
 * 兼容契约（页面零改动）：
 * - props：variant / size / block / disabled / audience / type，emit('click', MouseEvent)；
 * - 保留 `.k-btn` / `.k-btn-<variant>` / `.k-btn-block` / `.k-btn-lg` 作为
 *   **纯标记类**（无样式）：既有测试选择器与 LessonResult/LearnStage 的
 *   布局微调（`.btn-row .k-btn`）继续生效；base.css 里旧的 `.k-btn*`
 *   视觉规则已删除，避免两套样式（unlayered 旧规则会盖住 Tailwind 工具类）。
 * - `plain`：只保留 `.k-btn` 标记 + 原生语义，不加库视觉（外观归调用方）。
 */
import { computed, useAttrs } from "vue";
import type { ButtonVariant } from "../../types";
import { Button } from "./shadcn";

const props = withDefaults(defineProps<{
  variant?: ButtonVariant;
  disabled?: boolean;
  block?: boolean;
  size?: "md" | "lg" | "icon";
  /** 双角色隔离：孩子端默认大热区，家长端紧凑 */
  audience?: "kid" | "parent";
  /** 原生 type，表单提交(Ctrl+Enter/回车)场景需传 submit */
  type?: "button" | "submit" | "reset";
  /**
   * 全局触感（data-haptic 叠层）。默认按变体推导：
   * - 库视觉按钮（green/blue/orange/gray）= 开，符合"强反馈"原则；
   * - `plain` = 关：它承接的是原本就自定义的靶/卡片，很多已自行 `hapticTap()`，
   *   默认再叠一层透明 switch 会双震，还会往按钮里插入子元素（改 DOM 结构）。
   * 需要触感时显式传 `:haptic="true"`。
   */
  haptic?: boolean;
}>(), {
  variant: "green",
  disabled: false,
  block: false,
  size: "md",
  audience: "kid",
  type: "button",
  haptic: undefined,
});

const attrs = useAttrs();
// 调用方自己写了 data-haptic（老代码的手写标注）时一律尊重，不再按变体推导。
const hapticOn = computed(
  () => props.haptic ?? ("data-haptic" in attrs ? true : props.variant !== "plain")
);

const emit = defineEmits<{ (e: "click", ev: MouseEvent): void }>();

const legacyClass = computed(() =>
  [
    "k-btn",
    `k-btn-${props.variant}`,
    props.block ? "k-btn-block" : "",
    props.size === "lg" ? "k-btn-lg" : "",
  ]
    .filter(Boolean)
    .join(" ")
);

function onClick(ev: MouseEvent) {
  if (props.disabled) return;
  // 必须带原生事件：调用方可能写 `@click.stop`（防冒泡到卡片/遮罩），
  // 无 payload 时 withModifiers 会对 undefined 调 stopPropagation 直接报错。
  emit("click", ev);
}
</script>

<template>
  <Button
    :variant="variant"
    :size="size"
    :block="block"
    :audience="audience"
    :type="type"
    :disabled="disabled"
    :haptic="hapticOn"
    :class="legacyClass"
    @click="onClick"
  >
    <slot />
  </Button>
</template>
