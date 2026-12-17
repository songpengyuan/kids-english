<script setup lang="ts">
/**
 * Popover —— 全站唯一的 reka-ui Popover 入口（shadcn-vue 原语层）
 *
 * 只负责**行为**：开合状态、点外部关闭、Esc 关闭、焦点归还、
 * trigger 的 aria-haspopup / aria-expanded / aria-controls。
 * 定位交给 floating-ui（`side` / `align` / `sideOffset`），视觉由调用方 `contentClass` 给。
 *
 * 为什么不用 PopoverPortal：视频播放器的浮层在**全屏容器内部**（全屏时只有全屏元素
 * 的子树会渲染），teleport 到 body 会直接看不见。所以这里不挂 portal，浮层原地渲染。
 *
 * 默认 `trapFocus=false`：播放器里浮层开着时，空格/K 这些快捷键还要能按。
 */
import { PopoverRoot, PopoverTrigger, PopoverContent } from "reka-ui";
import type { ClassValue } from "clsx";
import { cn } from "../../../lib/cn";

const props = withDefaults(
  defineProps<{
    open?: boolean;
    side?: "top" | "right" | "bottom" | "left";
    align?: "start" | "center" | "end";
    sideOffset?: number;
    alignOffset?: number;
    /** 模态浮层会拦背景交互并锁焦点；播放器这类工具浮层保持 false（快捷键还要能按） */
    modal?: boolean;
    contentClass?: ClassValue;
    /** 浮层的无障碍名（读屏会说"播放设置，弹出式"） */
    contentLabel?: string;
  }>(),
  { open: false, side: "top", align: "end", sideOffset: 8, modal: false }
);

const emit = defineEmits<{
  "update:open": [open: boolean];
  escapeKeyDown: [ev: KeyboardEvent];
}>();
</script>

<template>
  <PopoverRoot :open="props.open" :modal="props.modal" @update:open="emit('update:open', $event)">
    <PopoverTrigger as-child>
      <slot name="trigger" />
    </PopoverTrigger>
    <PopoverContent
      :side="props.side"
      :align="props.align"
      :side-offset="props.sideOffset"
      :align-offset="props.alignOffset"
      :aria-label="props.contentLabel"
      :class="cn(props.contentClass)"
      @escape-key-down="(ev: KeyboardEvent) => emit('escapeKeyDown', ev)"
    >
      <slot />
    </PopoverContent>
  </PopoverRoot>
</template>
