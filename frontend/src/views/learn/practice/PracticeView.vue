<script setup lang="ts">
/**
 * 乐园首页（#/course）—— Kid-First UI · S1「今日门」（2026-12-17，ADR-010）
 *
 * 设计依据：docs/UI-KID-FIRST-REDESIGN.md §6 S1
 * 从上到下只有一件事——一按进门：
 *  - 顶栏：左上宝箱（贴纸数徽章，→ /me/treasure）；右上「家长」小门（算术门 → /me/parent）；
 *  - 乐乐鸟导览条：头像 + 一句带字幕的导览（「今天去 XXX 家！」），喇叭可重听；
 *  - 今日冒险门（全页唯一主目标，占屏 ≥ 40%）：墨水由 buildHomeJourney 决定今天学哪一课；
 *  - 我的脚印：最多 4 个走过的课（无字：封面 + 勾章/蓝点）+ 一格虚线剪影「下一课」；
 *  - 两把玩具钥匙（学习 / 听歌）是全局底部托盘 BottomNav，不在本页内。
 *
 * 导航不再依赖识字：宝箱 = 口袋、大门 = 今天、脚印 = 走过的路、两把钥匙 = 去哪边。
 * 色彩全部走 tokens.css（--home-* / --adv-* / --brand-* / --tray-*），暗色随 data-theme 切换。
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { Shield, Volume2, VolumeX } from "@lucide/vue";
import type { Lesson } from "../../../data/lessons";
import { useContentStore } from "../../../stores/content";
import { useProgressStore } from "../../../stores/progress";
import { useAuthStore } from "../../../stores/auth";
import { speak, speakZh } from "../../../services/speech";
import { hapticTap } from "../../../services/haptics";
import { useCollection } from "../../../composables/useCollection";
import { useMascot } from "../../../composables/useMascot";
import { buildHomeJourney } from "../../../utils/journey";
import AdventureDoor from "../../../components/home/AdventureDoor.vue";
import LessonIsland from "../../../components/home/LessonIsland.vue";
import ParentGate from "../../../components/gate/ParentGate.vue";
import BaseButton from "../../../components/ui/BaseButton.vue";

const content = useContentStore();
const progress = useProgressStore();
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

const { stickersUnlocked } = useCollection();
const { guide, guideMuted, replayGuide } = useMascot();

/** 课程数据源：后端内容 API 优先（远端详情为准、本地补缺口），离线自动回退本地静态 */
const lessons = content.lessons;

/** 显示顺序：按 date 升序 = 培训班实际上课顺序（无日期的排最后）。 */
const orderedLessons = computed(() =>
  [...lessons].sort((a, b) => (a.date ?? "9999-12-31").localeCompare(b.date ?? "9999-12-31"))
);

/** 首页学习旅程：今日课 + 已走过 + 一格下一课剪影 + 藏在后面的课数 */
const journey = computed(() =>
  buildHomeJourney(orderedLessons.value, {
    record: (id) => progress.progress[id] as Record<string, unknown> | undefined,
    played: (id) => progress.isPlayed(id),
    lastLessonId: progress.lastLesson ?? null,
  })
);

/** 主门指向的课（今天学这一课） */
const mainLesson = computed<Lesson | null>(() => journey.value.current);

/** 主行动文案：有短冒险的课（games 含 cannon）叫「今日冒险」；玩过叫「继续玩」；全新叫「开始玩」 */
const mainLabel = computed(() => {
  const l = mainLesson.value;
  if (!l) return "";
  if (l.games?.includes("cannon")) return "今日冒险";
  return journey.value.currentPlayed ? "继续玩" : "开始玩";
});

/** 我的脚印：只列走过的课，最多 4 个（取最近走过的） */
const footsteps = computed(() => journey.value.walked.slice(-4));

const hasFootprints = computed(() => footsteps.value.length > 0 || !!journey.value.next);

