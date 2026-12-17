<script setup lang="ts">
/**
 * 本课关卡世界（#/course/:id 默认 game 视图）—— 「闯关小径」逐个铺开（动线 2026-12-16）。
 *
 * 旧版把本课 11–15 关全部列出来（玩法全开放），孩子一眼看到一堆卡片不知道点哪个、
 * 也没有往前推进的故事线。现在改为参考叽里呱啦 / 学而思的线性动线：
 *   - 走过的关：小圆点 + 对勾 + 星级，可点回放；
 *   - 当前这一关：大圆呼吸光环 + 「开始」，是唯一能向前推进的入口；
 *   - 下一关：只露一格虚线剪影（不给点、不露玩法名）；
 *   - 其余关藏在雾里，只告诉孩子「后面还有 N 关，过一关铺一格」。
 * 规则口径见 utils/lessonTrail.ts（顺序 = lessonLevels，完成 = completed 含该 key）。
 *
 * 宝箱：随着小径走到最后才出现，核心玩法（不含加餐）全部完成即可开；
 * 历史进度里跳着玩留下的远处关卡照常显示为 done（可回放），但不会提前露出中间关。
 */
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import type { Lesson } from "../../data/lessons";
import { splitActKey } from "../../data/lessons";
import type { PathLevel } from "../../data/pathLevels";
import { useProgressStore } from "../../stores/progress";
import { speakZh } from "../../services/speech";
import { hapticTap } from "../../services/haptics";
import { sfxWhoosh } from "../../services/effects";
import { buildLessonTrail, type TrailNode } from "../../utils/lessonTrail";
import { levelChapters, type LevelChapterKind } from "../../utils/levelChapters";
import BasePathIcon from "../ui/BasePathIcon.vue";
import ChestReward from "../rewards/ChestReward.vue";
import { Check, Sparkles, Star } from "@lucide/vue";
import BaseButton from "../ui/BaseButton.vue";

const props = defineProps<{ lesson: Lesson }>();
const router = useRouter();
const progress = useProgressStore();

/** 本课进度条目（可能为 undefined）；actKey 可能是复合键（learn:colors），按索引取值 */
const rec = computed(() => progress.progress[props.lesson.id] as Record<string, unknown> | undefined);

/** 闯关小径数据（纯函数，单测见 utils/__tests__/lessonTrail.test.ts） */
const trail = computed(() => buildLessonTrail(props.lesson, rec.value));

/** 当前这一关（玩法关；宝箱单列） */
const currentPlay = computed(() => {
  const c = trail.value.current;
  return c && !c.isChest ? c : null;
});

/* ---------- 站牌：按关卡序列连续切站（站内序号与「第 N 关」同向递增） ---------- */
interface SignInfo {
  no: number;
  title: string;
  hint: string;
  kind: LevelChapterKind | "chest";
}
const stations = computed(() => {
  const playKeys = trail.value.nodes.filter((n) => !n.isChest).map((n) => ({ actKey: n.lv.actKey }));
  const chapters = levelChapters(playKeys, 3);
  const map = new Map<string, SignInfo>();
  chapters.forEach((ch, i) => {
    for (const it of ch.items) {
      map.set(it.actKey, { no: i + 1, title: ch.title, hint: ch.hint, kind: ch.kind });
    }
  });
  return { map, count: chapters.length };
});

interface DisplayItem {
  node: TrailNode;
  sign: SignInfo | null;
  tone: string;
}

/** 实际渲染的条目：visible 节点（done / current / next）按顺序 + 每个站首次露面时的站牌 */
const display = computed<DisplayItem[]>(() => {
  const out: DisplayItem[] = [];
  let lastChapter = "";
  for (const node of trail.value.visible) {
    let sign: SignInfo | null = null;
    let chapterKey = "";
    if (node.isChest) {
      const no = stations.value.count + 1;
      chapterKey = `chest-${no}`;
      if (chapterKey !== lastChapter) {
        sign = { no, title: "奖励站", hint: "核心玩法全部完成开宝箱", kind: "chest" };
      }
    } else {
      const st = stations.value.map.get(node.lv.actKey);
      if (st) {
        chapterKey = `s-${st.no}`;
        if (chapterKey !== lastChapter) sign = st;
      }
    }
    lastChapter = chapterKey;
    out.push({ node, sign, tone: node.isChest ? "gold" : rowTone(node.lv) });
  }
  return out;
});

