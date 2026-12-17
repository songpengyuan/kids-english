<script setup lang="ts">
/**
 * 小家（/me）—— 孩子层 + 家长门（2026-12-15 全站游戏化 · 波 C）
 *
 * 孩子第一眼先看到自己的宝贝：荣誉三数字 → 收藏册 / 英雄图鉴入口 → 继续玩。
 * 家长速览条（学习报告）、家长中心、夜间模式、添加到桌面收进「家长入口」：
 * 默认只露一枚低调的入口键，答对算术门（ParentGate / auth.parentUnlocked）后才展开。
 * 这样首屏不再被设置堆叠占掉一半，同时保留奖励 store 原数据结构不变。
 *
 * 历史：2026-11-07 孩子/家长双受众重设计（荣誉头图 + 速览条 + 主行动 + 收藏磁贴）；
 * 2026-10-17 下线「我的卡片」收集册，奖励统一到宝藏罐。
 */
import { computed, onMounted, ref, watch } from "vue";
import { useProgressStore } from "../../stores/progress";
import { useRewardsStore } from "../../stores/rewards";
import { useStreakStore } from "../../stores/streak";
import { useAuthStore } from "../../stores/auth";
import { useRoute, useRouter } from "vue-router";
import { lessons } from "../../data/lessons";
import { dueWords } from "../../utils/reviewQueue";
import BasePageShell from "../../components/ui/BasePageShell.vue";
import { FORM_TOTAL } from "../../data/heroes";
import BaseEntryRow from "../../components/ui/BaseEntryRow.vue";
import BaseIconTile from "../../components/ui/BaseIconTile.vue";
import BaseSkeuoIcon from "../../components/ui/BaseSkeuoIcon.vue";
import ShellIcon from "../../components/rewards/ShellIcon.vue";
import ParentGate from "../../components/gate/ParentGate.vue";
import ThemeToggle from "../../components/layout/ThemeToggle.vue";
import AddToHomeDialog from "../../components/pwa/AddToHomeDialog.vue";
import { useAddToHome } from "../../composables/useAddToHome";
import {
  ChevronRight,
  Download,
  Eye,
  Flame,
  Moon,
  Play,
  Shield,
  Sticker,
  Star,
} from "@lucide/vue";
import { speakZh } from "../../services/speech";
import { useCollection } from "../../composables/useCollection";
import BaseButton from "../../components/ui/BaseButton.vue";

const progress = useProgressStore();
const rewards = useRewardsStore();
const streak = useStreakStore();
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

/** 家长门禁弹层：家长角 / 家长中心需答对算术题才放行 */
const showGate = ref(false);
/** 进入门禁前想做什么：'corner' = 就地展开家长角；'parent' = 深链去家长中心 */
const gateIntent = ref<"corner" | "parent">("corner");
/** 家长角是否展开（孩子层默认收起，不占首屏） */
const showParentCorner = ref(auth.parentUnlocked);

/**
 * 添加到桌面：家长从微信链接进来后最缺的一步。
 * Android Chrome 有系统安装框，先调一次（成功就不弹说明）；
 * iOS / 微信 / 桌面浏览器没有可用 API，直接落到分平台指引。
 * 已作为独立应用运行时 installVisible=false，入口自然消失。
 */
const {
  visible: installVisible,
  platform: installPlatform,
  promptInstall,
} = useAddToHome();
const showAddToHome = ref(false);

async function onAddToHome() {
  speakZh("添加到桌面");
  if (await promptInstall()) return;
  showAddToHome.value = true;
}

/** 家长入口：已解锁就展开家长角；未解锁先过算术门 */
function openParent() {
  speakZh("家长入口");
  if (auth.parentUnlocked) {
    showParentCorner.value = !showParentCorner.value;
    return;
  }
  gateIntent.value = "corner";
  showGate.value = true;
}
function onGatePass() {
  auth.unlockParent();
  showGate.value = false;
  if (gateIntent.value === "parent") {
    router.push("/me/parent");
    return;
  }
  showParentCorner.value = true;
}
function onGateClose() {
  showGate.value = false;
}

onMounted(() => {
  // 深链/守卫重定向回来：?parentGate=1 → 弹门禁去家长中心，并清掉 query（避免刷新重复弹）
  if (route.query.parentGate === "1") {
    gateIntent.value = "parent";
    showGate.value = true;
    router.replace({ query: {} });
  }
  // 进入"我的"页拉一次云端最新进度（速览条/荣誉跨设备可见；失败静默，保留本地）
  progress.syncFromServer();
  rewards.syncFromServer();
});

