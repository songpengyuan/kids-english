<script setup lang="ts">
/**
 * 本课关卡世界（#/course/:id 默认 game 视图）。
 *
 * 形态：纵向旅程——按玩法语义分站（热身 → 练一练 → 说一说 → 运动会 → 表演），
 * 每站是一张站台卡，站内关卡卡在大屏（iPad 横屏）自动排成两列；
 * 页面纵向滚动，不再横向滑轨（旧横滑在 iPad 横屏会把每站第 3 张卡裁掉）。
 *
 * 解锁：玩法全开放、完成才点亮；宝箱只认「核心玩法」全部完成才开
 * （戳泡泡 / 拼图 / 试点游戏关是加餐，不进通关口径，见 isBonusActivity）。
 */
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import type { Lesson } from "../../data/lessons";
import { isBonusActivity, splitActKey } from "../../data/lessons";
import { lessonLevels, type PathLevel } from "../../data/pathLevels";
import { useProgressStore } from "../../stores/progress";
import { speakZh } from "../../services/speech";
import { hapticTap } from "../../services/haptics";
import { ADVENTURE_SEQ, ADVENTURE_STEPS } from "../../utils/adventurePack";
import { levelChapters } from "../../utils/levelChapters";
import PathIcon from "../PathIcon.vue";
import ChestReward from "../rewards/ChestReward.vue";
import { Sparkles } from "@lucide/vue";

const props = defineProps<{ lesson: Lesson }>();
const router = useRouter();
const progress = useProgressStore();

interface Row {
  lv: PathLevel;
  done: boolean;
  stars: number;
  /** 加餐关（戳泡泡 / 拼图 / 试点游戏关）：可以玩，但不计入通关与宝箱门槛 */
  bonus: boolean;
}

/** 本课进度条目（可能为 undefined）；actKey 可能是复合键（learn:colors），按索引取值 */
const rec = computed(() => progress.progress[props.lesson.id] as Record<string, unknown> | undefined);
/** 玩过的玩法 key 列表（含 song / chest 等），完成点亮与宝箱判定统一走它 */
const completed = computed<string[]>(() => (rec.value?.completed as string[] | undefined) ?? []);

const levels = computed(() => lessonLevels(props.lesson));

/** 玩法关（排除末尾宝箱）；顺序由 activityKeys → lessonLevels 决定 */
const rows = computed<Row[]>(() =>
  levels.value
    .filter((l) => l.actKey !== "chest")
    .map((lv) => {
      const done = completed.value.includes(lv.actKey);
      const raw = rec.value?.[lv.actKey];
      const stars = typeof raw === "number" ? raw : 0;
      return { lv, done, stars, bonus: isBonusActivity(lv.actKey) };
    })
);

/** 核心玩法（不含加餐）：通关进度与宝箱门槛只看它 */
const coreRows = computed(() => rows.value.filter((r) => !r.bonus));
const coreDone = computed(() => coreRows.value.filter((r) => r.done).length);
const coreTotal = computed(() => coreRows.value.length);
const pct = computed(() => (coreTotal.value ? Math.round((coreDone.value / coreTotal.value) * 100) : 0));

/** 推荐关 = 第一个未完成的核心玩法；全部完成则为 null（把注意力让给宝箱/加餐） */
const currentId = computed(() => coreRows.value.find((r) => !r.done)?.lv.id ?? null);
const currentRow = computed(() => coreRows.value.find((r) => r.lv.id === currentId.value) ?? null);

/** 语义分站：按关卡序列连续切站（站内序号与「第 N 关」同向递增） */
const chapters = computed(() =>
  levelChapters(
    rows.value.map((r) => ({ ...r, actKey: r.lv.actKey })),
    3
  )
);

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
const chestDone = computed(() => completed.value.includes("chest"));
const chestOpenable = computed(
  () => !chestDone.value && coreTotal.value > 0 && coreDone.value === coreTotal.value
);
const chestRemain = computed(() => Math.max(0, coreTotal.value - coreDone.value));
const chestOpen = ref(false);