/** L16 样板：有单词炮 = 可走短冒险（与 CourseAbout 同口径） */
const hasAdventure = computed(() => !!props.lesson.games?.includes("cannon"));
function goAdventure() {
  hapticTap();
  speakZh("开始冒险");
  void router.push({
    path: `/course/${props.lesson.id}/puzzle`,
    query: { adventure: "1" },
  });
}

/* ---------- 宝箱关（唯一保留解锁条件的奖励节点） ---------- */
const chestOpen = ref(false);
const chestHint = ref("");
let chestHintTimer: number | null = null;

function openChest() {
  if (!trail.value.chestOpenable) return;
  hapticTap();
  chestOpen.value = true;
}
function onChestDone() {
  progress.markChest(props.lesson.id);
  chestOpen.value = false;
}
function onLockedChest() {
  speakZh(`先把${trail.value.coreTotal}个核心小游戏都完成，就能打开宝箱啦`);
  // 语音提示可能被音效开关/环境声盖掉：补一条孩子能"看见"的浮动文案（2.6s 自动消失）
  chestHint.value = `还差 ${trail.value.chestRemain} 关就能开宝箱啦`;
  if (chestHintTimer) clearTimeout(chestHintTimer);
  chestHintTimer = window.setTimeout(() => (chestHint.value = ""), 2600);
}
function onChestRow() {
  if (trail.value.chestDone) {
    speakZh("宝箱已经领取过啦");
    return;
  }
  if (trail.value.chestOpenable) openChest();
  else onLockedChest();
}

/** 玩法 → 色调（与 LessonMenu 的 ACT_META 一致；仅用于图标/节点着色） */
const TONE: Record<string, string> = {
  song: "green",
  learn: "orange",
  quiz: "blue",
  hear: "blue",
  memory: "blue",
  match: "purple",
  speak: "pink",
  order: "teal",
  talk: "teal",
  spinner: "orange",
  pop: "blue",
  puzzle: "green",
  cannon: "blue",
  whack: "blue",
  catch: "orange",
  spot: "purple",
};
function rowTone(lv: PathLevel): string {
  return TONE[splitActKey(lv.actKey).act] ?? "blue";
}
/** 图标名取裸玩法（复合键 learn:colors 也映射到 learn 图标） */
function iconName(lv: PathLevel): string {
  return splitActKey(lv.actKey).act;
}

/** 点节点：走过的玩法回放 / 当前关推进 / 宝箱开箱；剪影不可点 */
function onNodeClick(node: TrailNode) {
  if (node.isChest) {
    onChestRow();
    return;
  }
  if (!node.done && node.state !== "current") return;
  hapticTap();
  speakZh(node.lv.name); // 孩子听到自己去哪（TTS 全局存活，跨路由不断）
  void router.push(`/course/${props.lesson.id}/game/quest?step=${node.lv.actKey}`);
}

function nodeAria(n: TrailNode): string {
  if (n.isChest) {
    if (n.done) return "宝箱已领取";
    if (trail.value.chestOpenable) return "打开宝箱";
    return `完成全部玩法解锁宝箱，还差${trail.value.chestRemain}关`;
  }
  if (n.done) return `第${n.lv.no}关，${n.lv.name}，已完成，再玩一次`;
  return `第${n.lv.no}关，${n.lv.name}，去玩`;
}

/* ---------- 新铺开的一格：从玩法页回来 / 切回本页时检测并展开 ---------- */
const rootEl = ref<HTMLElement | null>(null);
const freshIds = ref<Set<string>>(new Set());
let freshTimer: number | null = null;
let firstActivate = true;

