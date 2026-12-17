<script setup lang="ts">
import { computed, onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { MotionConfig } from "motion-v";
import CuteBackdrop from "./components/layout/CuteBackdrop.vue";
import BottomNav from "./components/layout/BottomNav.vue";
import MascotToucan from "./components/mascot/MascotToucan.vue";
import { shouldShowNav } from "./components/layout/nav-visibility";
import { useStreakStore } from "./stores/streak";
import { useAuthStore } from "./stores/auth";
import { useContentStore } from "./stores/content";
import { useProgressStore } from "./stores/progress";
import { usePlayerStore } from "./stores/player";
import { initPWA, applyUpdateIfIdle } from "./services/pwa";
import { flush as flushTelemetry, setSessionContext, track } from "./services/telemetry";
import { unlockAudio } from "./services/effects";

const router = useRouter();
const route = useRoute();
const streak = useStreakStore();
const auth = useAuthStore();
const content = useContentStore();
const progress = useProgressStore();
const player = usePlayerStore();

/** 底部导航只在主页面显示：乐园/学习（/course）与磨耳朵（/listen）；
 *  Kid-First P1 起底栏是「两把玩具钥匙」，旧「我的」tab 取消（宝箱入口在首页左上角，
 *  家长入口在首页右上角小门）；闯关入口在课时菜单的「闯关挑战」（本课地图
 *  #/course/:id/game；无底部导航、沉浸闯关，顶栏返回可回课程）；
 *  宝藏罐/报告/复习/课程详情等子页面都隐藏，沉浸进入。
 *  磨耳朵播放页**也显示底栏**（2026-10-17 改）：播放浮层不再盖满全屏，
 *  下边界抬到底栏之上（见 ListenView.vue 的 .player），于是两个底部不再打架，
 *  不必靠"藏掉底栏"来解。播着歌也能直接切 tab，播放由全局 store 续着不中断。
 *
 *  ⚠️ 隐藏条件只认路径，绝不再掺任何全局状态（规则与历史事故见 nav-visibility.ts）。
 *  曾经的写法是 `三个首页 && !player.nowPlaying`——nowPlaying 是脱离路由的状态，
 *  从歌词页用系统返回手势离开 /listen 时它不会复位，于是 /course 上整条底栏
 *  也一起消失，孩子再也点不进磨耳朵、也去不了任何 tab（无路可退）。 */
const showNav = computed(() => shouldShowNav(route.path));

/** 离开磨耳朵 = 收起播放页（返回手势 / 浏览器后退 / 任何跳转都算）。
 *  回到磨耳朵时落在列表页：想继续看歌词，点当前那一行即可。 */
watch(
  () => route.path,
  (to, from) => {
    if (from === "/listen" && to !== "/listen" && player.nowPlaying) player.closeLyrics();
  },
);

/** 答题页无底部导航：去掉 #app 预留的 nav-h 底部 padding，让 footer 真正贴底 */
watch(showNav, (v) => {
  document.documentElement.classList.toggle("no-bottom-nav", !v);
}, { immediate: true });

onMounted(() => {
  // 音频解锁（P0）：iOS/Safari 只在"用户手势"里允许 AudioContext 启动。
  // 之前第一次点"开始"时画面走了、第一声却没响，要等下一题才有声音。
  // 挂载后等第一次 pointerdown，在手势里把 ctx 建好并唤醒（细节见 services/effects.ts）。
  window.addEventListener("pointerdown", unlockAudio, { once: true, capture: true });
  // 「在首页 = 可安全刷新」：有新版本时首页静默刷新，玩法中不打断
  initPWA(() => ["", "#/", "#/course"].includes(location.hash));
  // 云模式初始化：恢复登录 → 拉取课程内容 + 同步学习进度（失败静默，保持本地模式）
  // 同步机制：先 flushReport 把本地未上报数据推上云（上次会话异常退出/关页未及时上报的时长），
  // 再 syncFromServer 拉云端合并（时长取 max，只增不减）
  // 埋点（ADR-004）：会话开始。active =「本会话由孩子自己发起」——
  // 冷启动落在门禁页，说明这次是家长在操作（进门/家长中心），据此区分主动与被动学习。
  const entryHash = location.hash || "#/";
  const sessionActive = !entryHash.startsWith("#/gate");
  auth.restore().then((ok) => {
    setSessionContext({ active: sessionActive, childId: auth.currentChildId ?? null });
    track("session_start", { entry: entryHash, active: sessionActive });
    if (ok) {
      content.loadFromServer();
      progress.flushReport();
      progress.syncFromServer();
    }
    void flushTelemetry();
  });
  // 会话中切换孩子 → 同步埋点上下文（之后的事件带上正确的 child_id）
  watch(() => auth.currentChildId, (id) => setSessionContext({ childId: id ?? null }));
  // 回首页时若有挂起的版本更新，正好是安全刷新时机
  //（路由名是 "learn" —— 路由 /learn → /course 重构后 path 改了、name 没改，
  //  这里若还写 "home" 会永远不命中，PWA 新版本就一直不生效）
  router.afterEach((to) => {
    if (to.name === "learn") applyUpdateIfIdle();
  });
  // 跨天检查：应用放了一夜再打开（或切回前台）时，把"今日目标/连击"翻到新的一天。
  // computed 不会因为日期变化自动失效，必须有这个显式触发点。
  const onVisible = () => {
    // 切到后台就暂停所有 CSS 循环动画（星空/波浪/飘浮这些"永远在跑"的装饰），
    // 回来再续上：省电、也避免 iOS 后台挂起后回来时动画相位错乱。
    if (document.hidden) document.documentElement.dataset.paused = "1";
    else delete document.documentElement.dataset.paused;
    if (!document.hidden) streak.refreshDay();
  };
  document.addEventListener("visibilitychange", onVisible);
  onVisible();
  // 离开兜底上报：切后台 / 关标签页时立即把本地未上报数据推上云
  // （3s 防抖的 setTimeout 在关页时会被浏览器终止，最后一次时长必须在这里补上；未登录自动跳过）
  // ⚠️ 先 player.settle() 再 flushReport：播放中的最后一段还没落盘（5s 一结算），
  //    顺序反了就会把"刚听的那几分钟"漏在本地，跨设备自然也看不到。
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      player.settle();
      progress.flushReport();
      void flushTelemetry(); // 切后台时把埋点队列一并推走
    }
  });
  window.addEventListener("pagehide", () => {
    player.settle();
    progress.flushReport();
    void flushTelemetry();
  });
  // 定期心跳同步：每 60s 如有未上报变更即推上云（无变更零请求）。
  // 多设备切换时云端始终接近最新，孩子/家长在不同设备看到的数据更准确。
  window.setInterval(() => {
    void progress.flushIfDirty();
    void flushTelemetry();
  }, 60_000);
});
</script>

