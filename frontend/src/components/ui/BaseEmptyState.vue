<script setup lang="ts">
/**
 * BaseEmptyState —— 空状态（设计系统第 ③ 层）
 *
 * 「还没有数据」的页面统一成一个，保证"空"这件事在全站长得一样。
 * 迁移（2026-12-16）：样式从 base.css 全局类迁到 Tailwind token 工具类，
 * 保留 `.empty*` 作为语义标记；对外 props/插槽不变。
 */
defineProps<{
  title: string;
  desc?: string;
}>();
</script>

<template>
  <div class="empty flex flex-col items-center justify-center gap-s text-center">
    <slot name="icon" />
    <p class="empty__title text-title font-heavy text-ink-soft">{{ title }}</p>
    <p v-if="desc" class="empty__desc text-small text-ink-faint">{{ desc }}</p>
    <slot />
  </div>
</template>