// 每次切到"我的"tab 都重新拉一次云端（跨设备/刚学完课回来要看到最新数）
watch(
  () => route.path,
  (p) => {
    if (p === "/me") {
      progress.syncFromServer();
      rewards.syncFromServer();
    }
  }
);

/** 身份：云模式登录后显示当前孩子（未登录保持"丞丞"） */
const kidName = computed(() => auth.currentChild?.name ?? "丞丞");
const kidAvatar = computed(() => auth.currentChild?.avatar ?? "🦊");

const allWords = lessons.flatMap((l) => l.words);
const weakCount = computed(() => dueWords(progress.getReviewQueue(), allWords).length);

/**
 * 今日总时长（分钟）：durationSec 本身**已包含磨耳朵**（见 addListenActivity：
 * 同一段秒数同时计入 durationSec 与 listenSec），不能再加一次 listenSec。
 */
const todayMin = computed(() => Math.round((progress.todayStats.durationSec || 0) / 60));
/** 本周学习分钟（家长速览条）：最近 7 个每日快照的时长求和（含今天） */
const weekMin = computed(() =>
  Math.round(progress.recentDays(7).reduce((s, d) => s + (d.durationSec || 0), 0) / 60)
);

/** 收藏磁贴：图鉴进度（rewards.ownedCount 已按星级>0 计数） */
const ownedForms = computed(() => rewards.ownedCount);

/** 收藏册（2026-11-15 收集生长 v1）：课贴纸 + 英雄，孩子自己的宝贝墙 */
const { stickersUnlocked, stickersTotal } = useCollection();

/** 主行动：接着上次没学完的那课继续 */
const continueLesson = computed(
  () => lessons.find((l) => l.id === progress.lastLesson) ?? lessons[0]
);

function goCalendar() {
  speakZh("学习日历");
  router.push("/me/calendar");
}
function goReport() {
  // 只读数据，不设算术门（门禁保护的是家长中心里的操作按钮）
  router.push("/me/report");
}
function goParentCenter() {
  router.push("/me/parent");
}
function goContinue() {
  speakZh("继续玩");
  const id = continueLesson.value?.id;
  if (id) router.push(`/course/${id}`);
}
function goTreasure() {
  speakZh("英雄图鉴");
  router.push("/me/treasure");
}
function goCollection() {
  speakZh("我的收藏册");
  router.push("/me/collection");
}
</script>