/* ---------- 乐乐鸟导览（P0）：进入 1.2s 内说一句，字幕与语音同文案 ---------- */
const guideLine = computed(() => (mainLesson.value ? `今天去 ${mainLesson.value.title} 家！` : ""));
/** 已播报 / 已设置的导览句：避免同一句重复念 */
let lastAnnounced = "";
let guideTimer: number | null = null;

function announceGuide(line: string) {
  if (!line) return;
  lastAnnounced = line;
  guide(line);
}

onMounted(() => {
  // 600ms 后开口（设计：进入页面 1.2s 内说一句；错开首屏渲染与路由淡入）
  guideTimer = window.setTimeout(() => {
    guideTimer = null;
    announceGuide(guideLine.value);
  }, 600);

  // 守卫重定向回来（直接访问 /me/parent 等）：?parentGate=1 → 弹家长算术门，随后清 query
  if (route.query.parentGate === "1") {
    if (!auth.parentUnlocked) showGate.value = true;
    void router.replace({ query: {} });
  }
});

// 主课变化（例如学完一课回来）：同步更新导览条并重新播报；首句仍交给 600ms 定时器
watch(guideLine, (line) => {
  if (!line || line === lastAnnounced) return;
  if (guideTimer !== null) return;
  announceGuide(line);
});

onBeforeUnmount(() => {
  if (guideTimer !== null) {
    clearTimeout(guideTimer);
    guideTimer = null;
  }
});

/* ---------- 入口动作 ---------- */
/** 点主门 / 已走过的小岛：直接进本课关卡世界（#/course/:id），不经过介绍长文 */
function enter(l: Lesson | null) {
  if (!l) return;
  speak(l.title, { ttsOnly: true });
  void router.push(`/course/${l.id}`);
}

/** 左上宝箱：贴纸册 / 星星罐 / 英雄图鉴都在这一个口袋里 */
function openChest() {
  hapticTap();
  speakZh("宝箱");
  void router.push("/me/treasure");
}

/* ---------- 右上「家长」小门：算术门 → 家长小屋 ---------- */
const showGate = ref(false);

function openParent() {
  hapticTap();
  speakZh("家长");
  if (auth.parentUnlocked) {
    void router.push("/me/parent");
    return;
  }
  showGate.value = true;
}
function onGatePass() {
  auth.unlockParent();
  showGate.value = false;
  void router.push("/me/parent");
}
function onGateClose() {
  showGate.value = false;
}
</script>

<template>
  <div class="home">
    <div class="home-scroll">
      <!-- ① 顶栏：宝箱（替代「我的」一级 tab）+ 家长小门（低对比，不给 5 岁孩子当目标） -->
      <header class="home-top">
        <BaseButton variant="plain"
          type="button"
          class="home-chest"
          aria-label="宝箱"
          @click="openChest"
        >
          <img class="home-chest__img" src="/nav/jar.webp" alt="" aria-hidden="true" draggable="false" />
          <span v-if="stickersUnlocked > 0" class="home-chest__badge" aria-hidden="true">{{ stickersUnlocked }}</span>
        </BaseButton>

        <BaseButton variant="plain"
          type="button"
          class="home-parent"
          aria-label="家长入口"
          @click="openParent"
        >
          <Shield class="k-ico" aria-hidden="true" />
          <span>家长</span>
        </BaseButton>
      </header>

      <!-- ② 乐乐鸟导览条：进门第一句话，字幕与语音同文案，喇叭可重听 -->
      <section v-if="mainLesson" class="home-guide" aria-label="乐乐鸟带路">
        <img class="guide-mascot" src="/mascot/toucan.webp" alt="" aria-hidden="true" draggable="false" />
        <div class="guide-bubble">
          <p class="guide-text">今天去 <b>{{ mainLesson.title }}</b> 家！</p>
          <BaseButton variant="plain"
            type="button"
            class="guide-replay"
            :class="{ 'is-muted': guideMuted }"
            :aria-label="guideMuted ? '语音已静音' : '再听一次'"
            @click="replayGuide()"
          >
            <VolumeX v-if="guideMuted" class="k-ico" aria-hidden="true" />
            <Volume2 v-else class="k-ico" aria-hidden="true" />
          </BaseButton>
        </div>
      </section>

      <!-- ③ 今日冒险门：全页唯一主目标 -->
      <div v-if="mainLesson" class="home-hero">
        <AdventureDoor :lesson="mainLesson" :label="mainLabel" @open="enter(mainLesson)" />
      </div>

      <!-- ④ 我的脚印：走过的课（≤4）+ 下一课虚线剪影（不可点、不露封面/标题） -->
      <section v-if="hasFootprints" class="islands" aria-label="我的脚印">
        <header class="islands-head">
          <h2 class="islands-title">我的脚印</h2>
          <p v-if="journey.allDone" class="islands-note islands-note--done">全部学完啦，真棒！</p>
          <p v-else-if="footsteps.length" class="islands-note">点回去再玩</p>
        </header>
        <div class="island-rail">
          <LessonIsland
            v-for="step in footsteps"
            :key="step.lesson.id"
            :lesson="step.lesson"
            :played="true"
            :done="step.status === 'done'"
            :current="false"
            @open="enter(step.lesson)"
          />
          <div v-if="journey.next" class="island-ghost" role="img" aria-label="下一课，还没解锁">
            <span aria-hidden="true">?</span>
          </div>
        </div>
      </section>
    </div>

    <!-- 家长门禁（算术题）：解锁后才可进家长小屋 -->
    <ParentGate v-if="showGate" @pass="onGatePass" @close="onGateClose" />
  </div>
