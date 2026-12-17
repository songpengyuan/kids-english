<script setup lang="ts">
/**
 * 底部导航（三房间软胶底栏 · 2026-12-15 全站游戏化 · 波 B）
 *
 * 三颗自托管拟物图标按键：「乐园（/course）/ 音乐屋（/listen）/ 小家（/me）」。
 * - 软胶玩具机 L2：高光顶面 + 实心底座 + 落地投影；按下厚度塌陷。
 * - 选中态 = 饱和品牌面 + 顶部指示灯亮起（不只是文字变色）。
 * - 路由路径不变（/course /listen /me）；显隐规则只认路径（nav-visibility.ts），不掺播放状态。
 *
 * 中间位永远只做导航（2026-10-17 反馈：只换图标、不做播放键）：
 *   · 没在播 → 拟物耳机；
 *   · 正在播 → 图标右下角叠三根跳动的声波徽章（状态显示，不是键）。
 *   为什么不做播放/暂停键：tab 的第一职责是导航，键面必须等于行为；上一版做成暂停键后
 *   盖住整格唯一命中区，孩子点上去只暂停、不导航，开始播放后从别的 tab 回不去音乐屋。
 *   暂停由音乐屋详情页大圆播放键 + 锁屏 MediaSession 承担。
 * - 小家 tab 高亮覆盖其子页：/me、/treasure、/report、/review 等。
 * - 玩法页（/course/:id）等非三首页不渲染本组件（沉浸，见 App.vue / shouldShowNav）。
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

const isHome = computed(() => route.name === "learn");
const isListen = computed(() => route.name === "listen");
const isMe = computed(
  () =>
    route.name === "me" ||
    route.name === "streak" ||
    route.name === "treasure" ||
    route.name === "hero-detail" ||
    route.name === "report" ||
    route.name === "review"
);

function goPractice() {
  hapticTap();
  speakZh("乐园");
  if (isHome.value) return;
  void router.push("/course").catch(() => {});
}
function goMe() {
  hapticTap();
  speakZh("小家");
  if (route.name === "me") return;
  void router.push("/me").catch(() => {});
}
/** 音乐屋入口（中间整格，任何状态下都是导航，不做播放控制） */
function goListen() {
  hapticTap();
  speakZh("音乐屋");
  if (isListen.value) return;
  void router.push("/listen").catch(() => {});
}
</script>

<template>
  <nav class="bottom-nav" role="tablist" aria-label="主导航">
    <BaseButton variant="plain"
      role="tab"
      class="bn-tab"
      aria-label="乐园"
      :aria-selected="isHome"
      :class="{ on: isHome }"
      @click="goPractice"
    >
      <span class="bn-lamp" aria-hidden="true"></span>
      <span class="bn-zone"><img class="bn-img" src="/nav/learn.webp" alt="" aria-hidden="true" /></span>
      <span class="bn-cap">乐园</span>
    </BaseButton>

    <!-- 中间位：入口形态恒定，只有右下角声波徽章在播/停之间切换。
         图标是状态显示，不是可点控件 —— 整格一个 handler，不存在内层拦截。 -->
    <BaseButton variant="plain"
      role="tab"
      class="bn-tab"
      :aria-label="player.playing ? '音乐屋（正在播放）' : '音乐屋'"
      :aria-selected="isListen"
      :class="{ on: isListen }"
      @click="goListen"
    >
      <span class="bn-lamp" aria-hidden="true"></span>
      <span class="bn-zone">
        <img class="bn-img" src="/nav/listen.webp" alt="" aria-hidden="true" />
        <span v-if="player.playing" class="bn-eq" aria-hidden="true"><i></i><i></i><i></i></span>
      </span>
      <span class="bn-cap">音乐屋</span>
    </BaseButton>

    <BaseButton variant="plain" role="tab" class="bn-tab" aria-label="小家" :aria-selected="isMe" :class="{ on: isMe }" @click="goMe">
      <span class="bn-lamp" aria-hidden="true"></span>
      <span class="bn-zone"><img class="bn-img" src="/nav/me.webp" alt="" aria-hidden="true" /></span>
      <span class="bn-cap">小家</span>
    </BaseButton>
  </nav>
</template>

<style scoped>
/* 软胶托板（L3）：整条底栏是实体机壳，三颗按键嵌在上面 */
.bottom-nav {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: var(--z-floating);
  margin-inline: auto;
  max-width: 1180px; /* 与 #app 同宽居中 */
  display: flex;
  gap: 8px;
  padding:
    10px
    calc(var(--pad-x) + env(safe-area-inset-right))
    max(10px, env(safe-area-inset-bottom))
    calc(var(--pad-x) + env(safe-area-inset-left));
  background: var(--sk-gloss), var(--nav-tray-face);
  border-top: 1px solid color-mix(in srgb, var(--nav-tray-edge) 55%, transparent);
  border-radius: var(--radius) var(--radius) 0 0;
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
/* 单颗按键（L2）：高光顶面 + 实心侧壁 + 落地投影 */
.bn-tab {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  min-width: 0;
  padding: 12px 0 5px;
  border: none;
  border-radius: var(--radius-s);
  background: var(--sk-gloss), var(--nav-key-face);
  color: var(--nav-key-ink);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--nav-key-edge),
    var(--sk-shadow);
  font-weight: var(--fw-strong);
  font-size: var(--fs-small);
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
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--nav-key-edge), var(--sk-shadow);
}
/* 选中：整颗键面饱和品牌色 + 实心底座，顶上指示灯点亮 */
.bn-tab.on {
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--brand-dark),
    var(--sk-shadow);
}
.bn-tab.on:active {
  box-shadow: 0 1px 0 var(--brand-dark), var(--sk-shadow);
}
/* 指示灯：未选中暗灯（凹槽），选中亮饱和灯 + 浅 rim */
.bn-lamp {
  position: absolute;
  top: 5px;
  left: 50%;
  transform: translateX(-50%);
  width: clamp(14px, 3vw, 20px);
  height: clamp(4px, 0.8vh, 6px);
  border-radius: 999px;
  background: var(--nav-lamp-off);
  box-shadow: inset 0 1px 1px var(--sk-base);
  transition: background var(--dur-base), box-shadow var(--dur-base);
}
.bn-tab.on .bn-lamp {
  background: var(--home-lamp-on);
  box-shadow:
    0 0 0 2px color-mix(in srgb, var(--home-lamp-on) 30%, transparent),
    inset 0 1px 0 color-mix(in srgb, var(--white) 55%, transparent);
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
/* 图标位：三格统一高度，标签基线一致 */
.bn-zone {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  height: 40px;
  line-height: 1;
}
.bn-img {
  width: 38px;
  height: 38px;
  object-fit: contain;
  opacity: 0.7;
  transform: scale(0.92);
  filter: saturate(0.82) drop-shadow(0 2px 2px rgba(0, 0, 0, 0.16));
  transition: opacity var(--dur-base), transform var(--dur-base), filter var(--dur-base);
}
.bn-tab.on .bn-img {
  opacity: 1;
  transform: scale(1.06) translateY(-1px);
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
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  line-height: 1.1;
  white-space: nowrap;
}
</style>
