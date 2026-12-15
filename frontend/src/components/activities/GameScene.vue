<script setup lang="ts">
/**
 * GameScene —— 沉浸式关卡的「世界外壳」（2026-12-13，第二批游戏化的地基）。
 *
 * 前五关（打地鼠/找一找/接果子/拼一拼/戳泡泡）各自重复写了同一套东西：
 * 铺满屏幕的场景底、safe-area 内边距、顶部 HUD 让位、舞台区 flex:1。
 * 本组件把这几件事收成一处，新关只要提供「场景图 + 玩法区」：
 *
 *   ┌──────────────────────────────┐
 *   │ [回家] [进度种子] [玩法木牌]  │ ← GameHud
 *   │        [喇叭 / 角色]         │ ← #bar 插槽（可选）
 *   │        [提示小木牌]          │ ← hint（可选）
 *   ├──────────────────────────────┤
 *   │           玩法舞台            │ ← 默认插槽
 *   └──────────────────────────────┘
 *
 * 为什么 HUD 独占顶部一条、而不是绝对定位叠在场景上：接果子那关叠上去后，
 * 果子会从木牌后面穿过去。顶部占住流式空间，舞台的百分比坐标永远不会落进 HUD。
 */
import GameHud from "./GameHud.vue";

withDefaults(
  defineProps<{
    /** 玩法名（HUD 木牌上的字） */
    label: string;
    /** 已完成步数 */
    done: number;
    /** 本局总步数（0 = 只显示玩法名） */
    total: number;
    /** 场景底图（/games/<玩法>/<名字>.webp）。与 tone 二选一；
     *  插画细节多、会和卡片抢视线的关，用 tone 画一块安静的场景更快。 */
    scene?: string;
    /** 纯 CSS 场景色（2026-12-14）：不加载插画，只给一层安静的底色 + 两团柔光。
     *  孩子看的是卡片，场景只负责"我在另一个地方"，不该抢戏。 */
    tone?: "meadow" | "paper" | "sky" | "stage" | "";
    /** 场景内提示语（可选，自动做成奶油小木牌） */
    hint?: string;
    /** 底图对齐方式（默认 center，需要保天空/地面时改） */
    scenePos?: string;
    /** 舞台区去掉内边距（玩法自己要铺到屏幕边时用） */
    flush?: boolean;
  }>(),
  { hint: "", scenePos: "center", scene: "", tone: "" }
);

const emit = defineEmits<{ home: [] }>();
</script>

<template>
  <div
    class="gscene view view--game"
    :class="tone ? `gscene--${tone}` : ''"
    :style="scene ? { backgroundImage: `url('${scene}')`, backgroundPosition: scenePos } : undefined"
  >
    <div class="gscene-top">
      <GameHud :done="done" :total="total" :label="label" @home="emit('home')" />
      <div v-if="$slots.bar" class="gscene-bar">
        <slot name="bar" />
      </div>
      <p v-if="hint" class="gscene-hint">{{ hint }}</p>
    </div>

    <div class="gscene-stage" :class="{ 'gscene-stage--flush': flush }">
      <slot />
    </div>
  </div>
</template>

<style scoped>
/* 整屏场景：底图铺满，纸艺世界一直延到屏幕四边（父级 .lesson--game 已是 fixed） */
.gscene {
  position: relative;
  align-items: stretch;
  gap: 0;
  padding: 0;
  overflow: hidden;
  background-color: var(--tint-cream);
  background-repeat: no-repeat;
  background-size: cover;
}
.gscene-top {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: clamp(4px, 1vh, 10px);
  padding:
    max(10px, env(safe-area-inset-top))
    max(12px, env(safe-area-inset-right))
    0
    max(12px, env(safe-area-inset-left));
}
.gscene-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--gap-m);
  flex: none;
}
/* ===== 纯 CSS 场景（tone，2026-12-14）=====
 * 插画底图（webp）细节一多，卡片和场景就挤在同一层抢注意力。
 * tone 只画「一块安静的底色 + 顶部一团柔光」，地平线用一条很淡的渐变收边：
 * 孩子一眼知道"这是草地 / 纸面 / 天空 / 舞台"，但视线始终落在玩法卡片上。
 * 全部走 token，暗色主题下也不变色（沉浸关是固定的"世界"，不跟主题走）。 */
.gscene--meadow {
  background:
    radial-gradient(120% 62% at 50% 0%, var(--scene-glow) 0%, transparent 62%),
    linear-gradient(180deg, var(--scene-meadow-top) 0%, var(--scene-meadow-bottom) 100%);
}
.gscene--paper {
  background:
    radial-gradient(120% 62% at 50% 0%, var(--scene-glow) 0%, transparent 62%),
    linear-gradient(180deg, var(--scene-paper-top) 0%, var(--scene-paper-bottom) 100%);
}
.gscene--sky {
  background:
    radial-gradient(120% 62% at 50% 0%, var(--scene-glow) 0%, transparent 62%),
    linear-gradient(180deg, var(--scene-sky-top) 0%, var(--scene-sky-bottom) 100%);
}
.gscene--stage {
  background:
    radial-gradient(90% 56% at 50% 4%, var(--scene-stage-glow) 0%, transparent 62%),
    linear-gradient(180deg, var(--scene-stage-top) 0%, var(--scene-stage-bottom) 100%);
}
/* 提示木牌：场景底色五花八门（草地/纸图/天空/水面），直接排深色字常常看不清。
   奶油底 + 木边投影与 HUD 同一质感，本身就是场景里的一块小牌子。 */
.gscene-hint {
  margin: 0 auto;
  padding: clamp(4px, 0.8vh, 8px) clamp(10px, 2.4vw, 16px);
  border-radius: 999px;
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow: 0 3px 0 var(--game-hud-edge);
  color: var(--game-hud-ink);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  line-height: 1.25;
  text-align: center;
}
.gscene-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding:
    clamp(6px, 1.4vh, 14px)
    max(12px, env(safe-area-inset-right))
    max(10px, env(safe-area-inset-bottom))
    max(12px, env(safe-area-inset-left));
}
.gscene-stage--flush {
  padding: 0;
}
</style>