/** 玩法 → 色调（与 LessonMenu 的 ACT_META 一致；仅用于图标着色，不挂全局 .tone-* 卡面类） */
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

/** 玩法全开放：任意玩法卡都直接进闯关玩法页（useQuest 不做锁校验，落点与旧地图一致） */
function openRow(r: Row) {
  hapticTap();
  speakZh(r.lv.name); // 孩子听到自己去哪（TTS 全局存活，跨路由不断）
  void router.push(`/course/${props.lesson.id}/game/quest?step=${r.lv.actKey}`);
}

function openChest() {
  if (!chestOpenable.value) return;
  hapticTap();
  chestOpen.value = true;
}
function onChestDone() {
  progress.markChest(props.lesson.id);
  chestOpen.value = false;
}
function onLockedChest() {
  speakZh(`先把${coreTotal.value}个核心小游戏都完成，就能打开宝箱啦`);
  // 语音提示可能被音效开关/环境声盖掉：补一条孩子能"看见"的浮动文案（2.6s 自动消失）
  chestHint.value = `还差 ${chestRemain.value} 关就能开宝箱啦`;
  if (chestHintTimer) clearTimeout(chestHintTimer);
  chestHintTimer = window.setTimeout(() => (chestHint.value = ""), 2600);
}
/** 宝箱锁定时的可见提示文案（配合 onLockedChest 的语音，双通道） */
const chestHint = ref("");
let chestHintTimer: number | null = null;

function onChestRow() {
  if (chestDone.value) {
    speakZh("宝箱已经领取过啦");
    return;
  }
  if (chestOpenable.value) openChest();
  else onLockedChest();
}
</script>