<template>
  <BasePageShell bare scroll>
    <!-- ① 身份条 -->
    <header class="me-id">
      <span class="me-avatar" aria-hidden="true">{{ kidAvatar }}</span>
      <span class="me-id-info">
        <span class="me-name">{{ kidName }}</span>
        <span class="me-sub">第 {{ streak.streak }} 天连击</span>
      </span>
    </header>

    <!-- ② 荣誉头图：孩子的三个大数字（全页视觉主角）。贝壳/连击可点进对应页 -->
    <section class="honor" aria-label="我的荣誉">
      <div class="honor-stat">
        <span class="honor-num"><Star class="k-ico star-fill" />{{ progress.totalStars }}</span>
        <span class="honor-label">星星</span>
      </div>
      <BaseButton variant="plain" class="honor-stat" @click="goTreasure">
        <span class="honor-num"><ShellIcon />{{ rewards.shells }}</span>
        <span class="honor-label">贝壳</span>
      </BaseButton>
      <BaseButton variant="plain" class="honor-stat" @click="goCalendar">
        <span class="honor-num"><Flame class="k-ico flame-fill" />{{ streak.streak }}</span>
        <span class="honor-label">连击天</span>
      </BaseButton>
    </section>

    <!-- ③ 孩子层主角：收藏册（贴纸墙）+ 英雄图鉴（宝藏罐） -->
    <section class="kids-hub" aria-label="我的宝贝">
      <div class="hub-grid">
        <BaseButton variant="plain" type="button" class="hub-card" @click="goCollection">
          <span class="hub-ico" aria-hidden="true"><BaseIconTile tone="gold"><Sticker class="k-ico" /></BaseIconTile></span>
          <span class="hub-label">我的收藏册</span>
          <span class="hub-desc">贴纸 {{ stickersUnlocked }}/{{ stickersTotal }}</span>
        </BaseButton>
        <BaseButton variant="plain" type="button" class="hub-card" @click="goTreasure">
          <span class="hub-ico" aria-hidden="true"><BaseSkeuoIcon name="jar" size="lg" /></span>
          <span class="hub-label">英雄图鉴</span>
          <span class="hub-desc">宝藏罐 · {{ ownedForms }}/{{ FORM_TOTAL }}</span>
        </BaseButton>
      </div>
      <div class="hub-foot">
        <BaseButton variant="plain" type="button" class="hub-pill" @click="goCalendar">
          <BaseSkeuoIcon name="calendar" size="sm" />
          <span>学习日历</span>
        </BaseButton>
        <BaseButton variant="plain"
          v-if="weakCount > 0"
          type="button"
          class="hub-pill"
          @click="speakZh('复习一下'), router.push('/course/review')"
        >
          <BaseSkeuoIcon name="review" size="sm" />
          <span>复习一下 · {{ weakCount }} 个词</span>
        </BaseButton>
      </div>
    </section>

    <!-- ④ 主行动：一页只有一个（继续玩） -->
    <BaseEntryRow
      primary
      title="继续玩"
      :desc="continueLesson?.title ?? '挑一课开始吧'"
      @click="goContinue"
    >
      <template #icon><BaseIconTile><Play class="k-ico" /></BaseIconTile></template>
    </BaseEntryRow>

    <!-- ⑤ 家长角：默认收起，只留一枚低调入口；算术门后展开报告/家长中心/夜间模式/添加到桌面 -->
    <section class="parent-corner" aria-label="家长入口">
      <BaseButton variant="plain" type="button" class="parent-entry" :aria-expanded="showParentCorner" @click="openParent">
        <Shield class="k-ico" />
        <span>家长入口</span>
        <span class="parent-hint">{{ showParentCorner ? '收起' : '需算术口令' }}</span>
      </BaseButton>

      <div v-if="showParentCorner" class="parent-panel">
        <!-- 家长速览条（只读免门禁）：点进学习报告看今日目标/趋势/单词明细 -->
        <BaseButton variant="plain" type="button" class="glance" @click="goReport">
          <Eye class="k-ico" aria-hidden="true" />
          <span class="glance-text">今天 {{ todayMin }} 分 · 本周 {{ weekMin }} 分</span>
          <span class="glance-more">学习报告 <ChevronRight class="k-ico" /></span>
        </BaseButton>

        <BaseButton variant="plain" type="button" class="parent-row" @click="goParentCenter">
          <Shield class="k-ico" aria-hidden="true" />
          <span>家长中心</span>
          <ChevronRight class="k-ico parent-row__chev" aria-hidden="true" />
        </BaseButton>

        <!-- 夜间模式：孩子自己切换白天/夜晚 -->
        <div class="mode-row">
          <span class="mode-label"><Moon class="k-ico" /> 夜间模式</span>
          <ThemeToggle />
        </div>

        <!-- 添加到桌面：已安装时整行隐藏；不给自动弹窗，避免打断孩子 -->
        <BaseEntryRow
          v-if="installVisible"
          title="添加到桌面"
          desc="一点就开，像 App 一样"
          @click="onAddToHome"
        >
          <template #icon>
            <BaseIconTile tone="green"><Download class="k-ico" /></BaseIconTile>
          </template>
        </BaseEntryRow>
      </div>
    </section>
  </BasePageShell>

  <!-- 家长门禁弹层：答对算术题解锁（防孩子误入家长区） -->
  <ParentGate v-if="showGate" @pass="onGatePass" @close="onGateClose" />

  <!-- 添加到桌面：分平台步骤（iOS 无法程序化安装，只能讲清楚点哪里） -->
  <AddToHomeDialog
    v-if="showAddToHome"
    :platform="installPlatform"
    @close="showAddToHome = false"
  />
</template>

<style scoped>
/* ---------- 身份条 ---------- */
.me-id {
  display: flex;
  align-items: center;
  gap: var(--gap-s);
  /* 首页无顶栏，刘海安全区由内容区自己补 */
  padding-top: max(var(--gap-m), env(safe-area-inset-top));
}
.me-avatar {
  font-size: var(--fs-emoji-l);
  line-height: 1;
  flex: none;
}
.me-id-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.me-name {
  font-size: var(--fs-title);
  font-weight: var(--fw-strong);
  color: var(--ink);
  line-height: 1.2;
}
.me-sub {
  font-size: var(--fs-small);
  color: var(--ink-soft);
}

