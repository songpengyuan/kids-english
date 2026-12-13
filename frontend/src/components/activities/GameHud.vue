<script setup lang="ts">
/**
 * GameHud —— 游戏关的「场景内 HUD」（沉浸式关卡专用）。
 *
 * 为什么不再用页面顶栏：关卡页原来是「奶油页面 + 一张游戏卡片」，
 * 顶栏进度点是网页语言（一排小圆点 + 1/12 数字）。孩子玩的是"在草地上拍地鼠"，
 * 眼睛期待的是整屏都是草地、按钮长在场景里。于是游戏关把全局 HeaderBar 让出来
 * （LessonView 的 immersive 分支），由本组件在场景上层画三个游戏化元件：
 *
 *   [回家圆钮]   [一串会点亮的种子]   [玩法木牌]
 *
 * 语义与旧顶栏完全一致：回家 = 退出（LessonView 仍会弹"还没玩完哦"确认），
 * 种子 = 本局进度（done/total，来自玩法 emit 的 progress/total）。
 */
import PathIcon from "../PathIcon.vue";

defineProps<{
  /** 已完成步数 */
  done: number;
  /** 本局总步数（0 = 不计步的玩法，只显示玩法名） */
  total: number;
  /** 玩法名（木牌上的字） */
  label?: string;
}>();

const emit = defineEmits<{ home: [] }>();
</script>

<template>
  <div class="ghud">
    <button class="ghud-home" data-haptic aria-label="回家" title="回家" @click="emit('home')">
      <PathIcon name="home" />
    </button>

    <div
      v-if="total > 0"
      class="ghud-trail"
      role="progressbar"
      aria-label="本局进度"
      :aria-valuenow="done"
      :aria-valuemin="0"
      :aria-valuemax="total"
    >
      <span class="ghud-seeds">
        <i v-for="n in total" :key="n" :class="{ on: n <= done }"></i>
      </span>
    </div>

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
/* 回家：奶油小圆钮，压在草地上像一颗扣子（和场景里的木牌/纸卡同一质感） */
.ghud-home {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  width: clamp(38px, 9vmin, 52px);
  height: clamp(38px, 9vmin, 52px);
  border: none;
  border-radius: 50%;
  background: var(--game-hud-face);
  color: var(--game-hud-ink);
  font-size: clamp(20px, 4.4vmin, 26px);
  box-shadow:
    0 3px 0 var(--game-hud-edge),
    0 6px 14px rgba(0, 0, 0, 0.22);
  cursor: pointer;
  transition: transform 0.12s;
}
.ghud-home:active {
  transform: translateY(2px);
  box-shadow:
    0 1px 0 var(--game-hud-edge),
    0 3px 8px rgba(0, 0, 0, 0.2);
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
/* 一层很淡的暗底：进度种子是奶油色，场景底色却可能是草地/纸图/天空，
   没有底衬时在白纸面上几乎看不见 */
.ghud-seeds {
  display: flex;
  align-items: center;
  gap: clamp(3px, 0.7vmin, 6px);
  padding: 3px clamp(6px, 1.2vw, 10px);
  border-radius: 999px;
  background: rgba(64, 46, 22, 0.16);
}
.ghud-trail i {
  flex: none;
  width: clamp(7px, 1.6vmin, 11px);
  height: clamp(7px, 1.6vmin, 11px);
  border-radius: 50%;
  background: var(--game-dot);
  box-shadow:
    0 0 0 1.5px rgba(92, 68, 34, 0.5),
    inset 0 -1px 2px rgba(120, 92, 50, 0.35),
    0 1px 2px rgba(0, 0, 0, 0.18);
  transition: background 0.2s, transform 0.2s;
}
.ghud-trail i.on {
  background: var(--game-dot-on);
  box-shadow:
    0 0 0 1.5px rgba(92, 68, 34, 0.55),
    0 0 0 3.5px rgba(255, 255, 255, 0.5),
    0 1px 3px rgba(0, 0, 0, 0.2);
  transform: scale(1.08);
}
/* 玩法木牌：小、淡，只做"我在玩什么"的提示，不抢场景 */
.ghud-name {
  flex: none;
  padding: 3px clamp(8px, 1.4vw, 12px);
  border-radius: 999px;
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--game-hud-ink);
  background: var(--game-hud-face);
  box-shadow:
    0 2px 0 var(--game-hud-edge),
    0 4px 10px rgba(0, 0, 0, 0.16);
  white-space: nowrap;
}
</style>