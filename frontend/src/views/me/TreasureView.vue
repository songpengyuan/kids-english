<script setup lang="ts">
/**
 * 宝箱（/me/treasure）—— Kid-First UI · P1 一级页面（替代旧「我的」tab）
 *
 * 孩子层：宝贝入口（收藏册 / 学习日历 / 复习）→ 贝壳余额卡 → 英雄图鉴
 * （世代 → 角色 → 形态；点卡发音介绍，贝壳够就兑换，已收集可升星）。
 *
 * 家长角（默认收起）：速览条（学习报告）· 家长中心 · 夜间模式 ·
 * 乐乐鸟语音导览静音 · 添加到桌面 —— 答对算术门（ParentGate）后才展开。
 *
 * 旧 `/me` 路由已重定向到本页；图鉴沿用 2026-10 设计系统骨架
 * （BasePageShell / BaseSectionTitle / BaseSegmentedTabs / BaseEmptyState）。
 *
 * 数据流单向：本页只调 rewards 的 buyForm 与云端拉取，不改其它状态。
 */
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import {
  ALL_FORMS,
  formById,
  ERA_INFO,
  FORM_TOTAL,
  HERO_TOTAL,
  RARITY_INFO,
  heroesByEra,
  introOf,
} from "../../data/heroes";
import { lessons } from "../../data/lessons";
import { dueWords } from "../../utils/reviewQueue";
import { MAX_FORM_STARS, useRewardsStore } from "../../stores/rewards";
import { useProgressStore } from "../../stores/progress";
import { useStreakStore } from "../../stores/streak";
import { useAuthStore } from "../../stores/auth";
import { sfxCoin, sfxCorrect, sfxTap, sfxWrong } from "../../services/effects";
import { speak, speakZh } from "../../services/speech";
import { useCollection } from "../../composables/useCollection";
import { MASCOT_VOICE, useMascot } from "../../composables/useMascot";
import { useAddToHome } from "../../composables/useAddToHome";
import {
  CalendarDays,
  ChevronRight,
  Download,
  Eye,
  Flame,
  Moon,
  Shield,
  Star,
  Sticker,
  Volume2,
  VolumeX,
} from "@lucide/vue";
import BasePageShell from "../../components/ui/BasePageShell.vue";
import BaseSectionTitle from "../../components/ui/BaseSectionTitle.vue";
import BaseSegmentedTabs from "../../components/ui/BaseSegmentedTabs.vue";
import BaseEmptyState from "../../components/ui/BaseEmptyState.vue";
import BaseEntryRow from "../../components/ui/BaseEntryRow.vue";
import BaseIconTile from "../../components/ui/BaseIconTile.vue";
import BaseSkeuoIcon from "../../components/ui/BaseSkeuoIcon.vue";
import BaseButton from "../../components/ui/BaseButton.vue";
import HeroFormCard from "../../components/treasure/HeroFormCard.vue";
import type { AlbumForm } from "../../components/treasure/HeroFormCard.vue";
import ShellIcon from "../../components/rewards/ShellIcon.vue";
import ParentGate from "../../components/gate/ParentGate.vue";
import ThemeToggle from "../../components/layout/ThemeToggle.vue";
import AddToHomeDialog from "../../components/pwa/AddToHomeDialog.vue";
import { Switch } from "../../components/ui/shadcn";

defineOptions({ name: "TreasureView" }); // KeepAlive include 需要稳定组件名

const rewards = useRewardsStore();
const progress = useProgressStore();
const streak = useStreakStore();
const auth = useAuthStore();
const router = useRouter();
const route = useRoute();

/** 顶部筛选：owned=只看已兑换获得，all=看全部英雄图鉴 */
const viewTab = ref<"owned" | "all">("owned");

const VIEW_TABS = [
  { value: "owned", label: "我获得的" },
  { value: "all", label: "全部英雄" },
];

/** 卡片条目 = 形态数据 + 它属于哪个角色（单形态角色的卡上直接显示角色名） */
interface CardEntry {
  key: string;
  heroName: string;
  form: AlbumForm;
}

/** 形态 → 卡片数据（价格/是否收集/星级/够不够钱） */
function toCard(f: (typeof ALL_FORMS)[number]): AlbumForm {
  const price = RARITY_INFO[f.rarity].price;
  return {
    id: f.id,
    name: f.name,
    rarity: f.rarity,
    rarityLabel: RARITY_INFO[f.rarity].label,
    color: f.color,
    price,
    // 网格卡用 256px 缩略图：81 张原图一次 20-30MB，缩略图 9KB/张
    image: f.thumb,
    fallback: f.fallback,
    owned: rewards.isOwned(f.id),
    stars: rewards.starsOf(f.id),
    afford: rewards.shells >= price,
    short: Math.max(0, price - rewards.shells),
  };
}

