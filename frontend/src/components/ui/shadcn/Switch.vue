<script setup lang="ts">
/**
 * Switch —— 开关原语（shadcn-vue 层，基于 reka-ui SwitchRoot）
 *
 * 只做**行为与语义**：`role="switch"` + `aria-checked` + 键盘切换（reka-ui 承担），
 * 视觉是项目自己的「软胶囊拨钮」：开 = 品牌色，关 = 分隔线灰，走 tokens.css，
 * 暗色随 data-theme 自动切换。
 *
 * 首个使用方：宝箱 · 家长角「乐乐鸟语音导览」静音开关（Kid-First UI · P0）。
 */
import { SwitchRoot, SwitchThumb } from "reka-ui";

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    /** 无障碍名（读屏念给家长听） */
    label?: string;
    disabled?: boolean;
  }>(),
  { disabled: false }
);
const emit = defineEmits<{ "update:modelValue": [v: boolean] }>();
</script>

<template>
  <SwitchRoot
    :model-value="props.modelValue"
    :disabled="props.disabled"
    :aria-label="props.label"
    class="switch-root"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <SwitchThumb class="switch-thumb" />
  </SwitchRoot>
</template>

<style scoped>
.switch-root {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex: none;
  width: 52px;
  height: 30px;
  padding: 0;
  border: none;
  border-radius: var(--radius-pill);
  background: var(--line);
  cursor: pointer;
  touch-action: manipulation;
  transition: background var(--dur-fast) var(--ease-out);
}
.switch-root[data-state="checked"] {
  background: var(--brand);
}
.switch-root:disabled {
  opacity: 0.5;
  cursor: default;
}
.switch-thumb {
  display: block;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--sticker-border);
  box-shadow: 0 1px 3px color-mix(in srgb, var(--black) 25%, transparent);
  transform: translateX(3px);
  transition: transform var(--dur-fast) var(--ease-pop);
}
.switch-root[data-state="checked"] .switch-thumb {
  transform: translateX(25px);
}
</style>
