<script setup lang="ts">
/**
 * BaseButton —— 通用按钮（设计系统第 ③ 层）
 *
 * 迁移（2026-12-16）：视觉与行为统一委托给 shadcn-vue 的 Button 原语
 * （cva 变体 + `.k-surface` 软胶质感 + `data-haptic`/disabled 语义）。
 *
 * 兼容契约（页面零改动）：
 * - props 仍是 variant / size / block / disabled，仍 emit('click')；
 * - 保留 `.k-btn` / `.k-btn-<variant>` / `.k-btn-block` / `.k-btn-lg` 作为
 *   **纯标记类**（无样式）：既有测试选择器与 LessonResult/LearnStage 的
 *   布局微调（`.btn-row .k-btn`）继续生效；base.css 里旧的 `.k-btn*`
 *   视觉规则已删除，避免两套样式（unlayered 旧规则会盖住 Tailwind 工具类）。
 */
import { computed } from "vue";
import type { ButtonVariant } from "../../types";
import { Button } from "./shadcn";

const props = withDefaults(defineProps<{
  variant?: ButtonVariant;
  disabled?: boolean;
  block?: boolean;
  size?: "md" | "lg";
}>(), {
  variant: "green",
  disabled: false,
  block: false,
  size: "md",
});

const emit = defineEmits<{ (e: "click"): void }>();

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
</script>

<template>
  <Button
    :variant="variant"
    :size="size"
    :block="block"
    :disabled="disabled"
    :class="legacyClass"
    @click="emit('click')"
  >
    <slot />
  </Button>
</template>