/** 图鉴：世代 → 角色 → 形态（三级；41 位角色不分段会太长） */
const album = computed(() =>
  heroesByEra().map(({ era, heroes }) => {
    const onlyOwned = viewTab.value === "owned";
    const filterOwned = (c: CardEntry) => !onlyOwned || c.form.owned;
    return {
      era,
      ...ERA_INFO[era],
      singles: heroes
        .filter((h) => h.forms.length === 1)
        .map<CardEntry>((h) => ({ key: h.id, heroName: h.name, form: toCard(ALL_FORMS.find((x) => x.id === h.forms[0].id)!) }))
        .filter(filterOwned),
      groups: heroes
        .filter((h) => h.forms.length > 1)
        .map((hero) => ({
          id: hero.id,
          name: hero.name,
          en: hero.en,
          owned: hero.forms.filter((f) => rewards.isOwned(f.id)).length,
          total: hero.forms.length,
          forms: hero.forms
            .map<CardEntry>((f) => ({
              key: f.id,
              heroName: hero.name,
              form: toCard(ALL_FORMS.find((x) => x.id === f.id)!),
            }))
            .filter(filterOwned),
        }))
        .filter((g) => g.forms.length > 0),
    };
  })
);

/** 点卡片：已收集 → 进角色详情页；未收集 → 发音介绍（英文读完再接中文，不掐断） */
async function introduce(formId: string) {
  sfxTap();
  if (rewards.isOwned(formId)) {
    const h = formById(formId)?.heroId;
    if (h) {
      router.push(`/me/treasure/hero/${h}?form=${formId}`);
      return;
    }
  }
  const intro = introOf(formId);
  if (!intro) return;
  await speak(intro.en); // 英文：顺便当英语输入
  await speakZh(intro.zh, 1, { bypassMute: true });
}

/** 兑换 / 升级 */
function buy(formId: string) {
  sfxTap();
  const r = rewards.buyForm(formId);
  if (r === "bought") sfxCoin();
  else if (r === "upgraded") sfxCorrect();
  else sfxWrong();
}

/* ---------- 宝贝入口（收编自旧「我的」页） ---------- */
const { stickersUnlocked, stickersTotal } = useCollection();
const allWords = lessons.flatMap((l) => l.words);
const weakCount = computed(() => dueWords(progress.getReviewQueue(), allWords).length);

function goCollection() {
  speakZh("我的收藏册");
  router.push("/me/collection");
}
function goCalendar() {
  speakZh("学习日历");
  router.push("/me/calendar");
}
function goReview() {
  speakZh("复习一下");
  router.push("/course/review");
}

/* ---------- 家长角（默认收起，算术门后展开） ---------- */
const showGate = ref(false);
/** 家长角是否展开（孩子层默认收起，不占首屏） */
const showParentCorner = ref(auth.parentUnlocked);

const { guideMuted, setGuideMuted } = useMascot();

function openParent() {
  speakZh("家长入口");
  if (auth.parentUnlocked) {
    showParentCorner.value = !showParentCorner.value;
    return;
  }
  showGate.value = true;
}
function onGatePass() {
  auth.unlockParent();
  showGate.value = false;
  showParentCorner.value = true;
}
function onGateClose() {
  showGate.value = false;
}

/** 乐乐鸟语音导览静音开关（家庭公共场合用；字幕照常显示） */
function onSetGuide(on: boolean) {
  setGuideMuted(!on);
  if (on) {
    // 打开瞬间用乐乐鸟音色回一句，家长立刻听到效果
    void speakZh("乐乐鸟语音导览打开啦", MASCOT_VOICE.rate, { pitch: MASCOT_VOICE.pitch });
  }
}

const todayMin = computed(() => Math.round((progress.todayStats.durationSec || 0) / 60));
/** 本周学习分钟（家长速览条）：最近 7 个每日快照的时长求和（含今天） */
const weekMin = computed(() =>
  Math.round(progress.recentDays(7).reduce((s, d) => s + (d.durationSec || 0), 0) / 60)
);

function goReport() {
  router.push("/me/report");
}
function goParentCenter() {
  router.push("/me/parent");
}