<template>
  <div class="lll-scroll" :class="{ 'lll-scroll--play': hasAdventure }" aria-label="本课关卡列表">
    <div class="lll-inner">
      <section class="lll-summary">
        <div class="lll-summary__row">
          <span class="lll-count">已完成 {{ coreDone }} / {{ coreTotal }} 关</span>
          <span class="lll-pct">{{ pct }}%</span>
        </div>
        <div class="lll-bar" aria-hidden="true"><i :style="{ width: pct + '%' }"></i></div>
        <p v-if="currentRow" class="lll-hint">
          先玩「{{ currentRow.lv.name }}」· 往下找到你的下一站
        </p>
        <p v-else-if="coreTotal && !chestDone" class="lll-hint lll-hint--gold">全部完成，去开宝箱！</p>
        <p v-else class="lll-hint">这节课全部完成啦，真棒！</p>
      </section>

      <section v-if="hasAdventure" class="lll-adv-block">
        <button type="button" class="lll-adv" @click="goAdventure">
          <Sparkles class="lll-adv-ico" aria-hidden="true" />
          <span class="lll-adv-text">
            <span class="lll-adv-title">今日冒险 · 4 站</span>
            <span class="lll-adv-sub">认识伙伴 → 找到 → 拍一拍 → 表演</span>
          </span>
          <span class="lll-adv-go">出发 ›</span>
        </button>
        <ol class="lll-steps" aria-label="冒险四步">
          <li v-for="(step, i) in ADVENTURE_STEPS" :key="step.actKey" class="lll-step">
            <span class="lll-step-n">{{ i + 1 }}</span>
            <span class="lll-step-ico"><PathIcon :name="step.actKey" /></span>
            <span class="lll-step-name">{{ step.short }}</span>
          </li>
        </ol>
      </section>

      <div class="lll-stations" aria-label="关卡分站">
        <section
          v-for="(chapter, ci) in chapters"
          :key="`${chapter.kind}-${ci}`"
          class="lll-chapter"
          :class="[`lll-chapter--${chapter.kind}`]"
          role="group"
          :aria-label="`${chapter.title}，${chapter.hint}`"
        >
          <header class="lll-chapter-head">
            <p class="lll-chapter-label">
              <span class="lll-chapter-no" aria-hidden="true">{{ ci + 1 }}</span>
              {{ chapter.title }}
            </p>
            <p class="lll-chapter-hint">{{ chapter.hint }} · {{ chapter.items.length }} 关</p>
          </header>
          <ul class="lll-list">
            <li
              v-for="r in chapter.items"
              :key="r.lv.id"
              class="lll-row"
              role="listitem"
              :class="{
                'is-current': r.lv.id === currentId,
                'is-done': r.done,
                'is-bonus': r.bonus,
                'is-adventure': hasAdventure && (ADVENTURE_SEQ as readonly string[]).includes(r.lv.actKey),
              }"
              :data-tone="rowTone(r.lv)"
            >
              <button
                class="lll-btn"
                type="button"
                @click="openRow(r)"
                :aria-label="`第${r.lv.no}关，${r.lv.name}，${r.done ? '已完成' : '去玩'}`"
              >
                <span class="lll-ico"><PathIcon :name="iconName(r.lv)" /></span>
                <span class="lll-main">
                  <span class="lll-no">
                    第 {{ r.lv.no }} 关<template v-if="r.bonus"> · 加餐</template>
                  </span>
                  <span class="lll-name">{{ r.lv.name }}</span>
                </span>
                <span class="lll-side">
                  <span v-if="r.done" class="st st-done">
                    <span v-if="r.stars > 0">★{{ r.stars }}</span>
                    <span v-else>已完成</span>
                  </span>
                  <span v-else-if="r.lv.id === currentId" class="st st-current">继续</span>
                  <span v-else class="st st-open">去玩</span>
                </span>
              </button>
            </li>
          </ul>
        </section>

        <section class="lll-chapter lll-chapter--chest" role="group" aria-label="奖励站">
          <header class="lll-chapter-head">
            <p class="lll-chapter-label">
              <span class="lll-chapter-no" aria-hidden="true">{{ chapters.length + 1 }}</span>
              奖励站
            </p>
            <p class="lll-chapter-hint">核心玩法全部完成开宝箱</p>
          </header>
          <ul class="lll-list">
            <li
              class="lll-row lll-row--chest"
              role="listitem"
              :class="{ 'is-openable': chestOpenable, 'is-done': chestDone }"
            >
              <button
                class="lll-btn"
                type="button"
                @click="onChestRow"
                :aria-label="chestDone ? '宝箱已领取' : chestOpenable ? '打开宝箱' : '完成全部玩法解锁宝箱'"
              >
                <span class="lll-ico lll-ico--chest"><PathIcon name="chest" /></span>
                <span class="lll-main">
                  <span class="lll-no">奖励关</span>
                  <span class="lll-name">开宝箱</span>
                  <span v-if="!chestDone && !chestOpenable" class="lll-sub">还差 {{ chestRemain }} 关</span>
                </span>
                <span class="lll-side">
                  <span v-if="chestDone" class="st st-done">已领取</span>
                  <span v-else-if="chestOpenable" class="st st-current">开箱</span>
                  <span v-else class="st st-locked"><PathIcon name="lock" /></span>
                </span>
              </button>
            </li>
          </ul>
          <Transition name="hint-pop">
            <p v-if="chestHint" class="lll-chest-hint anim-pop" role="status">{{ chestHint }}</p>
          </Transition>
        </section>
      </div>
    </div>

    <ChestReward v-if="chestOpen" @done="onChestDone" />
  </div>
</template>