</template>

<style scoped>
.home {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  margin-inline: calc(var(--pad-x) * -1);
  /* 氛围优先 CSS：清晨的岛（柔光 + 天空 + 远山），不铺整屏大图；暖光只做淡淡一抹 */
  background:
    radial-gradient(90% 52% at 50% 0%, color-mix(in srgb, var(--home-lamp-on) 30%, transparent) 0%, transparent 62%),
    linear-gradient(180deg, var(--home-sky-top) 0%, var(--home-sky-bottom) 58%, var(--home-hill) 100%);
  border-radius: var(--radius) var(--radius) 0 0;
  overflow: hidden;
}
.home-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  display: flex;
  flex-direction: column;
  gap: clamp(8px, 1.6vh, 16px);
  padding:
    max(var(--gap-m), env(safe-area-inset-top))
    var(--pad-x)
    var(--gap-m);
}
.home-scroll::-webkit-scrollbar {
  display: none;
}

/* ---------- 顶栏 ---------- */
.home-top {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.home-chest {
  position: relative;
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 50%;
  background: var(--sk-gloss), var(--home-island-face);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--home-island-edge),
    var(--sk-shadow);
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.home-chest:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--home-island-edge), var(--sk-shadow);
}
.home-chest__img {
  width: 32px;
  height: 32px;
  object-fit: contain;
  filter: drop-shadow(0 2px 2px color-mix(in srgb, var(--black) 18%, transparent));
}
.home-chest__badge {
  position: absolute;
  top: -4px;
  right: -5px;
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  display: grid;
  place-items: center;
  border-radius: var(--radius-pill);
  background: var(--brand);
  color: var(--on-tone);
  border: 2px solid var(--sticker-border);
  font-size: clamp(10px, 1.4vh, 12px);
  font-weight: var(--fw-strong);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
/* 家长小门：低对比胶囊（给大人看的入口，不抢孩子的目光） */
.home-parent {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid color-mix(in srgb, var(--ink) 8%, transparent);
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--card-bg) 62%, transparent);
  color: var(--ink-soft);
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  touch-action: manipulation;
}
.home-parent .k-ico {
  font-size: 1.1em;
}
.home-parent:active {
  transform: scale(0.96);
}