/**
 * 添加到桌面：Android Chrome 先调系统安装框，iOS / 微信 / 桌面浏览器
 * 直接落到分平台指引；已作为独立应用运行时 installVisible=false，入口自然消失。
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

onMounted(() => {
  // 进入宝箱拉一次云端最新进度（收藏/图鉴跨设备可见；失败静默，保留本地）
  progress.syncFromServer();
  rewards.syncFromServer();
});

// 每次切回宝箱都重新拉一次云端（跨设备/刚学完课回来要看到最新数）
watch(
  () => route.path,
  (p) => {
    if (p === "/me/treasure") {
      progress.syncFromServer();
      rewards.syncFromServer();
    }
  }
);
</script>

<template>
  <BasePageShell
    scroll
    title="宝箱"
    icon="gift"
    back-label="返回"
    @back="router.push('/course')"
  >
    <template #right>
      <div class="badge star-badge"><Star class="k-ico star-fill" />{{ rewards.totalStars }}</div>
    </template>

    <!-- 宝贝入口：收藏册 / 学习日历 / 复习（收编自旧「我的」页的孩子层） -->
    <section class="vault" aria-label="我的宝贝">
      <BaseButton variant="plain" type="button" class="vault-card" @click="goCollection">
        <span class="vault-ico" aria-hidden="true"><BaseIconTile tone="gold"><Sticker class="k-ico" /></BaseIconTile></span>
        <span class="vault-label">我的收藏册</span>
        <span class="vault-desc">贴纸 {{ stickersUnlocked }}/{{ stickersTotal }}</span>
      </BaseButton>
      <BaseButton variant="plain" type="button" class="vault-card" @click="goCalendar">
        <span class="vault-ico" aria-hidden="true">
          <BaseIconTile tone="green"><CalendarDays class="k-ico" /></BaseIconTile>
        </span>
        <span class="vault-label">学习日历</span>
        <span class="vault-desc">
          <Flame class="k-ico flame-fill" aria-hidden="true" /> 第 {{ streak.streak }} 天连击
        </span>
      </BaseButton>
      <BaseButton
        v-if="weakCount > 0"
        variant="plain"
        type="button"
        class="vault-pill"
        @click="goReview"
      >
        <BaseSkeuoIcon name="review" size="sm" />
        <span>复习一下 · {{ weakCount }} 个词</span>
      </BaseButton>
    </section>

    <!-- 贝壳余额：孩子第一眼看到攒了多少 -->
    <section class="card shells anim-pop">
      <span class="shells__icon"><ShellIcon /></span>
      <div class="shells__body">
        <p class="shells__label">攒了这么多贝壳</p>
        <p class="shells__num">{{ rewards.shells }}</p>
        <p class="shells__hint">每完成一个玩法开一次宝箱，贝壳就会变多！</p>
      </div>
    </section>

    <!-- 英雄图鉴：世代 → 角色 → 形态 -->
    <section class="card album anim-fade-up">
      <header class="album__head">
        <BaseSectionTitle>英雄图鉴</BaseSectionTitle>
        <span class="album__progress">
          {{ rewards.ownedCount }} / {{ FORM_TOTAL }} 个形态 · {{ HERO_TOTAL }} 位角色（{{ rewards.albumPct }}%）
        </span>
      </header>

      <BaseSegmentedTabs
        :model-value="viewTab"
        :items="VIEW_TABS"
        @update:model-value="viewTab = $event as 'owned' | 'all'"
      />

      <BaseEmptyState
        v-if="viewTab === 'owned' && rewards.ownedCount === 0"
        title="还没有获得英雄"
        desc="去闯关攒贝壳兑换吧！"
      />

      <div v-for="era in album" :key="era.era" class="era">
        <div class="era__head">
          <span class="era__name">{{ era.label }}</span>
          <span class="era__en">{{ era.en }} · {{ era.hint }}</span>
        </div>

        <!-- 单形态角色：紧凑卡网格（角色名显示在卡上） -->
        <div v-if="era.singles.length" class="forms forms--mini">
          <HeroFormCard
            v-for="c in era.singles"
            :key="c.key"
            :form="c.form"
            :hero-name="c.heroName"
            :max-stars="MAX_FORM_STARS"
            compact
            @introduce="introduce"
            @buy="buy"
          />
        </div>

        <!-- 多形态角色：一个角色一段 -->
        <div v-for="hero in era.groups" :key="hero.id" class="hero-row">
          <div class="hero-row__head">
            <span class="hero-row__name">{{ hero.name }}</span>
            <span class="hero-row__en">{{ hero.en }}</span>
            <span class="hero-row__count">{{ hero.owned }}/{{ hero.total }}</span>
          </div>
          <div class="forms">
            <HeroFormCard
              v-for="c in hero.forms"
              :key="c.key"
              :form="c.form"
              :hero-name="c.heroName"
              :max-stars="MAX_FORM_STARS"
              @introduce="introduce"
              @buy="buy"
            />
          </div>
        </div>
      </div>
    </section>

    <!-- 家长角：默认收起，只留一枚低调入口；算术门后展开报告/家长中心/夜间模式/导览静音/添加到桌面 -->
    <section class="parent-corner" aria-label="家长入口">
      <BaseButton
        variant="plain"
        type="button"
        class="parent-entry"
        :aria-expanded="showParentCorner"
        @click="openParent"
      >
        <Shield class="k-ico" />
        <span>家长入口</span>
        <span class="parent-hint">{{ showParentCorner ? "收起" : "需算术口令" }}</span>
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

        <!-- 乐乐鸟语音导览：静音后字幕照常显示，只是不再开口 -->
        <div class="mode-row">
          <span class="mode-label">
            <Volume2 v-if="!guideMuted" class="k-ico" aria-hidden="true" />
            <VolumeX v-else class="k-ico" aria-hidden="true" />
            乐乐鸟语音导览
          </span>
          <Switch
            :model-value="!guideMuted"
            :label="guideMuted ? '打开乐乐鸟语音导览' : '静音乐乐鸟语音导览'"
            @update:model-value="onSetGuide"
          />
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
/* ---------- 宝贝入口 ---------- */
.vault {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--gap-s);
}
.vault-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gap-xs);
  min-height: clamp(108px, 16vh, 140px);
  padding: var(--gap-m) var(--gap-s);
  border: none;
  border-radius: var(--radius-toy);
  text-align: center;
  background: var(--sk-gloss), var(--home-island-face);
  color: var(--home-island-ink);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--home-island-edge),
    var(--sk-shadow);
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.vault-card:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--home-island-edge), var(--sk-shadow);
}
.vault-ico {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
}
.vault-label {
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  line-height: 1.15;
}
.vault-desc {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--home-island-soft);
  line-height: 1.2;
}
.vault-pill {
  grid-column: 1 / -1;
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
.vault-pill:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--home-island-edge);
}
.flame-fill {
  color: var(--tint-yellow);
}

