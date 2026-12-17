<script setup lang="ts">
/**
 * GameHud —— 游戏关的「场景内 HUD」（沉浸式关卡专用）。
 *
 * 为什么不再用页面顶栏：关卡页原来是「奶油页面 + 一张游戏卡片」，
 * 顶栏进度点是网页语言（一排小圆点 + 1/12 数字）。孩子玩的是"在草地上拍地鼠"，
 * 眼睛期待的是整屏都是草地、按钮长在场景里。于是游戏关把全局 HeaderBar 让出来
 * （LessonView 的 immersive 分支），由本组件在场景上层画三个游戏化元件：
 *
 *   [回家圆键]   [指示灯进度]   [玩法名牌] —— 软胶玩具机
 *
 * 语义与旧顶栏一致：回家 = 退出（仍弹确认）；指示灯 = done/total。
 */
import { computed } from "vue";
import BasePathIcon from "../ui/BasePathIcon.vue";
import BaseButton from "../ui/BaseButton.vue";
import Progress from "../ui/shadcn/Progress.vue";

const props = defineProps<{
  /** 已完成步数 */
  done: number;
  /** 本局总步数（0 = 不计步的玩法，只显示玩法名） */
  total: number;
  /** 玩法名（名牌上的字） */
  label?: string;
}>();

const emit = defineEmits<{ home: [] }>();

/**
 * 进度点分浪（P1）：24 个点连成一串，5 岁数不清"还剩几个"，也看不出节奏。
 * 按每浪 ≤8 步切成几段（24 → 3×8，12 → 2×6），浪与浪之间留一道明显的缝：
 * 孩子看到的是"三小排"，一眼能说"我做到第二排了"，而不是"一串点还剩好多"。
 * 分组只影响视觉，aria 语义仍由 Progress 的 value/max 提供。
 */
const WAVE_MAX = 8;
const waves = computed<number[][]>(() => {
  const n = props.total;
  if (n <= 0) return [];
  const count = Math.max(1, Math.ceil(n / WAVE_MAX));
  const size = Math.ceil(n / count);
  const out: number[][] = [];
  for (let start = 1; start <= n; start += size) {
    const wave: number[] = [];
    for (let i = start; i < start + size && i <= n; i++) wave.push(i);
    out.push(wave);
  }
  return out;
});
</script>

<template>
  <div class="ghud">
    <BaseButton variant="plain" class="ghud-home" data-haptic aria-label="回家" title="回家" @click="emit('home')">
      <BasePathIcon name="home" />
    </BaseButton>

    <!-- 进度点的语义（role/aria）由 shadcn Progress 给，指示灯这身"机身凹槽"的样子留在本组件 -->
    <Progress
      v-if="total > 0"
      class="ghud-trail"
      :value="done"
      :max="total"
      label="本局进度"
    >
      <template #indicator>
        <span class="ghud-seeds">
          <span v-for="(wave, wi) in waves" :key="wi" class="ghud-wave">
            <i v-for="n in wave" :key="n" :class="{ on: n <= done }"></i>
          </span>
        </span>
      </template>
    </Progress>

    <span v-if="label" class="ghud-name">{{ label }}</span>
  </div>
</template>

<style scoped>
.ghud {
  position: relative;
  z-index: 5;
  display: flex;
  align-items: center;
  gap: clamp(8px, 1.6vw, 16px);
  flex: none;
  pointer-events: none;
}
.ghud > * {
  pointer-events: auto;
}
/* 回家：软胶圆键，顶缘高光 + 机壳厚度 */
.ghud-home {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: clamp(52px, 9vmin, 64px);
  height: clamp(52px, 9vmin, 64px);
  border: none;
  border-radius: 50%;
  background: var(--sk-gloss), var(--game-hud-face);
  color: var(--game-hud-ink);
  font-size: clamp(20px, 4.4vmin, 26px);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--game-hud-edge),
    var(--sk-shadow);
  cursor: pointer;
  transition: transform var(--dur-fast), box-shadow var(--dur-fast);
}
.ghud-home:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow:
    0 1px 0 var(--game-hud-edge),
    var(--sk-shadow);
}
/* 进度：一串种子，做到哪颗亮到哪颗（不写数字，孩子看颜色就懂） */
/* 中列只负责占位和居中；暗底只包住种子本身（横屏时否则会拉成一条灰长条） */
.ghud-trail {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  overflow: hidden;
}
/* 机身凹槽：托住指示灯，草地/天空底上都看得见 */
.ghud-seeds {
  display: flex;
  align-items: center;
  /* 浪间距 ≈ 浪内间距的 3 倍，缝才看得出来（390 宽实测 3px vs 11px） */
  gap: clamp(10px, 2.8vmin, 16px);
  padding: 4px clamp(8px, 1.4vw, 12px);
  border-radius: 999px;
  background: var(--adv-panel-edge);
  box-shadow: inset 0 2px 4px var(--sk-base);
}
.ghud-wave {
  display: flex;
  align-items: center;
  gap: clamp(3px, 0.7vmin, 6px);
}
.ghud-trail i {
  flex: none;
  width: clamp(8px, 1.8vmin, 12px);
  height: clamp(8px, 1.8vmin, 12px);
  border-radius: 50%;
  background: var(--game-dot);
  box-shadow: inset 0 -1px 2px var(--sk-base);
  transition: background 0.2s, transform 0.2s, box-shadow 0.2s;
}
.ghud-trail i.on {
  background: var(--game-dot-on);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--game-hud-face) 80%, transparent),
    inset 0 -1px 1px var(--sk-base);
  transform: scale(1.12);
  /* 亮起瞬间弹一下（与 LessonProgressHeader 圆点同一手感） */
  animation: seed-pop 0.34s cubic-bezier(0.34, 1.56, 0.64, 1);
}
@keyframes seed-pop {
  0% {
    transform: scale(0.45);
  }
  60% {
    transform: scale(1.55);
  }
  100% {
    transform: scale(1.12);
  }
}
/* 玩法名牌：小软胶条，不抢场景 */
.ghud-name {
  flex: none;
  padding: 4px clamp(10px, 1.6vw, 14px);
  border-radius: 999px;
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--game-hud-ink);
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--game-hud-edge),
    var(--sk-shadow);
  white-space: nowrap;
}
</style>