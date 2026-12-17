<script setup lang="ts">
/**
 * 每课主题条：进课时第一眼知道"这是哪个世界"。
 *
 * 为什么不做整页背景装饰：课时目录是一屏铺满的不透明卡片列表，四角的大号淡 emoji
 * 实测只剩一条边能透出来（走查截图确认），等于白做。改成顶栏下方一条 52px 的彩色条：
 * 颜色直接复用本课 tone（已有 6 色），右侧贴 3 个场景装饰并裁切在条内。
 *
 * 游戏化小彩蛋：装饰配了词（lessonTheme 的 word 字段）就变成可点读的场景按钮——
 * 点 ⛵ 读 boat、点 🌙 读 moon，每课的词都不一样，孩子点着玩顺便复习。
 */
import { computed, onBeforeUnmount, ref } from "vue";
import { lessonThemeOf } from "../../data/lessonTheme";
import type { Lesson } from "../../data/lessons";
import { speakWord } from "../../services/speech";
import BaseButton from "../ui/BaseButton.vue";

const props = defineProps<{ lesson: Lesson }>();
const theme = computed(() => lessonThemeOf(props.lesson));

/** 只显示前 3 个装饰（条内空间），和以前一致 */
const shown = computed(() => theme.value.decor.slice(0, 3));

/** 刚点过的那个装饰：弹一下，给孩子"我点到了"的即时反馈 */
const popped = ref<number | null>(null);
let popTimer: ReturnType<typeof setTimeout> | null = null;
function onTapWord(word: string, index: number) {
  popped.value = index;
  if (popTimer) clearTimeout(popTimer);
  popTimer = setTimeout(() => (popped.value = null), 420);
  void speakWord(word, { lessonId: props.lesson.id });
}
onBeforeUnmount(() => {
  if (popTimer) clearTimeout(popTimer);
});
</script>

<template>
  <div class="lesson-banner" :class="'tone-' + lesson.tone">
    <span class="lesson-banner__emoji" aria-hidden="true">{{ lesson.emoji }}</span>
    <span class="lesson-banner__name">{{ theme.name }}</span>
    <span class="lesson-banner__decor">
      <template v-for="(d, i) in shown" :key="i">
        <BaseButton variant="plain"
          v-if="d.word"
          type="button"
          class="lesson-banner__word"
          :class="{ 'is-pop': popped === i }"
          :aria-label="`朗读 ${d.word}`"
          @click.stop="onTapWord(d.word, i)"
        >{{ d.emoji }}</BaseButton>
        <span v-else class="lesson-banner__deco" aria-hidden="true">{{ d.emoji }}</span>
      </template>
    </span>
  </div>
</template>

<style scoped>
.lesson-banner {
  flex: 0 0 auto;
  height: 52px;
  display: flex;
  align-items: center;
  gap: var(--gap-s);
  padding: 0 var(--gap-m);
  border-radius: var(--radius-pill);
  overflow: hidden;
  position: relative;
}
.lesson-banner__emoji {
  font-size: 26px;
  line-height: 1;
  filter: drop-shadow(var(--tone-ink-shadow));
}
.lesson-banner__name {
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  letter-spacing: 0.02em;
}
.lesson-banner__decor {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 2px;
}
/* 静态装饰（没配词）：纯气氛，压暗当远景 */
.lesson-banner__deco {
  font-size: 36px;
  line-height: 1;
  opacity: 0.42;
  filter: blur(0.4px) saturate(0.95);
  user-select: none;
}
/* 可点读装饰：比静态的亮一点，点下去弹一下 */
.lesson-banner__word {
  appearance: none;
  border: none;
  background: transparent;
  /* 视觉尺寸不变，命中区外扩到约 50px（儿童手指点得准） */
  padding: 8px 10px;
  margin: -8px -10px;
  font-size: 34px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.62;
  border-radius: var(--radius-s);
  transition: transform var(--dur-fast), opacity var(--dur-fast);
  /* 手指点不准：外扩命中区，视觉尺寸不变 */
  touch-action: manipulation;
}
.lesson-banner__word:active {
  transform: scale(0.9);
}
.lesson-banner__word.is-pop {
  animation: banner-word-pop 0.42s ease-out;
}
@keyframes banner-word-pop {
  0% {
    transform: scale(1);
  }
  35% {
    transform: scale(1.28) rotate(-6deg);
  }
  100% {
    transform: scale(1);
  }
}
@media (prefers-reduced-motion: reduce) {
  .lesson-banner__word.is-pop {
    animation: none;
  }
}
</style>