/* ---------- 贝壳余额 ---------- */
.shells {
  display: flex;
  align-items: center;
  gap: var(--gap-m);
}
.shells__icon {
  font-size: var(--fs-emoji-l);
  line-height: 1;
  filter: drop-shadow(0 3px 0 rgba(0, 0, 0, 0.12));
}
.shells__body {
  min-width: 0;
}
.shells__label {
  margin: 0;
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
}
.shells__num {
  margin: 0;
  font-size: var(--fs-title);
  font-weight: var(--fw-strong);
  color: var(--ink);
}
.shells__hint {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--ink-faint);
  font-weight: var(--fw-mid);
}

/* ---------- 图鉴 ---------- */
.album {
  display: flex;
  flex-direction: column;
  gap: var(--gap-m);
}
.album__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--gap-s);
}
.album__progress {
  font-weight: var(--fw-strong);
  font-size: var(--fs-small);
  color: var(--ink-soft);
}

/* 一个世代一段，用虚线分隔（视觉上"往下还有"） */
.era {
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
  padding-top: var(--gap-xs);
  border-top: 2px dashed var(--line);
}
.era__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.era__name {
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
  color: var(--ink);
  background: color-mix(in srgb, var(--purple) 22%, transparent);
  border-radius: var(--radius-pill);
  padding: 2px 12px;
}
.era__en {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--ink-faint);
}

.hero-row {
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
}
.hero-row__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.hero-row__name {
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
  color: var(--ink);
}
.hero-row__en {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--ink-faint);
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.hero-row__count {
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--ink-soft);
}

/* 形态卡网格（卡片本体样式在 components/treasure/HeroFormCard.vue 里） */
.forms {
  display: grid;
  /* 列宽随设备：手机 ~2 列大卡 / 平板 ~5 列 / 桌面更多，auto-fill 自适应 */
  grid-template-columns: repeat(auto-fill, minmax(136px, 1fr));
  gap: var(--gap-s);
}
/* 单形态角色：紧凑卡，一屏能放 3~4 个 */
.forms--mini {
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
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

/* ---------- 设置行（夜间模式 / 语音导览） ---------- */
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
/* 导览开关的视觉在 shadcn/Switch.vue（软胶囊拨钮，开=品牌色）；这里只给它留出大热区 */
.mode-row :deep(.switch-root) {
  margin-block: calc((var(--tap-min) - 30px) / 2);
}
</style>