/** 把当前这一关滚到视口中线附近（细节保护：jsdom 等无 scrollTo 时静默跳过） */
function scrollToCurrent() {
  // rootEl 本身就是滚动容器 .lll-scroll（querySelector 不含自身，不能再往里找）
  const scroller = rootEl.value;
  const el = scroller?.querySelector<HTMLElement>(".trail-step.is-current");
  if (!scroller || !el || typeof scroller.scrollTo !== "function") return;
  try {
    const top =
      el.getBoundingClientRect().top -
      scroller.getBoundingClientRect().top +
      scroller.scrollTop -
      scroller.clientHeight * 0.42;
    scroller.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
  } catch {
    /* 忽略：滚动失败不影响功能 */
  }
}
let scrollTimer: number | null = null;
/** 首次对齐 + 等字体/封面图加载完布局长高后再补一次，避免目标位置算早了 */
function alignToCurrent() {
  void nextTick(() => {
    scrollToCurrent();
    const again = () => scrollToCurrent();
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = window.setTimeout(again, 480);
    const fonts = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
    fonts?.ready?.then(again).catch(() => {});
  });
}

/**
 * 对比本会话上次看到的完成集合：
 *  - 首次进来只记录、不播动画；
 *  - 之后只要多完成了关卡（或当前关往前挪了），新节点 + 新当前关做「铺开」动画并配一声轻响。
 */
function refreshTrail(animate: boolean) {
  const key = `kids-trail-seen:${props.lesson.id}`;
  const doneIds = new Set(trail.value.done.map((n) => n.lv.id));
  let stored: string | null = null;
  try {
    stored = sessionStorage.getItem(key);
  } catch {
    stored = null;
  }
  if (animate && stored != null) {
    let prev: string[] = [];
    try {
      prev = JSON.parse(stored) as string[];
    } catch {
      prev = [];
    }
    const prevSet = new Set(prev);
    const fresh = new Set<string>();
    for (const id of doneIds) if (!prevSet.has(id)) fresh.add(id);
    if (fresh.size) {
      const cur = trail.value.current;
      if (cur) fresh.add(cur.lv.id);
      freshIds.value = fresh;
      sfxWhoosh();
      hapticTap();
      if (freshTimer) clearTimeout(freshTimer);
      freshTimer = window.setTimeout(() => {
        freshIds.value = new Set();
        freshTimer = null;
      }, 1100);
    }
  }
  try {
    sessionStorage.setItem(key, JSON.stringify([...doneIds]));
  } catch {
    /* 隐私模式等：忽略 */
  }
  alignToCurrent();
}

onMounted(() => {
  firstActivate = false;
  refreshTrail(true);
});
onActivated(() => {
  if (firstActivate) return;
  refreshTrail(true);
});
watch(
  () => props.lesson.id,
  () => {
    freshIds.value = new Set();
    chestHint.value = "";
    refreshTrail(false);
  }
);
onBeforeUnmount(() => {
  if (freshTimer) clearTimeout(freshTimer);
  if (chestHintTimer) clearTimeout(chestHintTimer);
  if (scrollTimer) clearTimeout(scrollTimer);
});
</script>

