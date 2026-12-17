<script setup lang="ts">
/**
 * BaseProgress —— 进度条（设计系统第 ② 层）
 *
 * 全站唯一的进度条入口：行为/语义走 `ui/shadcn/Progress`（reka-ui），
 * 皮肤沿用全局 `.progress` / `.fill`（含 `.fill::after` 高光、clip 态高度自适应）。
 *
 * 别再手写 `<div class="progress"><div class="fill" :style="{width:...}">`：
 * 那样没有 `role="progressbar"`，读屏读不出"复习到第几题"。
 */
import ShadcnProgress from "./shadcn/Progress.vue";

const props = withDefaults(
  defineProps<{
    /** 当前值（0~max） */
    value: number;
    max?: number;
    /** 无障碍名，如"复习进度" */
    label?: string;
  }>(),
  { max: 100 }
);
</script>

<template>
  <ShadcnProgress
    :value="props.value"
    :max="props.max"
    :label="props.label"
    root-class="progress"
    indicator-class="fill"
  />
</template>
