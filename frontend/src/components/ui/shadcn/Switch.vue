<script setup lang="ts">
/**
 * Switch —— shadcn-vue 原语（基于 reka-ui SwitchRoot）
 *
 * 用于家长中心的表单开关（原则 2.3：家长端可复用常规表单组件）。
 * 孩子端的状态开关（音效/主题）仍走 layout/SoundToggle 与 ThemeToggle，
 * 本原语留给家长设置区，避免改动承载导航语义的既有件。
 */
import { SwitchRoot, SwitchThumb } from "reka-ui";
import { cn } from "../../../lib/cn";

defineProps<{
  modelValue: boolean;
  ariaLabel?: string;
  class?: string;
}>();
const emit = defineEmits<{ "update:modelValue": [v: boolean] }>();
</script>

<template>
  <SwitchRoot
    :model-value="modelValue"
    :aria-label="ariaLabel"
    :class="
      cn(
        'relative inline-flex h-[var(--tap-min)] w-[calc(var(--tap-min)*1.8)]',
        'items-center rounded-capsule bg-[var(--btn-off-bg)] p-[var(--gap-xs)]',
        'transition-colors duration-base data-[state=checked]:bg-brand',
        $props.class
      )
    "
    @update:model-value="emit('update:modelValue', $event as boolean)"
  >
    <SwitchThumb
      class="block h-[calc(var(--tap-min)-2*var(--gap-xs))] w-[calc(var(--tap-min)-2*var(--gap-xs))] rounded-capsule bg-card shadow-tile transition-transform duration-base data-[state=checked]:translate-x-[calc(var(--tap-min)*0.8)]"
    />
  </SwitchRoot>
</template>