<template>
  <div ref="rootEl" class="lll-scroll" :class="{ 'lll-scroll--play': hasAdventure }" aria-label="本课关卡列表">
    <div class="lll-inner">
      <section class="lll-summary">
        <div class="lll-summary__row">
          <span class="lll-count">已完成 {{ trail.coreDone }} / {{ trail.coreTotal }} 关</span>
          <span class="lll-pct">{{ trail.pct }}%</span>
        </div>
        <div class="lll-bar" aria-hidden="true"><i :style="{ width: trail.pct + '%' }"></i></div>
        <p v-if="currentPlay" class="lll-hint">
          现在去玩「{{ currentPlay.lv.name }}」· 过一关，小径往前长一格
        </p>
        <p v-else-if="trail.current?.isChest" class="lll-hint lll-hint--gold">全部完成，去开宝箱！</p>
        <p v-else class="lll-hint">这节课全部完成啦，真棒！</p>
      </section>

      <section v-if="hasAdventure" class="lll-adv-block">
        <BaseButton variant="plain" type="button" class="lll-adv" @click="goAdventure">
          <Sparkles class="lll-adv-ico" aria-hidden="true" />
          <span class="lll-adv-text">
            <span class="lll-adv-title">今日冒险 · 4 站</span>
            <span class="lll-adv-sub">认识伙伴 → 找到 → 拍一拍 → 表演</span>
          </span>
          <span class="lll-adv-go">出发 ›</span>
        </BaseButton>
      </section>

      <div class="trail" role="list" aria-label="闯关小径">
        <template v-for="item in display" :key="item.node.lv.id">
          <div v-if="item.sign" class="trail-sign" :data-kind="item.sign.kind" role="presentation">
            <span class="trail-sign__badge" aria-hidden="true">{{ item.sign.no }}</span>
            <span class="trail-sign__title">{{ item.sign.title }}</span>
            <span class="trail-sign__hint">{{ item.sign.hint }}</span>
          </div>

          <!-- 下一关剪影：只露一格，不给点、不露玩法名 -->
          <div
            v-if="item.node.state === 'next'"
            class="trail-step lll-row trail-step--ghost"
            :class="{ 'lll-row--chest': item.node.isChest }"
            :data-tone="item.tone"
            role="listitem"
            :aria-label="item.node.isChest ? '终点宝箱，还没解锁' : '下一关，还没解锁'"
          >
            <span class="trail-slot" aria-hidden="true">
              <span class="trail-dot trail-dot--ghost">
                <BasePathIcon v-if="item.node.isChest" name="chest" />
                <span v-else class="trail-q">?</span>
              </span>
            </span>
            <span class="trail-card trail-card--ghost" aria-hidden="true">
              <span class="trail-kicker">{{ item.node.isChest ? "奖励关" : "下一关" }}</span>
              <span class="trail-name">{{ item.node.isChest ? "终点宝箱" : "过了这一关，就铺开" }}</span>
              <span class="trail-sub">先过前面这一关</span>
            </span>
          </div>

          <!-- 走过的（可回放） / 当前这一关（唯一可推进的入口） -->
          <div
            v-else
            class="trail-step lll-row"
            :class="[
              item.node.done ? 'is-done' : 'is-current',
              {
                'is-bonus': item.node.bonus,
                'is-chest': item.node.isChest,
                'lll-row--chest': item.node.isChest,
                'is-openable': item.node.isChest && trail.chestOpenable,
                'is-fresh': freshIds.has(item.node.lv.id),
              },
            ]"
            :data-tone="item.tone"
            role="listitem"
          >
            <BaseButton variant="plain" class="lll-btn trail-node" type="button" :aria-label="nodeAria(item.node)" @click="onNodeClick(item.node)">
              <span class="trail-slot" aria-hidden="true">
                <span class="trail-dot">
                  <span v-if="item.node.state === 'current'" class="trail-ping"></span>
                  <BasePathIcon :name="item.node.isChest ? 'chest' : iconName(item.node.lv)" />
                  <span v-if="item.node.done" class="trail-check"><Check :stroke-width="3.5" /></span>
                </span>
              </span>
              <span class="trail-card">
                <span class="trail-kicker">
                  {{ item.node.isChest ? "奖励关" : `第 ${item.node.lv.no} 关` }}<template v-if="item.node.bonus"> · 加餐</template>
                </span>
                <span class="trail-name">{{ item.node.isChest ? "开宝箱" : item.node.lv.name }}</span>
                <span v-if="item.node.isChest && !item.node.done && !trail.chestOpenable" class="trail-sub">
                  还差 {{ trail.chestRemain }} 关
                </span>
                <span v-else-if="item.node.done && !item.node.isChest && item.node.stars > 0" class="trail-stars" :aria-label="`${item.node.stars} 颗星`">
                  <Star v-for="s in 3" :key="s" class="trail-star" :class="{ 'star-fill': s <= item.node.stars }" aria-hidden="true" />
                </span>
              </span>
              <span v-if="item.node.state === 'current'" class="trail-go">
                {{ item.node.isChest ? (trail.chestOpenable ? "开箱" : "未解锁") : "开始" }}
                <span class="trail-go-arrow" aria-hidden="true">›</span>
              </span>
              <span v-else class="trail-state">{{ item.node.isChest ? "已领取" : "再玩一次" }}</span>
            </BaseButton>
          </div>
        </template>

        <p v-if="trail.hiddenCount > 0" class="trail-more">
          后面还有 <b>{{ trail.hiddenCount }}</b> 关，过一关铺一格
        </p>
        <p v-else-if="!trail.current" class="trail-end">本课全部通关啦！</p>
      </div>

      <Transition name="hint-pop">
        <p v-if="chestHint" class="lll-chest-hint anim-pop" role="status">{{ chestHint }}</p>
      </Transition>
    </div>

    <ChestReward v-if="chestOpen" @done="onChestDone" />
  </div>
