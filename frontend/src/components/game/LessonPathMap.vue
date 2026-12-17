<script setup lang="ts">
/**
 * 本课「学习路径」原型（多邻国 ABC 形态）——先只在 l12 上试，其他课继续用
 * LessonLevelList 大卡列表，手感确认后再推广。
 *
 * 和列表版的差别只在形态：数据、状态与跳转口径完全一致——
 *  - 关卡来源仍是 lessonLevels(lesson)，序号本课内 1..N；
 *  - 完成判定仍是 progress[id].completed 含 actKey，星数取该 key 数值；
 *  - 玩法仍全开放（不强制线性锁），末尾宝箱仍要全部玩法完成才开。
 *
 * 视觉（2026-12-02 重做）：
 *  - 一条贯穿的「小圆点路」在节点层之下，走完的部分从底部染成本课主色；
 *  - 节点是圆形糖豆按钮，复用全站 .tone-* 贴纸质感（描边 + 厚度 + 按下塌陷）；
 *    未开始的节点是中性浮雕，玩过的整颗点亮，当前关放大 + 外圈光晕 + 上下浮动；
 *  - 节点左右摆动成一条爬坡的小路，关卡名给浅色 chip，不再怕背景里的山和云吃掉文字。
 */
import { computed, nextTick, onMounted, ref } from "vue";
import { useRouter } from "vue-router";
import type { Lesson } from "../../data/lessons";
import { splitActKey } from "../../data/lessons";
import { lessonLevels, type PathLevel } from "../../data/pathLevels";
import { useProgressStore } from "../../stores/progress";
import { speakZh } from "../../services/speech";
import { hapticTap } from "../../services/haptics";
import BasePathIcon from "../ui/BasePathIcon.vue";
import ChestReward from "../rewards/ChestReward.vue";
import BaseButton from "../ui/BaseButton.vue";

const props = defineProps<{ lesson: Lesson }>();
const router = useRouter();
const progress = useProgressStore();

/** 玩法 → 色调（与 LessonLevelList 的 TONE 一致；挂 .tone-* 上色） */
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
  spinner: "orange"
};
function toneOf(lv: PathLevel): string {
  return TONE[splitActKey(lv.actKey).act] ?? "blue";
}
/** 图标名取裸玩法（复合键 learn:colors 也落到 learn 图标） */
function iconOf(lv: PathLevel): string {
  return splitActKey(lv.actKey).act;
}

interface Node {
  lv: PathLevel;
  done: boolean;
  stars: number;
}

const rec = computed(() => progress.progress[props.lesson.id] as Record<string, unknown> | undefined);
const completed = computed<string[]>(() => (rec.value?.completed as string[] | undefined) ?? []);
const levels = computed(() => lessonLevels(props.lesson));

/** 路径节点（序号 1..N，从起点到终点） */
const nodes = computed<Node[]>(() =>
  levels.value
    .filter((l) => l.actKey !== "chest")
    .map((lv) => {
      const done = completed.value.includes(lv.actKey);
      const raw = rec.value?.[lv.actKey];
      const stars = typeof raw === "number" ? raw : 0;
      return { lv, done, stars };
    })
);

/** 视觉顺序：第 N 关在最上、第 1 关在最下（起点在底部），DOM 顺序即视觉顺序 */
const nodesUp = computed(() => [...nodes.value].reverse());

const currentId = computed(() => nodes.value.find((n) => !n.done)?.lv.id ?? null);
const doneCount = computed(() => nodes.value.filter((n) => n.done).length);
const playCount = computed(() => nodes.value.length);
const pct = computed(() => (playCount.value ? Math.round((doneCount.value / playCount.value) * 100) : 0));

/* ---------- 宝箱终点（解锁口径与列表版一致） ---------- */
const chestDone = computed(() => completed.value.includes("chest"));
const chestOpenable = computed(
  () => !chestDone.value && playCount.value > 0 && doneCount.value === playCount.value
);
const chestOpen = ref(false);
const chestHint = ref("");
let chestHintTimer: number | null = null;