/* ---------- 乐乐鸟导览条 ---------- */
.home-guide {
  flex: none;
  display: flex;
  align-items: flex-end;
  gap: 6px;
  padding-top: 2px;
}
.guide-mascot {
  flex: none;
  width: clamp(52px, 9vh, 68px);
  height: clamp(52px, 9vh, 68px);
  object-fit: contain;
  filter: drop-shadow(0 5px 7px color-mix(in srgb, var(--black) 22%, transparent));
}
.guide-bubble {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  min-height: 52px;
  margin-bottom: 6px;
  padding: 8px 54px 8px 14px;
  background: var(--card-bg);
  border-radius: var(--radius-s);
  border-bottom-left-radius: 5px;
  box-shadow: var(--shadow-chip);
}
.guide-bubble::before {
  content: "";
  position: absolute;
  left: -5px;
  bottom: 12px;
  width: 12px;
  height: 12px;
  background: var(--card-bg);
  transform: rotate(45deg);
  border-radius: 2px;
}
.guide-text {
  margin: 0;
  font-size: var(--fs-kid);
  font-weight: var(--fw-mid);
  line-height: 1.35;
  color: var(--ink);
}
.guide-text b {
  font-weight: var(--fw-strong);
}
.guide-replay {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  width: 40px;
  height: 40px;
  display: grid;
  place-items: center;
  border: none;
  border-radius: 50%;
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 20px;
  touch-action: manipulation;
}
.guide-replay.is-muted {
  background: var(--btn-plain-bg);
  color: var(--ink-faint);
}
.guide-replay:active {
  transform: translateY(-50%) scale(0.92);
}

/* ---------- 今日门（flex 撑满剩余高度，≥ 36vh） ---------- */
.home-hero {
  flex: 1 1 auto;
  display: flex;
  min-height: clamp(190px, 36vh, 330px);
}

/* ---------- 我的脚印 ---------- */
.islands {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
  min-height: 0;
}
.islands-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 2px var(--gap-s);
  padding-inline: 2px;
}
.islands-title {
  margin: 0;
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  color: var(--home-island-ink);
  /* 天空是浅蓝/深蓝渐变，标题叠在场景上：用场景底色的柔和对比 */
  text-shadow: 0 1px 0 color-mix(in srgb, var(--home-sky-top) 60%, transparent);
}
.islands-note {
  margin: 0;
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  color: var(--home-island-ink);
  opacity: 0.78;
}
.islands-note--done {
  color: var(--gold);
  font-weight: var(--fw-strong);
  opacity: 1;
}
.island-rail {
  display: flex;
  gap: var(--gap-s);
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x proximity;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  /* 左右出血到页面边：横滑时小岛能从屏幕边滑出去 */
  margin-inline: calc(var(--pad-x) * -1);
  padding: var(--gap-xs) var(--pad-x) calc(var(--gap-s) + var(--sk-depth-sm));
}
.island-rail::-webkit-scrollbar {
  display: none;
}
.island-rail > * {
  scroll-snap-align: start;
}

/* 下一课剪影：虚线壳，不可点、不露封面/标题（只有一个「?」） */
.island-ghost {
  flex: none;
  width: clamp(76px, 19vw, 104px);
  aspect-ratio: 70 / 82;
  display: grid;
  place-items: center;
  border-radius: clamp(16px, 2.4vh, 22px);
  border: 2px dashed color-mix(in srgb, var(--home-island-edge) 85%, transparent);
  background: color-mix(in srgb, var(--home-island-face) 38%, transparent);
  color: var(--home-island-soft);
  font-size: var(--fs-title);
  font-weight: var(--fw-strong);
  line-height: 1;
  user-select: none;
  -webkit-user-select: none;
}

/* 平板/桌面：脚印流式排开，不再横向滚动；主门保持 40% 视觉重量 */
@media (min-width: 600px) {
  .home-scroll {
    padding-inline: calc(var(--pad-x) + var(--gap-m));
    padding-bottom: var(--gap-m);
  }
  .home-guide {
    gap: var(--gap-s);
  }
  .guide-text {
    font-size: var(--fs-kid);
  }
  .guide-replay {
    width: 46px;
    height: 46px;
    font-size: 22px;
  }
  .island-rail {
    flex-wrap: wrap;
    overflow: visible;
    gap: var(--gap-m);
    margin-inline: 0;
    padding: 0;
  }
  .island-rail > * {
    scroll-snap-align: none;
  }
}
</style>
