<script setup lang="ts">
/**
 * BaseEmojiTile —— 内容 emoji 的圆角贴纸底座（设计系统第 ③ 层）
 *
 * 迁移（2026-12-16）：scoped CSS 改为 Tailwind token 工具类；保留 `.emoji-tile`
 * 根类名作为父级 :deep() 尺寸覆盖的挂点（LessonClipPlayer / ListenView）。
 */
import { computed } from "vue";
import type { Tone } from "../../types";
import { emojiCoverUrl } from "../../utils/emojiCover";

const props = withDefaults(
  defineProps<{
    emoji: string;
    /** 取自 base.css 的 .tone-* 色调板，是全站唯一允许的彩色来源 */
    tone?: Tone;
    /** md=列表行内 / lg=封面、头部这类主视觉位 / xl=播放页大封面 */
    size?: "md" | "lg" | "xl";
  }>(),
  { tone: "blue", size: "md" }
);

/** 有自托管封面图（public/covers/）就用图——跨设备像素级一致；
 *  资产集外的 emoji 回退文本渲染（见 utils/emojiCover.ts） */
const cover = computed(() => emojiCoverUrl(props.emoji));

/** 尺寸：底座 = emoji 字号的倍数（随流体字号一起缩放） */
const sizeClass = computed(() => {
  switch (props.size) {
    case "lg":
      return "w-[1.6em] h-[1.6em] text-emoji-xl";
    case "xl":
      return "w-[1.25em] h-[1.25em] text-[length:var(--fs-emoji-hero)] rounded-card";
    default:
      return "w-[1.75em] h-[1.75em] text-emoji-l";
  }
});
</script>

<template>
  <span
    class="emoji-tile inline-flex items-center justify-center flex-none leading-none rounded-tile"
    :class="[`tone-${tone}`, `emoji-tile--${size}`, sizeClass]"
    aria-hidden="true"
  >
    <img v-if="cover" class="emoji-tile__img w-[72%] h-[72%] object-contain" :src="cover" alt="" />
    <template v-else>{{ emoji }}</template>
  </span>
</template>
