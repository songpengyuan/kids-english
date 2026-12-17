<script setup lang="ts">
/**
 * BaseInput —— 全站唯一的输入框壳（文本框 / 日期 / 数字 / 滑杆 range）。
 *
 * 定位与 BaseButton 的 `plain` 变体相同：**只提供语义与统一出口，不强行加视觉**。
 * 现有输入框的外观都由各自页面的 scoped 样式定义（家长门禁的大号口令框、
 * 家长中心 `.field`、播放器 `.vp-range`、播放列表 `.pl-progress`），
 * 一律改成原生 `<input>` 才能复用，视觉由调用方 `class` 决定。
 *
 * 契约：
 * - `v-model`（字符串或数字）——`type="range"|"number"` 时回传 number；
 * - 受控/非受控都支持：不传 `modelValue` 时按原生 `:value` + `@input` 用（播放器滑杆就是这样）；
 * - 其余属性（class / placeholder / min / max / step / inputmode / aria-*）原样透传；
 * - `defineExpose({ el, focus })`：需要聚焦原生元素的调用方（家长门禁自动聚焦）用它。
 */
import { computed, ref } from "vue";

const props = withDefaults(defineProps<{
  modelValue?: string | number;
  type?: string;
}>(), {
  modelValue: undefined,
  type: "text",
});

const emit = defineEmits<{ (e: "update:modelValue", v: string | number): void }>();

const el = ref<HTMLInputElement | null>(null);
const numeric = computed(() => props.type === "range" || props.type === "number");
const controlled = computed(() => props.modelValue !== undefined);

function onInput(ev: Event) {
  const target = ev.target as HTMLInputElement;
  emit("update:modelValue", numeric.value ? Number(target.value) : target.value);
}

function focus() {
  el.value?.focus();
}

defineExpose({ el, focus });
</script>

<template>
  <input
    ref="el"
    class="k-input"
    :type="type"
    v-bind="controlled ? { value: modelValue } : {}"
    @input="onInput"
  />
</template>
