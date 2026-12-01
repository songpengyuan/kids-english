<script setup lang="ts">
/**
 * 每课主题条：进课时第一眼知道"这是哪个世界"。
 *
 * 为什么不做整页背景装饰：课时目录是一屏铺满的不透明卡片列表，四角的大号淡 emoji
 * 实测只剩一条边能透出来（走查截图确认），等于白做。改成顶栏下方一条 52px 的彩色条：
 * 颜色直接复用本课 tone（已有 6 色），右侧贴 3 个场景装饰并裁切在条内。
 */
import { computed } from "vue";
import { lessonThemeOf } from "../../data/lessonTheme";
import type { Lesson } from "../../data/lessons";

const props = defineProps<{ lesson: Lesson }>();
const theme = computed(() => lessonThemeOf(props.lesson));
</script>

<template>
  <div class="lesson-banner" :class="'tone-' + lesson.tone" aria-hidden="true">
    <span class="lesson-banner__emoji">{{ lesson.emoji }}</span>
    <span class="lesson-banner__name">{{ theme.name }}</span>
    <span class="lesson-banner__decor">
      <span v-for="(d, i) in theme.decor.slice(0, 3)" :key="i">{{ d.emoji }}</span>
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
  font-size: 36px;
  line-height: 1;
  opacity: 0.42;
  /* 右侧装饰当成条内的"远景"，轻微模糊压住存在感 */
  filter: blur(0.4px) saturate(0.95);
  user-select: none;
}
</style>
