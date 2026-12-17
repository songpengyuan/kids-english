<script setup lang="ts">
/**
 * 通用对话框（BaseDialog）
 *
 * 迁移（2026-12-16）：遮罩/弹层行为改由 reka-ui Dialog 原语承担
 * （role=dialog、焦点陷阱、Esc 关闭、背景 aria-hidden），视觉仍是原有
 * `.app-dialog-mask` / `.app-dialog-card` + token，退场动画契约不变。
 *
 * 兼容契约（页面零改动）：
 * - 父组件仍用 `v-if` 控制显隐，关闭仍 emit('close')；
 * - 点击遮罩 / Esc / 调用 slot 的 close() 先播 180ms 收起动画再 emit('close')；
 * - slot 仍暴露 `{ close }`。
 */
import { ref } from "vue";
import { DialogRoot, DialogContent, DialogTitle, DialogDescription } from "reka-ui";

defineProps<{ ariaLabel?: string }>();
const emit = defineEmits<{ close: [] }>();

/** 收起动画中：先播退场再通知父组件移除，避免"啪一下消失" */
const leaving = ref(false);
function requestClose() {
  if (leaving.value) return;
  leaving.value = true;
  window.setTimeout(() => emit("close"), 180);
}
</script>

<template>
  <div class="app-dialog-mask" :class="{ leaving }" @click.self="requestClose">
    <DialogRoot :open="true">
      <DialogContent
        class="app-dialog-card anim-pop"
        :class="{ leaving }"
        :aria-label="ariaLabel"
        @escape-key-down.prevent="requestClose"
        @open-auto-focus="($event) => $event.preventDefault()"
      >
        <DialogTitle class="sr-only">{{ ariaLabel || "对话框" }}</DialogTitle>
        <DialogDescription class="sr-only">{{ ariaLabel || "对话框" }}</DialogDescription>
        <slot :close="requestClose" />
      </DialogContent>
    </DialogRoot>
  </div>
</template>

<style scoped>
/* 全部 token 化：--z-mask / --card-bg / --radius / --shadow-float 等真实存在。 */
.app-dialog-mask {
  position: fixed;
  inset: 0;
  z-index: var(--z-mask);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--gap-l);
  background: var(--mask-bg-soft);
  transition: opacity var(--dur-base) ease;
}
.app-dialog-mask.leaving {
  opacity: 0;
}
.app-dialog-card {
  width: min(420px, 100%);
  max-height: 80vh;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  background: var(--card-bg);
  color: var(--ink);
  border-radius: var(--radius);
  padding: var(--gap-l) var(--gap-m);
  box-shadow: var(--shadow-float);
  transition:
    opacity var(--dur-base) ease,
    transform var(--dur-base) ease;
}
.app-dialog-card.leaving {
  opacity: 0;
  transform: scale(0.94);
}
</style>
