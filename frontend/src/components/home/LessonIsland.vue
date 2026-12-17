<script setup lang="ts">
/**
 * 我的脚印 · 课时小岛（Kid-First UI · P1，2026-12-17）
 *
 * 「无字也能认」的走过脚印：一张课封面 + 右下角状态角标（不显示标题文字，读名字靠点按语音 + aria-label）。
 * - 整课通关 = 绿色勾章（形状 + 颜色双编码，不只靠颜色）；
 * - 玩过一半 = 蓝点；
 * 点岛直接进 #/course/:id（本课关卡世界），不经介绍长文。
 */
import { computed } from "vue";
import { Check } from "@lucide/vue";
import type { Lesson } from "../../data/lessons";
import { emojiCoverUrl } from "../../utils/emojiCover";
import BaseButton from "../ui/BaseButton.vue";

const props = defineProps<{
  lesson: Lesson;
  /** 玩过至少一个玩法 */
  played: boolean;
  /** 本课全部玩法通关 */
  done: boolean;
  /** 当前主按钮指向的课 */
  current: boolean;
}>();

const emit = defineEmits<{ open: [] }>();

const cover = computed(() => emojiCoverUrl(props.lesson.emoji));
</script>

<template>
  <BaseButton variant="plain"
    type="button"
    class="island"
    :class="{ 'is-current': current, 'is-played': played, 'is-done': done }"
    :aria-label="`${lesson.title}，${done ? '已通关' : played ? '玩过' : '还没玩'}`"
    data-haptic
    @click="emit('open')"
  >
    <span class="island__cover" aria-hidden="true">
      <img v-if="cover" class="island__img" :src="cover" alt="" />
      <span v-else class="island__emoji">{{ lesson.emoji }}</span>
    </span>
    <span v-if="done" class="island__check" aria-hidden="true"><Check class="island__check-ico" /></span>
    <span v-else-if="played" class="island__dot" aria-hidden="true"></span>
  </BaseButton>
</template>

<style scoped>
.island {
  position: relative;
  flex: none;
  width: clamp(76px, 19vw, 104px);
  aspect-ratio: 70 / 82;
  display: grid;
  place-items: center;
  border: none;
  border-radius: clamp(16px, 2.4vh, 22px);
  /* 软胶小按键：高光顶面 + 实心底座 */
  background: var(--sk-gloss), var(--home-island-face);
  color: var(--home-island-ink);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--home-island-edge),
    var(--sk-shadow);
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.island:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--home-island-edge), var(--sk-shadow);
}
.island.is-current {
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--home-island-edge),
    0 0 0 3px color-mix(in srgb, var(--brand) 55%, transparent),
    var(--sk-shadow);
}
.island__cover {
  display: grid;
  place-items: center;
  width: 62%;
  aspect-ratio: 1;
  overflow: hidden;
}
.island__img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.island__emoji {
  font-size: clamp(32px, 9vw, 48px);
  line-height: 1;
}
/* 已通关：绿色圆角标 + 白色勾（模切白边 --sticker-border，固定白） */
.island__check {
  position: absolute;
  right: 4px;
  bottom: 4px;
  width: clamp(20px, 5.4vw, 26px);
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--ok);
  color: var(--on-tone);
  border: 2.5px solid var(--sticker-border);
  box-shadow: 0 2px 4px color-mix(in srgb, var(--black) 18%, transparent);
}
.island__check-ico {
  width: 62%;
  height: 62%;
  stroke-width: 3.2;
}
/* 玩过一半：蓝点（需与已通关的勾章在形状上可区分） */
.island__dot {
  position: absolute;
  right: 8px;
  bottom: 8px;
  width: clamp(10px, 2.6vw, 13px);
  aspect-ratio: 1;
  border-radius: 50%;
  background: var(--brand);
  box-shadow: 0 0 0 2px var(--sticker-border);
}
</style>
