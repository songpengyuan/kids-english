<script setup lang="ts">
/**
 * 今日冒险门（Kid-First UI · P1，2026-12-17）
 *
 * 首页唯一的"主物"：一颗大金门（≥ 36vh 高，flex 撑满剩余空间），
 * 门面上从上到下只有三样：课封面的圆舷窗 → 「今天玩什么」小字 → 大字「开玩」+ 课名。
 * 不识字的孩子也能认出最大的这颗按下去就进课（点它 → #/course/:id 地图）。
 * 只负责展示与发出 open；选哪一课、去哪条路由由 PracticeView 决定。
 */
import { computed } from "vue";
import { Play } from "@lucide/vue";
import type { Lesson } from "../../data/lessons";
import { emojiCoverUrl } from "../../utils/emojiCover";
import BaseButton from "../ui/BaseButton.vue";

const props = defineProps<{
  lesson: Lesson;
  /** 主行动文案：开始玩 / 继续玩 / 今日冒险 */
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
    <span class="adv-door__lamp" aria-hidden="true"></span>
    <span class="adv-door__porthole">
      <img v-if="cover" class="adv-door__img" :src="cover" alt="" aria-hidden="true" />
      <span v-else class="adv-door__emoji" aria-hidden="true">{{ lesson.emoji }}</span>
    </span>
    <span class="adv-door__kicker">今天玩什么</span>
    <span class="adv-door__cta">
      {{ label }}
      <Play class="adv-door__play" aria-hidden="true" />
    </span>
    <span class="adv-door__title">{{ lesson.title }}</span>
  </BaseButton>
</template>

<style scoped>
.adv-door {
  position: relative;
  width: 100%;
  flex: 1;
  min-height: clamp(190px, 36vh, 330px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: clamp(12px, 2vh, 20px) clamp(14px, 3vw, 28px) clamp(14px, 2.4vh, 24px);
  border: none;
  border-radius: var(--radius-toy);
  /* 软胶玩具机 L2：高光顶面 + 金色实体机壳（与冒险金键同一族） */
  background: var(--sk-gloss), var(--adv-face);
  color: var(--adv-ink);
  box-shadow:
    0 var(--sk-depth-lg) 0 var(--adv-edge),
    var(--sk-shadow);
  text-align: center;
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
/* 门顶右侧的指示灯：材质高光，不抢内容 */
.adv-door__lamp {
  position: absolute;
  top: clamp(8px, 1.4vh, 12px);
  right: clamp(14px, 4vw, 24px);
  width: clamp(28px, 8vw, 44px);
  height: clamp(6px, 0.9vh, 8px);
  border-radius: 999px;
  background: var(--home-lamp-on);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--white) 55%, transparent), 0 1px 2px var(--sk-base);
  opacity: 0.9;
  pointer-events: none;
}
/* 圆舷窗：课封面像贴在门上的玩具窗（用 --adv-panel 随主题切换，暗色不发白光） */
.adv-door__porthole {
  flex: none;
  display: grid;
  place-items: center;
  width: clamp(78px, 12vh, 104px);
  height: clamp(78px, 12vh, 104px);
  margin-bottom: clamp(4px, 1vh, 10px);
  border-radius: 50%;
  background: var(--sk-gloss), var(--adv-panel);
  box-shadow:
    inset 0 5px 0 color-mix(in srgb, var(--black) 6%, transparent),
    0 5px 0 color-mix(in srgb, var(--adv-edge) 26%, transparent);
  overflow: hidden;
}
.adv-door__img {
  width: 84%;
  height: 84%;
  object-fit: contain;
}
.adv-door__emoji {
  font-size: clamp(40px, 8vh, 64px);
  line-height: 1;
}
.adv-door__kicker {
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  letter-spacing: 0.1em;
  opacity: 0.78;
}
.adv-door__cta {
  display: inline-flex;
  align-items: center;
  gap: 0.22em;
  font-size: clamp(28px, 4.8vh, 46px);
  font-weight: var(--fw-strong);
  line-height: 1.08;
  white-space: nowrap;
}
.adv-door__play {
  width: 0.74em;
  height: 0.74em;
  flex: none;
  fill: currentColor;
  stroke-width: 2.6;
}
.adv-door__title {
  max-width: 100%;
  font-size: var(--fs-kid);
  font-weight: var(--fw-mid);
  line-height: 1.22;
  opacity: 0.86;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
}
</style>
