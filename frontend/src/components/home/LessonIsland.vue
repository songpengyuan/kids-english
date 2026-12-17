<script setup lang="ts">
/**
 * 今日冒险岛 · 课时小岛（波 A）
 *
 * 横向排布的软胶大键：图 + 英文短标题 + 指示灯。
 * 点岛直接进 #/course/:id（本课关卡世界），不再经过介绍长文。
 * 指示灯：未玩 = 暗，玩过 = 蓝灯，整课通关 = 绿灯（不靠数字）。
 */
import { computed } from "vue";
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
    <span class="island__title">{{ lesson.title }}</span>
    <span class="island__lamp" :class="{ on: played, done }" aria-hidden="true"></span>
  </BaseButton>
</template>

<style scoped>
.island {
  flex: none;
  width: clamp(104px, 27vw, 148px);
  min-height: clamp(128px, 22vh, 172px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gap-xs);
  padding: var(--gap-s) var(--gap-xs);
  border: none;
  border-radius: var(--radius);
  /* 软胶小按键：高光顶面 + 实心底座 */
  background: var(--sk-gloss), var(--home-island-face);
  color: var(--home-island-ink);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--home-island-edge),
    var(--sk-shadow);
  text-align: center;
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
  width: clamp(54px, 14vw, 84px);
  height: clamp(54px, 14vw, 84px);
  border-radius: var(--radius-s);
  background: var(--sk-gloss), color-mix(in srgb, var(--white) 58%, transparent);
  overflow: hidden;
}
:root[data-theme="dark"] .island__cover {
  background: var(--sk-gloss), color-mix(in srgb, var(--black) 20%, transparent);
}
.island__img {
  width: 86%;
  height: 86%;
  object-fit: contain;
}
.island__emoji {
  font-size: clamp(34px, 9vw, 52px);
  line-height: 1;
}
.island__title {
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  line-height: 1.18;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
/* 指示灯：暗 = 没玩；蓝 = 玩过；绿 = 通关（饱和面 + 浅 rim） */
.island__lamp {
  flex: none;
  width: clamp(10px, 2.4vw, 13px);
  height: clamp(10px, 2.4vw, 13px);
  border-radius: 50%;
  background: var(--home-lamp-off);
  box-shadow: inset 0 -1px 2px var(--sk-base), 0 1px 0 color-mix(in srgb, var(--white) 50%, transparent);
}
.island__lamp.on {
  background: var(--brand);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--brand) 28%, transparent),
    inset 0 -1px 1px var(--sk-base);
}
.island__lamp.done {
  background: var(--home-lamp-done);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--home-lamp-done) 30%, transparent),
    inset 0 -1px 1px var(--sk-base);
}
</style>