<style scoped>
.lll-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
  display: flex;
  flex-direction: column;
}
/* 样板课关卡页：淡草地氛围，别再是纯奶油后台列表 */
.lll-scroll--play {
  background:
    radial-gradient(ellipse 80% 50% at 10% 0%, rgba(126, 192, 168, 0.35), transparent 55%),
    radial-gradient(ellipse 70% 40% at 90% 100%, rgba(255, 224, 138, 0.28), transparent 50%);
}
.lll-inner {
  width: 100%;
  max-width: 1040px;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
  padding:
    var(--gap-s)
    calc(var(--pad-x) + env(safe-area-inset-right))
    max(var(--gap-m), env(safe-area-inset-bottom))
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
  transition: width 0.5s;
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

/* ---------- 短冒险入口：大按钮 + 四步路标 ---------- */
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
.lll-steps {
  list-style: none;
  margin: 0;
  padding: 8px 10px;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  border-radius: 16px;
  background: var(--adv-panel);
  box-shadow:
    inset 0 1px 0 color-mix(in srgb, var(--adv-panel) 90%, white),
    0 var(--sk-depth-sm) 0 var(--adv-panel-edge);
}
.lll-step {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  min-width: 0;
  text-align: center;
}
.lll-step-n {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  font-size: 11px;
  font-weight: var(--fw-strong);
  display: flex;
  align-items: center;
  justify-content: center;
}
.lll-step-ico {
  font-size: 22px;
  line-height: 1;
  color: var(--brand-dark);
}
.lll-step-name {
  font-size: var(--fs-tiny);
  font-weight: var(--fw-strong);
  color: var(--ink-soft);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

/* ---------- 纵向分站：一站一张站台卡，站内关卡卡两列 ---------- */
.lll-stations {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.lll-chapter {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  border-radius: 22px;
  background: var(--sk-gloss), var(--adv-panel);
  box-shadow:
    0 var(--sk-depth) 0 var(--adv-panel-edge),
    var(--sk-shadow);
  border: 2px solid transparent;
}
.lll-chapter--warm {
  background: var(--sk-gloss), var(--station-e);
}
.lll-chapter--practice {
  background: var(--sk-gloss), var(--station-a);
}
.lll-chapter--speak {
  background: var(--sk-gloss), var(--station-b);
}
.lll-chapter--play {
  background: var(--sk-gloss), var(--station-c);
}
.lll-chapter--finale {
  background: var(--sk-gloss), var(--station-d);
}
.lll-chapter--chest {
  background: var(--sk-gloss), var(--station-e);
}
.lll-chapter-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  padding-inline: 4px;
}
.lll-chapter-label {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  color: var(--ink);
}
.lll-chapter-no {
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  box-shadow: 0 2px 0 var(--brand-dark);
}
.lll-chapter-hint {
  margin: 0;
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
  text-align: right;
}
.lll-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 10px;
}
.lll-row {
  min-width: 0;
  display: flex;
}
.lll-btn {
  width: 100%;
  min-height: 72px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  text-align: left;
  border: 2px solid color-mix(in srgb, var(--adv-panel-edge) 55%, transparent);
  border-radius: 18px;
  background: var(--sk-gloss), var(--adv-panel);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--adv-panel-edge);
  color: inherit;
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
  transition: transform var(--dur-fast), border-color var(--dur-fast), background-color var(--dur-fast);
}
.lll-btn:active {
  transform: translateY(2px) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--adv-panel-edge);
}

.lll-row.is-current .lll-btn {
  border-color: var(--brand);
  background: var(--sk-gloss), var(--brand-soft);
  box-shadow: 0 var(--sk-depth-sm) 0 color-mix(in srgb, var(--brand) 45%, transparent), var(--sk-shadow);
}
.lll-row.is-adventure:not(.is-done) .lll-btn {
  border-color: color-mix(in srgb, var(--adv-edge) 55%, var(--line));
}
.lll-row.is-done .lll-btn {
  opacity: 0.92;
}

