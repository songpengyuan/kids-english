<script setup lang="ts">
/**
 * Dialog —— 全站唯一的 reka-ui Dialog 入口（shadcn-vue 原语层）
 *
 * 这个组件只负责**行为**：role="dialog"、焦点陷阱、Esc 关闭、滚动锁定、
 * 背景 aria-hidden、点外部的事件。**视觉一律由调用方给**（`overlayClass` /
 * `contentClass`），所以下面四种形态共用同一套行为，样式 0 变化：
 *
 *   · BaseDialog     居中卡片 + 180ms 退场（自有遮罩）
 *   · BaseDrawer     底部抽屉（自有遮罩）
 *   · ParentGate     家长门禁（modal=false + trapFocus，自有遮罩）
 *   · HeroZoomViewer 大图查看（自有遮罩 + 退场动画）
 *
 * 为什么要收在这里：reka-ui 只要在业务组件里被 import 一次，焦点 / Esc /
 * aria 的实现就多一份，改一处漏三处。`guard-ui` 现已禁止 `ui/shadcn/` 之外
 * 出现 `from "reka-ui"`。
 *
 * 标题：dialog 必须能被读出名字，所以 `title` 渲染成 sr-only 的 DialogTitle，
 * 视觉标题仍由调用方自己画；不给则用 "对话框" 兜底。
 */
import { DialogRoot, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from "reka-ui";
import type { ClassValue } from "clsx";
import { cn } from "../../../lib/cn";

const props = withDefaults(
  defineProps<{
    /** 父组件用 v-if 控制显隐时保持默认 true 即可 */
    open?: boolean;
    /** sr-only 标题（无障碍名） */
    title?: string;
    /** sr-only 描述，补充说明用途 */
    description?: string;
    /** false = 不拦截背景交互（门禁这类"不是全屏遮挡"的弹层） */
    modal?: boolean;
    trapFocus?: boolean;
    /** 是否渲染自带遮罩；调用方自己画遮罩时传 false */
    overlay?: boolean;
    overlayClass?: ClassValue;
    contentClass?: ClassValue;
    /** 打开时不自动聚焦第一个可聚焦元素（调用方自己管焦点时用） */
    preventAutoFocus?: boolean;
    /** modal=false 但仍要对读屏声明"这是模态"（门禁场景） */
    forceAriaModal?: boolean;
  }>(),
  { open: true, modal: true, trapFocus: true, overlay: true, preventAutoFocus: false }
);

const emit = defineEmits<{
  "update:open": [open: boolean];
  escapeKeyDown: [ev: KeyboardEvent];
  pointerDownOutside: [ev: Event];
}>();

function onAutoFocus(ev: Event) {
  if (props.preventAutoFocus) ev.preventDefault();
}
</script>

<template>
  <DialogRoot :open="props.open" :modal="props.modal" @update:open="emit('update:open', $event)">
    <DialogOverlay v-if="props.overlay" :class="cn('fixed inset-0', props.overlayClass)" />
    <DialogContent
      :class="cn('outline-none', props.contentClass)"
      :trap-focus="props.trapFocus"
      :aria-modal="props.forceAriaModal ? 'true' : undefined"
      @escape-key-down="(ev: KeyboardEvent) => emit('escapeKeyDown', ev)"
      @pointer-down-outside="(ev: Event) => emit('pointerDownOutside', ev)"
      @open-auto-focus="onAutoFocus"
    >
      <DialogTitle class="sr-only">{{ props.title || "对话框" }}</DialogTitle>
      <DialogDescription v-if="props.description" class="sr-only">{{ props.description }}</DialogDescription>
      <slot />
    </DialogContent>
  </DialogRoot>
</template>