</template>

<style scoped>
.lll-scroll {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  display: flex;
  flex-direction: column;
}
/* 样板课关卡页：淡草地氛围 */
.lll-scroll--play {
  background:
    radial-gradient(ellipse 80% 50% at 10% 0%, color-mix(in srgb, var(--c-green) 30%, transparent), transparent 55%),
    radial-gradient(ellipse 70% 40% at 90% 100%, color-mix(in srgb, var(--home-lamp-on) 26%, transparent), transparent 50%);
}
.lll-inner {
  /* 不参与收缩：内容比视口高时由 .lll-scroll 滚动，底部留白也算进滚动高度 */
  flex: none;
  width: 100%;
  max-width: 1040px;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
  padding:
    var(--gap-s)
    calc(var(--pad-x) + env(safe-area-inset-right))
    /* 手机竖屏底部左下角有常驻乐乐鸟 dock：多留一截，滚到底时当前关/宝箱不被它压住 */
    max(calc(var(--gap-m) + 84px), calc(env(safe-area-inset-bottom) + 84px))
    calc(var(--pad-x) + env(safe-area-inset-left));
  min-height: 0;
}

/* ---------- 总进度 ---------- */
.lll-summary {
  flex: none;
  background: var(--sk-gloss), var(--adv-panel);
  border-radius: var(--radius);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--adv-panel-edge),
    var(--shadow-soft);
  padding: var(--gap-s) var(--gap-m);
  display: flex;
  flex-direction: column;
  gap: var(--gap-xs);
}
.lll-summary__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}
.lll-count {
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  color: var(--ink);
}
.lll-pct {
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--brand);
}
.lll-bar {
  width: 100%;
  height: clamp(8px, 1.4vh, 14px);
  background: var(--line);
  border-radius: var(--radius-pill);
  overflow: hidden;
}
.lll-bar i {
  display: block;
  height: 100%;
  background: var(--sk-gloss), var(--brand);
  border-radius: inherit;
  transition: width 0.5s var(--ease-out);
}
.lll-hint {
  margin: 0;
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
}
.lll-hint--gold {
  color: var(--gold);
  font-weight: var(--fw-strong);
}

