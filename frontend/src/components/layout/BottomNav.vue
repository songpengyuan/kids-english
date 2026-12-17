<script setup lang="ts">
/**
 * 底部导航 · 两把玩具钥匙（Kid-First UI · P1，2026-12-17）
 *
 * 设计依据：docs/UI-KID-FIRST-REDESIGN.md §4 / S1
 * - 只留两把玩具钥匙：「学习（/course）/ 听歌（/listen）」，每把 ≥ 88×72px 命中区；
 *   删掉第三个文字 tab「我的」—— 宝箱（贴纸册 / 星星罐）改为首页左上角的圆钮入口，
 *   家长内容收进首页右上角「家长」小门，一级导航不再依赖识字。
 * - 选中态 = 浅品牌面 + 顶部指示灯亮起（不只是文字变色）。
 * - 听歌键永远是入口，不做播放控制：正在播时图标右下角叠三颗跳动的声波徽章（状态显示，不是键）。
 *   暂停由音乐屋详情页大圆播放键 + 锁屏 MediaSession 承担（历史事故见 BottomNav.test.ts）。
 * - 显隐规则只认路径（nav-visibility.ts），不掺播放状态。
 */
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { speakZh } from "../../services/speech";
import { hapticTap } from "../../services/haptics";
import { usePlayerStore } from "../../stores/player";
import BaseButton from "../ui/BaseButton.vue";

const route = useRoute();
const router = useRouter();
const player = usePlayerStore();

const isLearn = computed(() => route.name === "learn");
const isListen = computed(() => route.name === "listen");

function goLearn() {
  hapticTap();
  speakZh("学习");
  if (isLearn.value) return;
  void router.push("/course").catch(() => {});
}

/** 听歌入口（整格都是导航，任何播放状态下都不做播放控制） */
function goListen() {
  hapticTap();
  speakZh("听歌");
  if (isListen.value) return;
  void router.push("/listen").catch(() => {});
}
</script>

<template>
  <nav class="bottom-nav" role="tablist" aria-label="主导航">
    <BaseButton variant="plain"
      role="tab"
      class="bn-tab"
      aria-label="学习"
      :aria-selected="isLearn"
      :class="{ on: isLearn }"
      @click="goLearn"
    >
      <span class="bn-lamp" aria-hidden="true"></span>
      <span class="bn-zone"><img class="bn-img" src="/nav/learn.webp" alt="" aria-hidden="true" /></span>
      <span class="bn-cap">学习</span>
    </BaseButton>

    <!-- 听歌键：入口形态恒定，只有右下角声波徽章在播/停之间切换。
         图标是状态显示，不是可点控件 —— 整格一个 handler，不存在内层拦截。 -->
    <BaseButton variant="plain"
      role="tab"
      class="bn-tab"
      :aria-label="player.playing ? '听歌（正在播放）' : '听歌'"
      :aria-selected="isListen"
      :class="{ on: isListen }"
      @click="goListen"
    >
      <span class="bn-lamp" aria-hidden="true"></span>
      <span class="bn-zone">
        <img class="bn-img" src="/nav/listen.webp" alt="" aria-hidden="true" />
        <span v-if="player.playing" class="bn-eq" aria-hidden="true"><i></i><i></i><i></i></span>
      </span>
      <span class="bn-cap">听歌</span>
    </BaseButton>
  </nav>
</template>