<template>
  <!-- 全局动效策略：声明式 motion 组件统一跟随系统「减弱动态效果」
       （命令式 useMotion 另在 composable 内用 useReducedMotion 兜底） -->
  <MotionConfig reduced-motion="user">
    <CuteBackdrop />
    <!-- 缓存三个页面壳（学习主页 #/course、多课总地图 #/game、课程详情 #/course/:id）：
         回地图时 GamePath 的 onActivated 对比关卡状态触发解锁动效、恢复滚动位置 -->
    <!-- 路由转场（P0）：之前 <router-view> 直挂，页面是硬切（点击 → 白闪一帧 → 新页）。
         现在包一层 220ms 淡入上浮，返回反向 180ms。三处刻意的选择：
         1. 不用 mode="out-in"：那会先等旧页走完（220ms）再让新页入场，
            整体要 440ms，点一下"卡半秒"比硬切更难受；
         2. 旧页 absolute 叠在新页上（见 .route-leave-active）：
            #app 是定高 flex 容器，两个 flex:1 子元素同时在场会各占一半高度、整页被压扁；
         3. KeepAlive 保留在 Transition 内层，缓存/activating 行为不变。 -->
    <div class="route-host">
      <router-view v-slot="{ Component }">
        <Transition name="route">
          <KeepAlive include="LearnView,GameView,CourseDetailView">
            <component :is="Component" />
          </KeepAlive>
        </Transition>
      </router-view>
    </div>
    <BottomNav v-if="showNav" />
    <!-- 吉祥物「乐乐鸟」：dock 常驻（主 tab/课程详情）+ 玩法页事件出场，全 App 单实例 -->
    <MascotToucan />
  </MotionConfig>
