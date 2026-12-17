<script setup lang="ts">
/**
 * Dialog —— shadcn-vue 原语（基于 reka-ui DialogRoot）
 *
 * reka-ui 提供：焦点陷阱、Esc 关闭、aria 语义、滚动锁定等无障碍行为。
 * 视觉全部走 token 映射的 Tailwind 类 + .anim-pop，遵守「强反馈」。
 *
 * 与 BaseDialog 的差异：BaseDialog 由父组件 v-if 控制 + 180ms 退场后 emit close（旧契约），
 * 本原语用 v-model:open 标准契约，供新组件使用；旧 BaseDialog 保持不动，零回归。
 */
import { DialogRoot, DialogOverlay, DialogContent, DialogTitle, DialogClose } from "reka-ui";
import { cn } from "../../../lib/cn";

defineProps<{
  open: boolean;
  ariaLabel?: string;
  class?: string;
}>();
const emit = defineEmits<{ "update:open": [v: boolean] }>();

function onOpen(v: boolean) {
  emit("update:open", v);
}
</script>

<template>
  <DialogRoot :open="open" @update:open="onOpen">
    <DialogOverlay
      class="fixed inset-0 z-[var(--z-mask)] bg-[var(--mask-bg-soft)] data-[state=open]:animate-[pop-in_var(--dur-base)_ease-out]"
    />
    <DialogContent
      :class="
        cn(
          'fixed left-1/2 top-1/2 z-[var(--z-mask)] w-[min(420px,calc(100%-2*var(--gap-l)))]',
          'max-h-[80vh] overflow-y-auto overscroll-contain',
          '-translate-x-1/2 -translate-y-1/2 rounded-card p-[var(--gap-l)_var(--gap-m)]',
          'bg-card text-ink shadow-floaty anim-pop outline-none',
          $props.class
        )
      "
    >
      <DialogTitle v-if="ariaLabel" class="sr-only">{{ ariaLabel }}</DialogTitle>
      <slot />
      <DialogClose class="sr-only" aria-label="关闭" />
    </DialogContent>
  </DialogRoot>
</template>