/* ---------- 短冒险入口 ---------- */
.lll-adv-block {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.lll-adv {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 64px;
  padding: 10px 14px;
  border: none;
  border-radius: var(--radius);
  background: var(--sk-gloss), var(--adv-face);
  color: var(--adv-ink);
  box-shadow:
    0 var(--sk-depth) 0 var(--adv-edge),
    var(--sk-shadow);
  cursor: pointer;
  text-align: left;
  touch-action: manipulation;
  transition: transform var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.lll-adv:active {
  transform: translateY(calc(var(--sk-depth) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--adv-edge);
}
.lll-adv-ico {
  flex: none;
  width: 28px;
  height: 28px;
}
.lll-adv-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.lll-adv-title {
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
}
.lll-adv-sub {
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  opacity: 0.85;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lll-adv-go {
  flex: none;
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
}

/* ---------- 闯关小径 ---------- */
.trail {
  position: relative;
  width: 100%;
  max-width: 760px;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  gap: clamp(10px, 2.2vh, 20px);
  padding: var(--gap-xs) 0 calc(var(--gap-m) + 12px);
  flex: none;
}
/* 纵向虚线主线：穿过每个节点的圆心（slot 宽 72，圆心在 36） */
.trail::before {
  content: "";
  position: absolute;
  left: 36px;
  top: 40px;
  bottom: 40px;
  border-left: 3px dashed color-mix(in srgb, var(--brand) 28%, var(--line));
  pointer-events: none;
}

/* 站牌：徽章压在虚线上，只在站内第一格露面时出现 */
.trail-sign {
  position: relative;
  z-index: 1;
  align-self: flex-start;
  margin-left: 22px;
  min-height: 30px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  --sig: var(--brand);
  --sig-ink: var(--on-tone);
}
.trail-sign[data-kind="warm"] {
  --sig: var(--c-orange);
  --sig-ink: var(--on-tone);
}
.trail-sign[data-kind="practice"] {
  --sig: var(--c-blue);
  --sig-ink: var(--on-tone);
}
.trail-sign[data-kind="speak"] {
  --sig: var(--c-pink);
  --sig-ink: var(--on-tone);
}
.trail-sign[data-kind="play"] {
  --sig: var(--c-green);
  --sig-ink: var(--on-tone);
}
.trail-sign[data-kind="finale"] {
  --sig: var(--c-purple);
  --sig-ink: var(--on-tone);
}
.trail-sign[data-kind="chest"] {
  --sig: var(--c-gold);
  --sig-ink: var(--on-gold);
}
.trail-sign__badge {
  flex: none;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--sk-gloss), var(--sig);
  color: var(--sig-ink);
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  box-shadow: 0 2px 0 color-mix(in srgb, var(--sig) 70%, var(--ink));
}
.trail-sign__title {
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--ink);
  white-space: nowrap;
}
.trail-sign__hint {
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

/* 每一步：左槽（压线） + 卡片 + 右侧状态 */
.trail-step {
  position: relative;
  z-index: 1;
  display: flex;
  min-width: 0;
}
.trail-step[data-tone="blue"] {
  --tone: var(--c-blue);
  --tone-deep: var(--c-blue-deep);
}
.trail-step[data-tone="orange"] {
  --tone: var(--c-orange);
  --tone-deep: var(--c-orange-deep);
}
.trail-step[data-tone="green"] {
  --tone: var(--c-green);
  --tone-deep: var(--c-green-deep);
}
.trail-step[data-tone="pink"] {
  --tone: var(--c-pink);
  --tone-deep: var(--c-pink-deep);
}
.trail-step[data-tone="purple"] {
  --tone: var(--c-purple);
  --tone-deep: var(--c-purple-deep);
}
.trail-step[data-tone="teal"] {
  --tone: var(--c-teal);
  --tone-deep: var(--c-teal-deep);
}
.trail-step[data-tone="gold"] {
  --tone: var(--c-gold);
  --tone-deep: var(--c-gold-deep);
}

.lll-btn.trail-node {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 6px 0 0;
  border: none;
  background: transparent;
  color: inherit;
  text-align: left;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: transform var(--dur-fast) var(--ease-out);
}
.lll-btn.trail-node:active {
  transform: scale(var(--sk-press-scale));
}
.trail-slot {
  flex: none;
  width: 72px;
  height: 72px;
  display: grid;
  place-items: center;
}
.trail-dot {
  position: relative;
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  border-radius: 50%;
  font-size: 24px;
  background: var(--sk-gloss), var(--adv-panel);
  color: var(--ink-soft);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--adv-panel-edge),
    var(--shadow-soft);
}

/* 走过的关：小彩圆 + 对勾 */
.is-done .trail-dot {
  background: var(--sk-gloss), var(--tone);
  color: var(--on-tone);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--tone-deep),
    var(--shadow-soft);
}
.trail-check {
  position: absolute;
  right: -3px;
  bottom: -3px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--ok);
  color: var(--on-tone);
  box-shadow: 0 0 0 2px var(--adv-panel);
}
.trail-check :deep(svg) {
  width: 12px;
  height: 12px;
}

/* 当前关：大圆 + 呼吸光环 */
.is-current .trail-dot {
  width: 68px;
  height: 68px;
  font-size: 34px;
  background: var(--sk-gloss), var(--tone);
  color: var(--on-tone);
  box-shadow:
    0 var(--sk-depth) 0 var(--tone-deep),
    var(--sk-shadow);
}
.is-current.is-chest .trail-dot {
  background: var(--sk-gloss), var(--grad-gold);
  color: var(--on-gold);
}
.trail-ping {
  position: absolute;
  inset: -7px;
  border-radius: 50%;
  border: 3px solid color-mix(in srgb, var(--tone) 55%, transparent);
  animation: trail-ping 1.8s var(--ease-out) infinite;
  pointer-events: none;
}
@keyframes trail-ping {
  0% {
    transform: scale(0.9);
    opacity: 0.85;
  }
  70% {
    transform: scale(1.16);
    opacity: 0;
  }
  100% {
    transform: scale(1.16);
    opacity: 0;
  }
}

