<script setup lang="ts">
/**
 * Button —— shadcn-vue 原语（基于 reka-ui Primitive）
 *
 * 与项目 BaseButton 的关系：BaseButton 保持旧契约（页面零改动），
 * 本组件是新体系的基础件，供后续新组件与逐步迁移使用。
 * 两者视觉同源（同一组 token + 同一 cva 变体），迁移期并存不冲突。
 */
import { Primitive } from "reka-ui";
import { computed } from "vue";
import { cn } from "../../../lib/cn";
import { buttonVariants, type ButtonVariantsProps } from "./button-variants";

type Props = ButtonVariantsProps & {
  as?: string;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
  /** 是否叠加全局触感（元素带 data-haptic）；调用方已自行 hapticTap 时关掉避免双震 */
  haptic?: boolean;
};

const props = withDefaults(defineProps<Props>(), {
  as: "button",
  variant: "green",
  size: "md",
  block: false,
  audience: "kid",
  haptic: true,
});


const classes = computed(() =>
  // plain：短路 cva —— 只给语义，不加任何库视觉（外观由调用方 scoped 样式定义）。
  // 不能靠 cva 里写零值去"抵消" base 的 min-h-tap/text-on-tone：同为 min-height
  // 的冲突类谁在产物 CSS 里靠后谁生效，不可控（见 UI-FRAMEWORK-MIGRATION 第 8.1 条）。
  props.variant === "plain"
    ? "k-btn"
    : cn(
        buttonVariants({
          variant: props.variant,
          size: props.size,
          block: props.block,
          audience: props.audience,
        })
      )
);
</script>

<template>
  <Primitive :as="as" :as-child="false" :type="as === 'button' ? type ?? 'button' : undefined" :class="classes" :disabled="as === 'button' ? disabled : undefined" :data-haptic="disabled || !haptic ? undefined : ''">
    <slot />
  </Primitive>
</template>