function openNode(n: Node) {
  hapticTap();
  speakZh(n.lv.name);
  void router.push(`/course/${props.lesson.id}/game/quest?step=${n.lv.actKey}`);
}

function onChestRow() {
  if (chestDone.value) {
    speakZh("宝箱已经领取过啦");
    return;
  }
  if (chestOpenable.value) {
    hapticTap();
    chestOpen.value = true;
    return;
  }
  hapticTap();
  speakZh(`先把${playCount.value}个小游戏都完成，就能打开宝箱啦`);
  chestHint.value = `还差 ${playCount.value - doneCount.value} 个玩法就能开宝箱啦`;
  if (chestHintTimer) clearTimeout(chestHintTimer);
  chestHintTimer = window.setTimeout(() => (chestHint.value = ""), 2600);
}
function onChestDone() {
  progress.markChest(props.lesson.id);
  chestOpen.value = false;
}

/* ---------- 定位：进来先把「当前关」滚到视线中间 ---------- */
const rootEl = ref<HTMLElement | null>(null);
function scrollToCurrent(smooth = false) {
  const el = rootEl.value?.querySelector<HTMLElement>(".lp-node.is-current");
  el?.scrollIntoView({ block: "center", behavior: smooth ? "smooth" : "auto" });
}
onMounted(() => {
  void nextTick(() => scrollToCurrent(false));
});

/* ---------- 摆位：左右交替形成一条爬坡的蜿蜒小路 ---------- */
function offsetOf(i: number): number {
  const cycle = [0, -1, 1, -0.6];
  const dir = cycle[i % 4];
  // 起点附近摆动小、越往上越放开，像真的在爬山
  const amp = 34 + Math.min(i, 5) * 5;
  return Math.round(dir * amp);
}
</script>

<template>
  <div class="lp-wrap">
    <div ref="rootEl" class="lp-scroll" role="list" aria-label="本课学习路径">
      <div class="lp-inner">
        <ul class="lp-track">
          <!-- 贯穿的路：小圆点串；走完的部分从底部染成本课主色 -->
          <span class="lp-road" aria-hidden="true">
            <i class="lp-road__fill" :style="{ height: pct + '%' }"></i>
          </span>

          <!-- 终点宝箱：路径顶端 -->
          <li class="lp-chest" role="listitem">
            <BaseButton variant="plain"
              type="button"
              class="lp-chest__btn"
              :class="{ 'is-openable': chestOpenable, 'is-done': chestDone }"
              @click="onChestRow"
              :aria-label="chestDone ? '宝箱已领取' : chestOpenable ? '打开宝箱' : '完成全部玩法解锁宝箱'"
            >
              <span class="lp-chest__ico"><BasePathIcon name="chest" /></span>
              <span class="lp-chest__label">{{ chestDone ? "已领取" : chestOpenable ? "开宝箱！" : "宝箱" }}</span>
            </BaseButton>
          </li>

          <li
            v-for="(n, i) in nodesUp"
            :key="n.lv.id"
            class="lp-node"
            role="listitem"
            :data-tone="toneOf(n.lv)"
            :class="{ 'is-done': n.done, 'is-current': n.lv.id === currentId }"
            :style="{ transform: `translateX(${offsetOf(i)}px)` }"
          >
            <BaseButton variant="plain"
              type="button"
              class="lp-node__btn"
              :class="[`tone-${toneOf(n.lv)}`, { 'is-todo': !(n.done || n.lv.id === currentId) }]"
              @click="openNode(n)"
              :aria-label="`第${n.lv.no}关，${n.lv.name}，${n.done ? '已完成' : '去玩'}`"
            >
              <span class="lp-node__ico"><BasePathIcon :name="iconOf(n.lv)" /></span>
              <span v-if="n.done && n.stars > 0" class="lp-node__stars" aria-hidden="true">★{{ n.stars }}</span>
              <span class="lp-node__no">{{ n.lv.no }}</span>
              <span v-if="n.lv.id === currentId" class="lp-node__cue" aria-hidden="true">▶</span>
            </BaseButton>
            <span class="lp-node__name">{{ n.lv.name }}</span>
          </li>
        </ul>

        <p class="lp-tip">
          已经走过 {{ doneCount }} / {{ playCount }} 关 · 点圆点就能玩
        </p>
      </div>
    </div>

    <!-- 路很长：右下角一个「回到当前」的小把手 -->
    <BaseButton variant="plain" class="lp-anchor" type="button" aria-label="回到当前关卡" @click="scrollToCurrent(true)">
      <span aria-hidden="true">◎</span>
    </BaseButton>

    <p v-if="chestHint" class="lp-toast">{{ chestHint }}</p>

    <ChestReward v-if="chestOpen" @done="onChestDone" />
  </div>