/* ---------- 荣誉头图：孩子的三个大数字 ---------- */
.honor {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--gap-s);
  padding: var(--gap-m) var(--gap-s);
  border-radius: var(--radius);
  background: var(--brand-grad);
  color: var(--on-tone);
  box-shadow: var(--sticker), 0 var(--press) 0 var(--brand-deep);
}
.honor-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  background: none;
  border: none;
  color: inherit;
  font: inherit;
  padding: 0;
  min-height: var(--tap-min);
  justify-content: center;
}
button.honor-stat:active {
  transform: scale(0.96);
}
.honor-num {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: calc(var(--fs-hero) * 0.9);
  font-weight: var(--fw-strong);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.honor-num .k-ico {
  width: 0.72em;
  height: 0.72em;
}
.honor-label {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  opacity: 0.9;
}
.flame-fill {
  color: var(--tint-yellow);
}

/* ---------- 孩子的宝贝：收藏册 + 英雄图鉴（软胶大键） ---------- */
.kids-hub {
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
}
.hub-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--gap-s);
}
.hub-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gap-xs);
  min-height: clamp(128px, 19vh, 168px);
  padding: var(--gap-m) var(--gap-s);
  border: none;
  border-radius: var(--radius);
  text-align: center;
  /* 软胶玩具机 L2：高光顶面 + 实心底座 */
  background: var(--sk-gloss), var(--home-island-face);
  color: var(--home-island-ink);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--home-island-edge),
    var(--sk-shadow);
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.hub-card:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--home-island-edge), var(--sk-shadow);
}
.hub-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.hub-label {
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  line-height: 1.15;
}
.hub-desc {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--home-island-soft);
  line-height: 1.2;
}
.hub-foot {
  display: flex;
  gap: var(--gap-s);
  flex-wrap: wrap;
}
.hub-pill {
  flex: 1 1 140px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--gap-xs);
  min-height: var(--tap-min);
  padding: 6px var(--gap-s);
  border: none;
  border-radius: var(--radius-pill);
  background: var(--sk-gloss), var(--home-island-face);
  color: var(--home-island-ink);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--home-island-edge);
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.hub-pill:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--home-island-edge);
}

/* ---------- 家长角（成人界面：不拟物，保持低调） ---------- */
.parent-corner {
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
  margin-top: var(--gap-s);
}
.parent-entry {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: var(--tap-min);
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--ink-faint);
}
.parent-hint {
  font-size: var(--fs-tiny);
  opacity: 0.8;
}
.parent-panel {
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
}
/* 家长速览条（只读免门禁，点击进学习报告） */
.glance {
  display: flex;
  align-items: center;
  gap: var(--gap-s);
  min-height: var(--tap-min);
  padding: var(--gap-xs) var(--gap-s);
  border-radius: var(--radius);
  background: var(--card-bg);
  box-shadow: var(--shadow-soft);
  color: var(--ink-soft);
  font-size: var(--fs-small);
  text-align: left;
}
.glance-text {
  flex: 1;
  font-weight: var(--fw-mid);
  font-variant-numeric: tabular-nums;
}
.glance-more {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-weight: var(--fw-mid);
  color: var(--brand);
}
.parent-row {
  display: flex;
  align-items: center;
  gap: var(--gap-s);
  min-height: var(--tap-min);
  padding: var(--gap-xs) var(--gap-m);
  border: none;
  border-radius: var(--radius);
  background: var(--card-bg);
  box-shadow: var(--shadow-soft);
  color: var(--ink);
  font-size: var(--fs-body);
  font-weight: var(--fw-mid);
  text-align: left;
}
.parent-row__chev {
  margin-left: auto;
  color: var(--ink-faint);
}

/* ---------- 夜间模式行 ---------- */
.mode-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gap-s);
  padding: var(--gap-xs) var(--gap-s);
  border-radius: var(--radius);
  background: var(--card-bg);
  box-shadow: var(--shadow-soft);
}
.mode-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-body);
  font-weight: var(--fw-mid);
  color: var(--ink);
}
</style>
