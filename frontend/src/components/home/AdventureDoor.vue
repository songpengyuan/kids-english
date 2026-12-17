<script setup lang="ts">
/**
 * 今日冒险岛 · 主门（波 A 首屏最大控件）
 *
 * 一颗大软胶「门」：图 + 「开始玩 / 继续玩 / 今日冒险」+ 课名。
 * 不识字的孩子也能认出最大的那颗按下去就进课（点它 → #/course/:id 地图）。
 * 只负责展示与发出 open；选哪一课、去哪条路由由 PracticeView 决定。
 */
import { computed } from "vue";
import { Play, Sparkles } from "@lucide/vue";
import type { Lesson } from "../../data/lessons";
import { emojiCoverUrl } from "../../utils/emojiCover";
import BaseButton from "../ui/BaseButton.vue";

const props = defineProps<{
  lesson: Lesson;
  /** 主行动文案：继续玩 / 今日冒险 */
  label: string;
}>();

const emit = defineEmits<{ open: [] }>();

const cover = computed(() => emojiCoverUrl(props.lesson.emoji));
</script>

<template>
  <BaseButton variant="plain"
    type="button"
    class="adv-door"
    :aria-label="`${label}：${lesson.title}`"
    data-haptic
    @click="emit('open')"
  >
    <span class="adv-door__glow" aria-hidden="true"></span>
    <span class="adv-door__cover">
      <img v-if="cover" class="adv-door__img" :src="cover" alt="" aria-hidden="true" />
      <span v-else class="adv-door__emoji" aria-hidden="true">{{ lesson.emoji }}</span>
    </span>
    <span class="adv-door__text">
      <span class="adv-door__kicker">今天玩什么</span>
      <span class="adv-door__cta">
        <Sparkles v-if="label === '今日冒险'" class="adv-door__spark" aria-hidden="true" />
        {{ label }}
      </span>
      <span class="adv-door__title">{{ lesson.title }}</span>
    </span>
    <span class="adv-door__go" aria-hidden="true">
      <Play class="adv-door__play" />
    </span>
  </BaseButton>
</template>

<style scoped>
.adv-door {
  position: relative;
  width: 100%;
  display: flex;
  align-items: center;
  gap: clamp(10px, 2.4vw, 20px);
  min-height: clamp(112px, 21vh, 168px);
  padding: clamp(12px, 2.4vh, 22px) clamp(14px, 3vw, 26px);
  border: none;
  border-radius: var(--radius);
  /* 软胶玩具机 L2：高光顶面 + 金色实体机壳（与冒险金键同一族） */
  background: var(--sk-gloss), var(--adv-face);
  color: var(--adv-ink);
  box-shadow:
    0 var(--sk-depth-lg) 0 var(--adv-edge),
    var(--sk-shadow);
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  -webkit-user-select: none;
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.adv-door:active {
  transform: translateY(calc(var(--sk-depth-lg) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--adv-edge), var(--sk-shadow);
}
/* 顶缘一抹指示灯光：只是材质高光，不抢内容 */
.adv-door__glow {
  position: absolute;
  top: clamp(6px, 1vh, 10px);
  right: clamp(12px, 3vw, 24px);
  width: clamp(34px, 8vw, 56px);
  height: clamp(7px, 1.4vh, 10px);
  border-radius: 999px;
  background: var(--home-lamp-on);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--white) 55%, transparent), 0 1px 2px var(--sk-base);
  opacity: 0.9;
  pointer-events: none;
}
.adv-door__cover {
  flex: none;
  display: grid;
  place-items: center;
  width: clamp(74px, 19vw, 112px);
  height: clamp(74px, 19vw, 112px);
  border-radius: var(--radius-s);
  background: var(--sk-gloss), color-mix(in srgb, var(--white) 62%, transparent);
  box-shadow: inset 0 2px 0 color-mix(in srgb, var(--white) 55%, transparent);
  overflow: hidden;
}
:root[data-theme="dark"] .adv-door__cover {
  background: var(--sk-gloss), color-mix(in srgb, var(--black) 20%, transparent);
}
.adv-door__img {
  width: 86%;
  height: 86%;
  object-fit: contain;
}
.adv-door__emoji {
  font-size: clamp(44px, 12vw, 72px);
  line-height: 1;
}
.adv-door__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.adv-door__kicker {
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  opacity: 0.78;
}
.adv-door__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.25em;
  font-size: clamp(26px, 4.6vh, 44px);
  font-weight: var(--fw-strong);
  line-height: 1.12;
  white-space: nowrap;
}
.adv-door__spark {
  width: 0.72em;
  height: 0.72em;
  flex: none;
}
.adv-door__title {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.88;
}
.adv-door__go {
  flex: none;
  display: grid;
  place-items: center;
  width: clamp(48px, 10vmin, 68px);
  height: clamp(48px, 10vmin, 68px);
  border-radius: 50%;
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--brand-dark),
    var(--sk-shadow);
}
.adv-door__play {
  width: 46%;
  height: 46%;
  fill: currentColor;
  stroke-width: 2.6;
}
</style>
