<script setup lang="ts">
/**
 * BaseMetricTile —— 指标块（设计系统第 ③ 层）
 *
 * 迁移：样式从 base.css 迁到 Tailwind token 工具类，保留语义类名。
 */
defineProps<{
  value: string | number;
  /** 总量分母；不传表示这不是一个"x/y"型的指标 */
  total?: string | number;
  label: string;
}>();
</script>

<template>
  <div class="metric flex flex-col items-center gap-xs">
    <span class="metric__num text-title font-heavy text-ink leading-[1.1]">
      {{ value }}<small v-if="total !== undefined" class="metric__total text-small font-mid text-ink-faint">/{{ total }}</small>
    </span>
    <span class="metric__label text-small font-mid text-ink-faint">{{ label }}</span>
  </div>
</template>
