<script setup lang="ts">
/**
 * BaseIconTile —— 图标砖（设计系统第 ③ 层）
 *
 * 迁移（2026-12-16）：布局/尺寸改走 Tailwind token 工具类，配色仍复用
 * 全局 .tone-* 色调板（全站唯一允许的彩色来源）。
 */
import type { Tone } from "../../types";

withDefaults(
  defineProps<{
    /** 取自 base.css 的 .tone-* 色调板，是全站唯一允许的彩色来源 */
    tone?: Tone;
    size?: "md" | "sm";
  }>(),
  { tone: "blue", size: "md" }
);
</script>

<template>
  <span
    class="icon-tile inline-flex items-center justify-center flex-none rounded-tile [&>.k-ico]:w-[0.5em] [&>.k-ico]:h-[0.5em]"
    :class="[`tone-${tone}`, size === 'sm' ? 'w-[1.8em] h-[1.8em]' : 'w-[2.2em] h-[2.2em]']"
    aria-hidden="true"
  >
    <slot />
  </span>
</template>