</template>

<style scoped>
.lp-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.lp-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  /* 顶部渐隐：内容滚到主题条下面时不是一刀切，而是淡出 */
  -webkit-mask-image: linear-gradient(to bottom, transparent 0, black 18px, black 100%);
  mask-image: linear-gradient(to bottom, transparent 0, black 18px, black 100%);
}
.lp-scroll::-webkit-scrollbar {
  display: none;
}

.lp-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gap-m);
  padding: var(--gap-s) 0 var(--gap-l);
}

/* ---------- 路 ---------- */
.lp-track {
  position: relative;
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  width: 100%;
}
/* 小圆点串（每 16px 一个点），压在节点下面 */
.lp-road {
  position: absolute;
  top: 54px;
  bottom: 54px;
  left: 50%;
  width: 6px;
  margin-left: -3px;
  border-radius: var(--radius-pill);
  background-image: radial-gradient(circle, currentColor 0 3px, transparent 3.5px);
  background-size: 6px 16px;
  background-repeat: repeat-y;
  color: var(--ink-soft);
  opacity: 0.5;
  pointer-events: none;
}
/* 走完的段落：从底部往上长，主题色实心点 */
.lp-road__fill {
  position: absolute;
  bottom: 0;
  left: 0;
  width: 100%;
  border-radius: inherit;
  background-image: radial-gradient(circle, currentColor 0 3px, transparent 3.5px);
  background-size: 6px 16px;
  background-repeat: repeat-y;
  background-position: bottom;
  color: var(--c-green);
  opacity: 0.9;
  transition: height var(--dur-slow);
}

/* ---------- 节点 ---------- */
.lp-node {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  transition: transform var(--dur-base);
}

.lp-node__btn {
  position: relative;
  appearance: none;
  border: none;
  cursor: pointer;
  width: 68px;
  height: 68px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background-color: var(--card-bg);
  box-shadow: var(--shadow-hard);
  color: var(--ink-soft);
  touch-action: manipulation;
  transition: transform var(--dur-fast), box-shadow var(--dur-base);
}
/* 已点亮 / 当前：吃 .tone-* 变量，做圆形糖豆（描边 + 厚度） */
.lp-node__btn:not(.is-todo) {
  background-color: var(--tone);
  color: var(--on-tone);
  box-shadow: var(--sticker), 0 var(--press) 0 var(--tone-deep);
}
/* 未开始：同色调的低饱和版本——整条路一眼看出"有 9 种不同的游戏"，不是一排灰盘子 */
.lp-node__btn.is-todo {
  background-color: color-mix(in srgb, var(--tone) 26%, var(--card-bg) 74%);
  color: color-mix(in srgb, var(--tone) 72%, var(--on-tone) 28%);
  box-shadow: inset 0 0 0 2px color-mix(in srgb, var(--tone) 26%, transparent);
}
.lp-node__btn.is-todo .lp-node__ico {
  transform: scale(0.9);
}

.lp-node__ico {
  display: grid;
  place-items: center;
  transition: transform var(--dur-base);
}

/* 已玩过：整颗点亮（.tone-* 给颜色与厚度），图标白 */
.lp-node.is-done .lp-node__ico {
  transform: scale(1.02);
}
.lp-node.is-done .lp-node__name {
  color: var(--ink);
}