</template>

<style>
/* ===== 全局无障碍兜底（2026-11-05 a11y 走查） =====
 * 1. 键盘焦点环：鼠标点击不出现、Tab 导航才出现的 :focus-visible 轮廓。
 *    之前只有 GamePath / BaseSpeakText 各自实现，其余可聚焦元素键盘不可辨；
 *    这里对所有元素兜底（组件自己的 :focus-visible 规则更具体时优先）。
 * 2. 减弱动态效果：系统开启 prefers-reduced-motion 时，把 CSS 动画/过渡
 *    压到近零——星空、波浪、摇摆等装饰性循环动效全部停摆。
 *    布局与逻辑不受影响：JS 序列走 setTimeout/rAF，不依赖 CSS 动画事件；
 *    WordCard 的 animationend 在 0.01ms 后照常触发。
 */
:focus-visible {
  outline: 3px solid var(--brand);
  outline-offset: 2px;
  border-radius: 6px;
}
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}

/* ===== 路由转场 =====
 * .route-host 是给 Transition 用的定位上下文：旧页离场时 absolute 叠在
 * 新页上面（否则两个 flex:1 子元素同时在场，整页高度被劈成两半闪一下）。
 * 只动 opacity / transform，合成层内完成，不触发重排。 */
.route-host {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 0;
}
.route-enter-active {
  transition:
    opacity var(--dur-base) var(--ease-out),
    transform var(--dur-base) var(--ease-out);
}
.route-leave-active {
  transition:
    opacity var(--dur-fast) var(--ease-out),
    transform var(--dur-fast) var(--ease-out);
  position: absolute;
  inset: 0;
  pointer-events: none; /* 离场页不再吃点击，避免"点到了已经不存在的页面" */
}
.route-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
.route-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}
@media (prefers-reduced-motion: reduce) {
  .route-enter-active,
  .route-leave-active {
    transition: none;
  }
  .route-leave-active {
    display: none;
  }
}

/* ===== 安静模式（家长在"我的 → 设置"打开）=====
 * 只停"装饰性循环"（ambient），保留 .anim-pop / .anim-bounce / .anim-shake /
 * .anim-sink / .anim-fade-up 这些一次性反馈——结果必须看得见。
 * 做法：除反馈类以外，把循环动画收敛成播放一次（终态基本都是静止姿势）。 */
html[data-calm="1"] *:not(.anim-pop):not(.anim-bounce):not(.anim-shake):not(.anim-sink):not(.anim-fade-up) {
  animation-iteration-count: 1 !important;
}
html[data-calm="1"] .anim-float,
html[data-calm="1"] .anim-wiggle {
  animation: none !important;
}

/* 切到后台时全局暂停动画（App.vue 的 visibilitychange 维护 data-paused）。
 * 装饰性循环动效在看不见的标签页里继续跑只是白烧电。 */
html[data-paused="1"] *,
html[data-paused="1"] *::before,
html[data-paused="1"] *::after {
  animation-play-state: paused !important;
}

/* 细滚动条：桌面端默认滚动条又粗又黑（关卡列表/磨耳朵实测），压成细条；
 * 触屏设备本来就不显示滚动条，无影响 */
::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
::-webkit-scrollbar-thumb {
  background: var(--line, rgba(255, 255, 255, 0.15));
  border-radius: 999px;
}
::-webkit-scrollbar-track {
  background: transparent;
}
</style>
