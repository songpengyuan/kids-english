<script setup lang="ts">
/**
 * BaseDrawer —— 底部抽屉（原手写 Transition + 遮罩）
 *
 * 迁移（2026-12-16）：遮罩/弹层行为统一委托 reka-ui Dialog 原语
 * （role=dialog、焦点陷阱、Esc 关闭、背景 aria-hidden），保留原有
 * props（open/title/dark）、header 插槽与 close 事件契约。
 */
import { DialogRoot, DialogContent, DialogTitle } from "reka-ui";

defineProps<{ open: boolean; title?: string; dark?: boolean }>();
const emit = defineEmits<{ (e: "close"): void }>();
</script>

<template>
  <div v-if="open" class="drawer-mask" @click.self="emit('close')">
    <DialogRoot :open="true">
      <DialogContent
        class="drawer"
        :class="{ dark }"
        :aria-label="title"
        @escape-key-down.prevent="emit('close')"
      >
        <div v-if="title || $slots.header" class="drawer-head">
          <slot name="header">
            <DialogTitle class="drawer-title">{{ title }}</DialogTitle>
            <button class="drawer-close" aria-label="关闭" @click="emit('close')">✕</button>
          </slot>
        </div>
        <div class="drawer-body">
          <slot />
        </div>
      </DialogContent>
    </DialogRoot>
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
.drawer {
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
.drawer.dark {
  background: var(--player-surface);
}
.drawer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--gap-m) var(--gap-m) var(--gap-s);
  border-bottom: 1px solid var(--line);
}
.drawer.dark .drawer-head {
  border-bottom-color: var(--mask-control);
}
.drawer-title {
  margin: 0;
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
  color: var(--ink);
}
.drawer.dark .drawer-title {
  color: var(--player-text);
}
.drawer-close {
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
.drawer-close:active {
  background: var(--btn-plain-deep);
}
.drawer.dark .drawer-close {
  background: var(--mask-control);
  color: var(--mask-ink);
}
.drawer-body {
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
  .drawer {
    animation: none;
  }
}
</style>
