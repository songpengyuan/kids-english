<script setup lang="ts">
/**
 * Progress —— reka-ui 进度条原语（shadcn-vue 层）
 *
 * 只做**行为与语义**：`role="progressbar"` + `aria-valuenow/min/max` + `data-state`。
 * 视觉全部交给调用方（`rootClass` 给轨道、`indicatorClass` 给填充；
 * `#indicator` 插槽可整体换形态），
 * 所以站点既有的 `.progress` / `.fill` 皮肤不用重画。
 *
 * 填充用 `width` 而不是 transform：`.fill::after` 那道高光条依赖填充块自身宽度，
 * 平移式填充会把它整条推出可视区。
 */
import { computed } from "vue";
import { ProgressRoot, ProgressIndicator } from "reka-ui";
import type { ClassValue } from "clsx";
import { cn } from "../../../lib/cn";

const props = withDefaults(
  defineProps<{
    value?: number;
    max?: number;
    rootClass?: ClassValue;
    indicatorClass?: ClassValue;
    /** 无障碍名，读屏念给孩子的"复习进度"之类 */
    label?: string;
  }>(),
  { value: 0, max: 100 }
);

/** 0~100 的百分比：夹紧越界值，避免超长/负值时轨道溢出 */
const percent = computed(() => {
  const max = props.max > 0 ? props.max : 100;
  return Math.min(100, Math.max(0, (props.value / max) * 100));
});
</script>

<template>
  <ProgressRoot
    :model-value="props.value"
    :max="props.max"
    :aria-label="props.label"
    :class="cn('relative w-full overflow-hidden', props.rootClass)"
  >
    <!-- 默认是连续条；给 indicator 插槽则换成调用方自己的形态（如 HUD 的一排指示灯），
         但 role/aria 仍由这个原语提供，不回落成手写 progressbar -->
    <ProgressIndicator
      v-if="!$slots.indicator"
      :class="cn('h-full w-full', props.indicatorClass)"
      :style="{ width: percent.toFixed(2) + '%' }"
    />
    <slot v-else name="indicator" />
  </ProgressRoot>
</template>