.lll-ico {
  flex: none;
  width: 56px;
  height: 56px;
  border-radius: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 28px;
  background: var(--line);
  color: var(--row, var(--c-blue));
  box-shadow: inset 0 -2px 0 rgba(0, 0, 0, 0.06);
}
.lll-row[data-tone="blue"] { --row: var(--c-blue); }
.lll-row[data-tone="orange"] { --row: var(--c-orange); }
.lll-row[data-tone="green"] { --row: var(--c-green); }
.lll-row[data-tone="pink"] { --row: var(--c-pink); }
.lll-row[data-tone="purple"] { --row: var(--c-purple); }
.lll-row[data-tone="teal"] { --row: var(--c-teal); }

.lll-row.is-done .lll-ico {
  background: var(--row, var(--c-blue));
  color: var(--white);
}
.lll-row.is-current .lll-ico {
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
}

.lll-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.lll-no {
  font-size: var(--fs-small);
  color: var(--ink-soft);
}
.lll-name {
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.lll-sub {
  font-size: var(--fs-small);
  color: var(--ink-soft);
}
.lll-side {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--gap-xs);
}
.st {
  display: inline-flex;
  align-items: center;
  white-space: nowrap;
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  padding: 4px 10px;
  border-radius: var(--radius-pill);
}
.st-current {
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  font-weight: var(--fw-strong);
}
.st-open {
  background: var(--sk-gloss), var(--brand-soft);
  color: var(--brand);
  font-weight: var(--fw-strong);
}
.st-done {
  color: var(--gold);
  background: var(--line);
  font-weight: var(--fw-strong);
}
.st-locked {
  color: var(--path-lock-ink);
  background: var(--path-face-locked);
}

/* ---------- 宝箱奖励关 ---------- */
.lll-row--chest .lll-ico {
  background: var(--path-face-locked);
  color: var(--path-lock-ink);
}
.lll-row--chest.is-openable .lll-ico {
  background: var(--gold);
  color: var(--on-gold);
}
.lll-row--chest.is-openable .lll-btn {
  border-color: var(--gold);
}
.lll-row--chest.is-done .lll-ico {
  background: var(--line);
  color: var(--gold);
}

/* 宝箱锁定提示条：语音可能听不到/被环境声盖掉，孩子要能"看见"为什么开不了 */
.lll-chest-hint {
  margin: 2px auto 0;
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

/* 平板/桌面：站内关卡卡两列，iPad 横屏一屏能看到整站，不用滑到站内第三张 */
@media (min-width: 600px) {
  .lll-inner {
    gap: var(--gap-m);
  }
  .lll-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .lll-row--chest {
    max-width: 480px;
  }
}

@media (min-width: 768px) and (orientation: landscape) {
  .lll-inner {
    max-width: 1080px;
    /* 左右各留出乐乐鸟 dock 的宽度：常驻吉祥物固定在左下角（宽约 88px），
       不给它让位会压住第一列关卡卡的图标；两侧对称保持内容居中 */
    padding-left: calc(var(--pad-x) + env(safe-area-inset-left) + 68px);
    padding-right: calc(var(--pad-x) + env(safe-area-inset-right) + 68px);
  }
  .lll-chapter {
    padding: 14px 18px;
  }
}
/* iPad 横屏：每站最多 3 关，三列正好一排列齐（两列会剩一张孤卡） */
@media (min-width: 768px) and (orientation: landscape) {
  .lll-list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
  .lll-row--chest {
    grid-column: 1 / -1;
    max-width: 520px;
  }
}

@media (max-height: 480px) {
  .lll-inner {
    gap: var(--gap-xs);
    padding-top: var(--gap-xs);
  }
  .lll-adv {
    min-height: 52px;
    padding: 8px 12px;
  }
  .lll-btn {
    min-height: 56px;
    padding: 8px 10px;
  }
  .lll-ico {
    width: 44px;
    height: 44px;
    font-size: 22px;
    border-radius: 12px;
  }
  .lll-bar {
    height: 6px;
  }
  .lll-chapter {
    padding: 10px;
    gap: 8px;
  }
}
</style>
