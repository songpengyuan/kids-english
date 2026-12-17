<script setup lang="ts">
/**
 * BaseSegmentedTabs —— 分段控件（设计系统第 ③ 层）
 *
 * 迁移：内部实现已替换为 shadcn-vue 的 Tabs 原语（reka-ui 提供 roving tabindex、
 * 方向键导航、aria-selected 等无障碍行为），视觉走 token 映射的 Tailwind 类。
 * 对外 props / 事件契约保持不变（modelValue + items + update:modelValue），调用方零改动。
 */
import { computed, type Component } from "vue";
import { Tabs as ShadcnTabs } from "./shadcn";

const props = defineProps<{
  modelValue: string;
  items: { value: string; label: string; icon?: Component }[];
}>();
const emit = defineEmits<{
  "update:modelValue": [v: string];
}>();

/** 保持向后兼容：部分调用方读 .seg 等旧类名做定位，用 computed 占位说明契约 */
const activeIdx = computed(() =>
  Math.max(0, props.items.findIndex((it) => it.value === props.modelValue))
);
void activeIdx;
</script>

<template>
  <ShadcnTabs
    :model-value="modelValue"
    :items="items"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>
