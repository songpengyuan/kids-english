<script setup lang="ts">
/**
 * BaseSectionTitle —— 区块小标题（设计系统第 ③ 层）
 *
 * 迁移：样式从 base.css 迁到 Tailwind token 工具类，保留语义类名。
 */
</script>

<template>
  <h3 class="section-title m-0 pl-xs text-small font-heavy text-ink-soft">
    <slot />
  </h3>
</template>
