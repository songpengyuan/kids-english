<script setup lang="ts">
/**
 * BaseDrawer —— 底部抽屉（原手写 Transition + 遮罩）
 *
 * 迁移（2026-12-16）：遮罩/弹层行为委托 Dialog 原语（role=dialog、焦点陷阱、
 * Esc 关闭、背景 aria-hidden），保留原有 props（open/title/dark）、header
 * 插槽与 close 事件契约。
 * 2026-12-17：原语统一走 `ui/shadcn/Dialog`。
 */
import { Dialog as ShadcnDialog } from "./shadcn";
import BaseButton from "./BaseButton.vue";

defineProps<{ open: boolean; title?: string; dark?: boolean }>();
const emit = defineEmits<{ (e: "close"): void }>();
</script>

<template>
  <div v-if="open" class="drawer-mask" @click.self="emit('close')">
    <ShadcnDialog
      :title="title || '抽屉'"
      :overlay="false"
      :content-class="['drawer', { dark }]"
      @escape-key-down.prevent="emit('close')"
    >
      <div v-if="title || $slots.header" class="drawer-head">
        <slot name="header">
          <span class="drawer-title">{{ title }}</span>
          <BaseButton variant="plain" class="drawer-close" aria-label="关闭" @click="emit('close')">✕</BaseButton>
        </slot>
      </div>
      <div class="drawer-body">
        <slot />
      </div>
    </ShadcnDialog>
  </div>
</template>

<style scoped>
.drawer-mask {
  position: fixed;
  inset: 0;
  z-index: var(--z-drawer);
  background: var(--mask-bg-soft);
  display: flex;
  align-items: flex-end;
  animation: drawer-mask-in var(--dur-base) ease;
}
:deep(.drawer) {
  width: 100%;
  max-width: 480px;
  margin: 0 auto;
  background: var(--card-bg);
  border-radius: var(--radius) var(--radius) 0 0;
  max-height: 70vh;
  display: flex;
  flex-direction: column;
  animation: drawer-in var(--dur-base) var(--ease-out);
}
:deep(.drawer.dark) {
  background: var(--player-surface);
}
:deep(.drawer-head) {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--gap-m) var(--gap-m) var(--gap-s);
  border-bottom: 1px solid var(--line);
}
:deep(.drawer.dark .drawer-head) {
  border-bottom-color: var(--mask-control);
}
:deep(.drawer-title) {
  margin: 0;
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
  color: var(--ink);
}
:deep(.drawer.dark .drawer-title) {
  color: var(--player-text);
}
:deep(.drawer-close) {
  width: var(--tap-min);
  height: var(--tap-min);
  border-radius: var(--radius-pill);
  background: var(--btn-plain-bg);
  color: var(--ink-soft);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: var(--fs-title);
  flex: none;
  transition: background var(--dur-fast);
}
:deep(.drawer-close:active) {
  background: var(--btn-plain-deep);
}
:deep(.drawer.dark .drawer-close) {
  background: var(--mask-control);
  color: var(--mask-ink);
}
:deep(.drawer-body) {
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}
@keyframes drawer-mask-in {
  from {
    opacity: 0;
  }
}
@keyframes drawer-in {
  from {
    transform: translateY(100%);
  }
}
@media (prefers-reduced-motion: reduce) {
  .drawer-mask,
  :deep(.drawer) {
    animation: none;
  }
}
</style>