/* 下一关剪影：虚线壳，不给点、不露玩法名 */
.trail-dot--ghost {
  width: 56px;
  height: 56px;
  font-size: 24px;
  background: color-mix(in srgb, var(--path-face-locked) 50%, transparent);
  color: var(--ink-faint);
  border: 3px dashed color-mix(in srgb, var(--ink-faint) 55%, transparent);
  box-shadow: none;
}
.trail-step--ghost[data-tone="gold"] .trail-dot--ghost {
  background: color-mix(in srgb, var(--c-gold) 20%, transparent);
  border-color: color-mix(in srgb, var(--gold) 45%, transparent);
  color: var(--gold);
}
.trail-q {
  font-size: 26px;
  font-weight: var(--fw-strong);
  line-height: 1;
}

/* 节点右侧的卡片 */
.trail-card {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 14px;
  border-radius: 18px;
  border: 2px solid color-mix(in srgb, var(--adv-panel-edge) 60%, transparent);
  background: var(--sk-gloss), var(--adv-panel);
  box-shadow: 0 2px 0 var(--adv-panel-edge);
  transition: border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out);
}
.is-done .trail-card {
  background: color-mix(in srgb, var(--adv-panel) 78%, transparent);
  box-shadow: 0 2px 0 color-mix(in srgb, var(--adv-panel-edge) 55%, transparent);
}
.is-current .trail-card {
  padding: 14px 16px;
  border-color: var(--tone);
  background: var(--sk-gloss), color-mix(in srgb, var(--tone) 12%, var(--adv-panel));
  box-shadow:
    0 var(--sk-depth-sm) 0 color-mix(in srgb, var(--tone) 55%, transparent),
    var(--sk-shadow);
}
.is-current.is-chest .trail-card {
  border-color: var(--gold);
  background: var(--sk-gloss), var(--adv-panel);
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--c-gold-deep),
    var(--sk-shadow);
}
.trail-card--ghost {
  background: color-mix(in srgb, var(--adv-panel) 50%, transparent);
  border: 2px dashed color-mix(in srgb, var(--ink-faint) 45%, transparent);
  box-shadow: none;
}
.trail-kicker {
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
}
.is-current .trail-kicker {
  color: var(--tone-deep);
  font-weight: var(--fw-strong);
}
.is-current.is-chest .trail-kicker {
  color: var(--gold);
}
.trail-name {
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.is-current .trail-name {
  white-space: normal;
  overflow-wrap: anywhere;
}
.is-done .trail-name {
  color: var(--ink-soft);
}
.trail-card--ghost .trail-kicker,
.trail-card--ghost .trail-name,
.trail-card--ghost .trail-sub {
  color: var(--ink-faint);
}
.trail-sub {
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
}
.trail-stars {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-top: 1px;
}
.trail-star {
  width: 14px;
  height: 14px;
  color: var(--star-dim);
}
.trail-star.star-fill {
  color: var(--star-gold);
  fill: var(--star-gold);
}

/* 当前关右侧的「开始」药丸 */
.trail-go {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 8px 12px;
  border-radius: var(--radius-pill);
  background: var(--sk-gloss), var(--tone);
  color: var(--on-tone);
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  white-space: nowrap;
  box-shadow: 0 var(--sk-depth-sm) 0 var(--tone-deep);
}
.is-chest .trail-go {
  background: var(--sk-gloss), var(--grad-gold);
  color: var(--on-gold);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--c-gold-deep);
}
.trail-go-arrow {
  font-size: var(--fs-body);
  line-height: 1;
}
.trail-state {
  display: none;
  flex: none;
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
  white-space: nowrap;
}