<style scoped>
/* 软胶托盘（Kid-First）：两把钥匙嵌在浅色托盘上，托盘顶角用 --radius-toy 的玩具圆角 */
.bottom-nav {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: var(--z-floating);
  margin-inline: auto;
  max-width: 1180px; /* 与 #app 同宽居中 */
  display: flex;
  gap: var(--tap-gap);
  padding:
    8px
    calc(var(--pad-x) + env(safe-area-inset-right))
    max(10px, env(safe-area-inset-bottom))
    calc(var(--pad-x) + env(safe-area-inset-left));
  background: var(--sk-gloss), var(--tray-face);
  border-top: 1px solid color-mix(in srgb, var(--nav-tray-edge) 55%, transparent);
  border-radius: var(--radius-toy) var(--radius-toy) 0 0;
  box-shadow:
    inset 0 2px 0 color-mix(in srgb, var(--white) 55%, transparent),
    inset 0 -3px 0 color-mix(in srgb, var(--black) 18%, transparent),
    0 -6px 16px color-mix(in srgb, var(--black) 16%, transparent);
}
:root[data-theme="dark"] .bottom-nav {
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--white) 10%, transparent),
    inset 0 -3px 0 var(--nav-tray-edge),
    0 -6px 18px color-mix(in srgb, var(--black) 45%, transparent);
}
/* 单把钥匙：未选中是托盘上的凹位（只有图标 + 文字），选中才"抬起来"成一颗键 */
.bn-tab {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-width: 0;
  min-height: clamp(72px, 9.5vh, 88px);
  padding: 12px 0 6px;
  border: none;
  border-radius: var(--radius-s);
  background: transparent;
  color: var(--ink-soft);
  font-weight: var(--fw-strong);
  font-size: var(--fs-kid);
  transition:
    background var(--dur-base),
    color var(--dur-base),
    transform var(--dur-fast) var(--ease-out),
    box-shadow var(--dur-fast) var(--ease-out);
  /* 移动端：消除轻滑误判成滚动/双击缩放导致的 click 丢失（"有时点不过去"） */
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  user-select: none;
  -webkit-user-select: none;
}
.bn-tab:active {
  transform: scale(var(--sk-press-scale));
}
/* 选中：浅品牌面 + 实心底座，像一颗被按亮的软胶键 */
.bn-tab.on {
  background: var(--sk-gloss), var(--brand-soft);
  color: var(--brand);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--brand-tint),
    var(--sk-shadow);
}
.bn-tab.on:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--brand-tint), var(--sk-shadow);
}
/* 指示灯：未选中隐藏，选中亮起品牌色 */
.bn-lamp {
  position: absolute;
  top: 6px;
  left: 50%;
  transform: translateX(-50%);
  width: clamp(16px, 4vw, 22px);
  height: 4px;
  border-radius: 999px;
  background: transparent;
  transition: background var(--dur-base), box-shadow var(--dur-base);
}
.bn-tab.on .bn-lamp {
  background: var(--brand);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand) 24%, transparent);
}
/* 命中动画：图标弹跳 + 淡入 */
.bn-tab.on .bn-img {
  animation: tab-pop var(--dur-base) var(--ease-pop);
}
.bn-tab.on .bn-cap {
  animation: tab-fade var(--dur-base) ease;
}
@keyframes tab-pop {
  0% { transform: scale(0.82); }
  55% { transform: scale(1.16); }
  100% { transform: scale(1); }
}
@keyframes tab-fade {
  from { opacity: 0.4; }
  to { opacity: 1; }
}
/* 图标位：两格统一高度，标签基线一致 */
.bn-zone {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: clamp(38px, 5vh, 46px);
  line-height: 1;
}
.bn-img {
  width: clamp(36px, 4.8vh, 44px);
  height: clamp(36px, 4.8vh, 44px);
  object-fit: contain;
  opacity: 0.72;
  transform: scale(0.94);
  filter: saturate(0.85) drop-shadow(0 2px 2px rgba(0, 0, 0, 0.16));
  transition: opacity var(--dur-base), transform var(--dur-base), filter var(--dur-base);
}
.bn-tab.on .bn-img {
  opacity: 1;
  transform: none;
  filter: saturate(1) drop-shadow(0 3px 4px rgba(0, 0, 0, 0.18));
  animation: tab-pop var(--dur-base) var(--ease-pop);
}
/* 正在播放：耳机图标右下角的三根声波徽章，不替换整个图标（整格都是导航，别给它加 click） */
.bn-eq {
  position: absolute;
  right: -4px;
  bottom: -2px;
  display: inline-flex;
  align-items: flex-end;
  gap: 0.12em;
  height: 0.72em;
  padding: 3px 5px;
  border-radius: 8px;
  background: var(--card-bg);
  box-shadow: 0 1px 3px color-mix(in srgb, var(--black) 16%, transparent), inset 0 1px 0 color-mix(in srgb, var(--white) 60%, transparent);
  color: var(--brand);
  font-size: 10px;
}
.bn-eq i {
  width: 0.2em;
  height: 0.3em;
  border-radius: 0.1em;
  background: currentColor;
  animation: bn-eq 0.9s ease-in-out infinite;
}
.bn-eq i:nth-child(2) {
  animation-delay: 0.16s;
}
.bn-eq i:nth-child(3) {
  animation-delay: 0.32s;
}
@keyframes bn-eq {
  0%,
  100% {
    height: 0.3em;
  }
  50% {
    height: 0.7em;
  }
}
/* 减少动态偏好：不跳，但保留"高矮不一"的静态波形，仍看得出在放歌 */
@media (prefers-reduced-motion: reduce) {
  .bn-eq i {
    animation: none;
  }
  .bn-eq i:nth-child(1) {
    height: 0.4em;
  }
  .bn-eq i:nth-child(2) {
    height: 0.7em;
  }
  .bn-eq i:nth-child(3) {
    height: 0.55em;
  }
}
.bn-cap {
  font-size: var(--fs-kid);
  font-weight: var(--fw-strong);
  line-height: 1.1;
  white-space: nowrap;
}
</style>