/* 当前关：放大 + 外圈光晕 + 上下浮动 */
.lp-node.is-current .lp-node__btn {
  width: 78px;
  height: 78px;
  outline: 4px solid color-mix(in srgb, var(--tone) 46%, transparent);
  outline-offset: 6px;
  animation: lp-bob 2.4s ease-in-out infinite;
}
.lp-node.is-current .lp-node__name {
  color: var(--ink);
  font-weight: var(--fw-strong);
  background: var(--card-bg);
  box-shadow: var(--shadow-soft);
  padding: 2px 10px;
  border-radius: var(--radius-pill);
}
@keyframes lp-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-5px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .lp-node.is-current .lp-node__btn {
    animation: none;
  }
}

.lp-node__name {
  font-size: 13px;
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
  max-width: 96px;
  text-align: center;
  line-height: 1.3;
}

/* 序号小徽章：贴在圆点左上 */
.lp-node__no {
  position: absolute;
  top: -3px;
  left: -3px;
  min-width: 22px;
  height: 22px;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  background: var(--card-bg);
  box-shadow: var(--shadow-soft);
  font-size: 11px;
  font-weight: var(--fw-strong);
  color: var(--ink-soft);
  display: grid;
  place-items: center;
}

/* 星数小徽章：贴右下 */
.lp-node__stars {
  position: absolute;
  bottom: -2px;
  right: -6px;
  padding: 1px 6px;
  border-radius: var(--radius-pill);
  background: var(--c-gold);
  color: var(--on-gold);
  font-size: 10px;
  font-weight: var(--fw-strong);
  box-shadow: var(--shadow-soft);
}

/* 当前关指向箭头 */
.lp-node__cue {
  position: absolute;
  top: -8px;
  right: -10px;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--tone);
  color: var(--on-tone);
  font-size: 10px;
  display: grid;
  place-items: center;
  box-shadow: var(--shadow-soft);
}

/* ---------- 终点宝箱 ---------- */
.lp-chest {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.lp-chest__btn {
  appearance: none;
  border: none;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: var(--gap-s);
  background: transparent;
  color: var(--ink-soft);
  touch-action: manipulation;
}
.lp-chest__ico {
  width: 64px;
  height: 64px;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--card-bg);
  box-shadow: var(--shadow-hard);
  opacity: 0.62;
  transition: opacity var(--dur-base), transform var(--dur-base);
}
.lp-chest__btn.is-openable .lp-chest__ico {
  opacity: 1;
  background-color: var(--c-gold);
  color: var(--on-gold);
  box-shadow: var(--sticker), 0 var(--press) 0 var(--c-gold-deep),
    0 0 0 6px color-mix(in srgb, var(--c-gold) 26%, transparent);
  animation: lp-glow 1.8s ease-in-out infinite;
}
.lp-chest__btn.is-done .lp-chest__ico {
  opacity: 0.32;
}
@keyframes lp-glow {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.06);
  }
}
.lp-chest__label {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
}

/* ---------- 回到当前（不参与滚动渐隐） ---------- */
.lp-anchor {
  position: absolute;
  right: var(--gap-s);
  bottom: var(--gap-s);
  appearance: none;
  border: none;
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: var(--card-bg);
  box-shadow: var(--shadow-hard);
  color: var(--ink-soft);
  font-size: 18px;
  display: grid;
  place-items: center;
  cursor: pointer;
}
.lp-anchor:active {
  transform: translateY(2px);
  box-shadow: var(--shadow-soft);
}

/* ---------- 宝箱锁定提示 ---------- */
.lp-toast {
  position: absolute;
  left: 50%;
  bottom: 88px;
  transform: translateX(-50%);
  margin: 0;
  padding: 8px 14px;
  border-radius: var(--radius-pill);
  background: var(--card-bg);
  box-shadow: var(--shadow-hard);
  font-size: var(--fs-small);
  color: var(--ink);
  white-space: nowrap;
}

.lp-tip {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--ink-soft);
  opacity: 0.75;
  text-align: center;
}
</style>