/* 雾里的关数提示 / 通关结尾 */
.trail-more,
.trail-end {
  margin: 0 0 0 72px;
  align-self: flex-start;
  padding: 8px 14px;
  border-radius: var(--radius-pill);
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
  background: color-mix(in srgb, var(--adv-panel) 70%, transparent);
  border: 2px dashed color-mix(in srgb, var(--ink-faint) 38%, transparent);
}
.trail-more b {
  color: var(--brand);
  font-weight: var(--fw-strong);
}
.trail-end {
  color: var(--gold);
  font-weight: var(--fw-strong);
  background: var(--sk-gloss), color-mix(in srgb, var(--c-gold) 24%, var(--adv-panel));
  border: 2px solid color-mix(in srgb, var(--gold) 40%, transparent);
}

/* 新铺开的一格：弹性展开 */
.is-fresh .trail-dot {
  animation: trail-unfold 0.55s var(--ease-pop) both;
}
.is-fresh .trail-card {
  animation: trail-unfold-card 0.45s var(--ease-out) both;
}
@keyframes trail-unfold {
  from {
    transform: scale(0.3);
    opacity: 0;
  }
  to {
    transform: scale(1);
    opacity: 1;
  }
}
@keyframes trail-unfold-card {
  from {
    transform: translateY(8px);
    opacity: 0;
  }
  to {
    transform: none;
    opacity: 1;
  }
}

/* 宝箱锁定提示条 */
.lll-chest-hint {
  margin: 0 auto;
  max-width: 420px;
  text-align: center;
  font-size: var(--fs-body);
  font-weight: var(--fw-mid);
  color: var(--on-gold);
  background: var(--grad-gold);
  border-radius: var(--radius-pill);
  padding: 10px 20px;
  box-shadow: var(--shadow-chip);
}
.hint-pop-leave-active {
  transition: opacity var(--dur-base) ease, transform var(--dur-base) ease;
}
.hint-pop-leave-to {
  opacity: 0;
  transform: translateY(-6px);
}

/* 平板/桌面：卡片更舒展，走过节点显示「再玩一次」 */
@media (min-width: 600px) {
  .lll-inner {
    gap: var(--gap-m);
    padding-bottom: max(var(--gap-m), env(safe-area-inset-bottom));
  }
  .trail {
    max-width: 720px;
  }
  .trail-state {
    display: inline-flex;
  }
  .trail-card {
    padding: 12px 16px;
  }
  .is-current .trail-card {
    padding: 16px 20px;
  }
  .trail-name {
    font-size: var(--fs-title);
  }
}

@media (min-width: 768px) and (orientation: landscape) {
  .lll-inner {
    max-width: 1080px;
    /* 左右各留出乐乐鸟 dock 的宽度（固定左下角，宽约 88px），两侧对称保持居中 */
    padding-left: calc(var(--pad-x) + env(safe-area-inset-left) + 68px);
    padding-right: calc(var(--pad-x) + env(safe-area-inset-right) + 68px);
  }
  .trail {
    max-width: 760px;
  }
}

/* 手机横屏（矮屏）：压缩节点与间距，让当前关尽量留在首屏 */
@media (max-height: 480px) {
  .lll-inner {
    gap: var(--gap-xs);
    padding-top: var(--gap-xs);
  }
  .lll-adv {
    min-height: 52px;
    padding: 8px 12px;
  }
  .lll-bar {
    height: 6px;
  }
  .trail {
    gap: 8px;
  }
  .trail::before {
    left: 28px;
  }
  .trail-sign {
    margin-left: 14px;
  }
  .trail-slot {
    width: 56px;
    height: 56px;
  }
  .trail-dot {
    width: 40px;
    height: 40px;
    font-size: 20px;
  }
  .is-current .trail-dot {
    width: 54px;
    height: 54px;
    font-size: 28px;
  }
  .trail-dot--ghost {
    width: 46px;
    height: 46px;
  }
  .trail-card,
  .is-current .trail-card {
    padding: 8px 12px;
  }
  .trail-more,
  .trail-end {
    margin-left: 56px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .trail-ping {
    animation: none;
    display: none;
  }
  .is-fresh .trail-dot,
  .is-fresh .trail-card {
    animation: none;
  }
}
</style>
