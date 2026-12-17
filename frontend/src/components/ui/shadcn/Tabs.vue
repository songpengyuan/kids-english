<script setup lang="ts">
/**
 * Tabs —— shadcn-vue 原语（基于 reka-ui TabsRoot）
 *
 * reka-ui 承担：roving tabindex、方向键导航、aria-selected 等无障碍行为。
 * 视觉沿用项目 BaseSegmentedTabs 的「胶囊 + 滑块」语言，但改为 token 映射类，
 * 并保留大热区（每个 trigger ≥ --tap-min）与品牌滑块反馈。
 */
import { TabsRoot, TabsList, TabsTrigger } from "reka-ui";
import type { Component } from "vue";
import { cn } from "../../../lib/cn";

defineProps<{
  modelValue: string;
  items: { value: string; label: string; icon?: Component }[];
  class?: string;
}>();
const emit = defineEmits<{ "update:modelValue": [v: string] }>();
</script>

<template>
  <TabsRoot
    :model-value="modelValue"
    class="w-full"
    @update:model-value="emit('update:modelValue', $event as string)"
  >
    <TabsList
      :class="
        cn(
          'relative flex items-center gap-0 rounded-capsule bg-card p-[var(--gap-xs)]',
          'shadow-card',
          $props.class
        )
      "
    >
      <TabsTrigger
        v-for="it in items"
        :key="it.value"
        :value="it.value"
        class="seg-btn relative z-[var(--z-inner)] flex flex-1 items-center justify-center gap-[var(--gap-xs)] min-h-tap rounded-capsule font-heavy text-small text-ink-faint transition-colors duration-base data-[state=active]:text-on-tone"
        :class="{ on: it.value === modelValue }"
        @click="emit('update:modelValue', it.value)"
      >
        <span v-if="it.icon" class="w-[1em] h-[1em] [&>*]:w-[1em] [&>*]:h-[1em]">
          <component :is="it.icon" />
        </span>
        {{ it.label }}
        <!-- 选中滑块：跟随 active trigger，走品牌渐变 -->
        <span
          v-if="it.value === modelValue"
          class="absolute inset-0 -z-[var(--z-inner)] rounded-capsule bg-[var(--brand-grad)] shadow-chip-sm"
          aria-hidden="true"
        />
      </TabsTrigger>
    </TabsList>
  </TabsRoot>
</template>
