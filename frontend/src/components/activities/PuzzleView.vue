<script setup lang="ts">
/**
 * 拼图拼一拼（puzzle）—— 游戏关②：建造系玩法。
 *
 * 玩法：这一课童谣的封面被切成 6 块扣在相框上。听到一个词，就把托盘里
 * **发亮的那一块**拖到相框里**发亮的那一格** —— 咔哒吸住、读一遍词、图多露一块。
 * 六块拼完，整幅图出现，撒花。
 *
 * 为什么是"拖"而不是"点"：孩子一周里已经点了太多下（学单词/听音选图/翻牌/连一连
 * 全是点选），换一种**手部动作**才是真正的新鲜感 —— 这是这批游戏关的设计前提。
 *
 * 难度兜底（5 岁手指精度）：
 *  · 只有目标块发亮、只有目标格接得住，拖到别处只是弹回，**不算错、不扣星**；
 *  · 直接点一下发亮的块也能放进去（拖不动/手抖的孩子不至于卡死）；
 *  · 拖进错的格子才算一次错（按连一连的口径：0 次 3 星 / ≤2 次 2 星）。
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { Puzzle, Volume2 } from "@lucide/vue";
import { asset, revAsset } from "../../data/lessons";
import type { Lesson, Word } from "../../data/lessons";
import { speak } from "../../services/speech";
import { celebrate, sfxMatch, sfxWrong } from "../../services/effects";
import { useProgressStore } from "../../stores/progress";
import { usePuzzleSession, type PuzzlePiece } from "../../composables/usePuzzleSession";
import SpeakWave from "../ui/SpeakWave.vue";
import StageHead from "./StageHead.vue";

const props = defineProps<{ lesson: Lesson; words: Word[] }>();
const emit = defineEmits(["done", "progress", "total"]);

const progress = useProgressStore();

/** 拼图底图 = 本课歌谣封面（lessonReadyForChest 之外由 activityKeys 保证：song.pending 的课不出这一关） */
const cover = computed(() => revAsset(asset(`/lessons/${props.lesson.id}/song.jpg`)));

const speaking = ref(false);
const dragCell = ref<number | null>(null);
const dragPos = ref({ x: 0, y: 0 });
const overSlot = ref<number | null>(null);

const session = usePuzzleSession(
  () => props.words,
  {
    onPlace: (p) => {
      sfxMatch();
      progress.recordWord(p.word.lessonId, p.word.id, { correct: 1 });
      void speak(p.word.en, { lessonId: p.word.lessonId, wordId: p.word.id });
    },
    onMiss: () => {
      sfxWrong();
    },
    onComplete: () => {
      celebrate();
      emit("done", session.stars.value);
    },
  }
);

const { layout, placed, total, doneCount, targetCell, stars, percent, place } = session;

watch(total, () => emit("total", total.value), { immediate: true });
watch(percent, (p) => emit("progress", p), { immediate: true });

/** 当前要拼的词（发亮那一块的词）—— 顶部读它 */
const targetPiece = computed<PuzzlePiece | null>(
  () => layout.value.pieces.find((p) => p.cell === targetCell.value) ?? null
);

/** 头部进度：已拼 / 总数 */
const progressText = computed(() => `${doneCount.value} / ${total.value}`);

/** 某一格的图块样式：把整张封面按 grid 切开取对应区（sprite 方式，零额外素材） */
function cellStyle(cell: number) {
  const { cols, rows } = layout.value;
  const col = cell % cols;
  const row = Math.floor(cell / cols);
  const x = cols > 1 ? (col / (cols - 1)) * 100 : 0;
  const y = rows > 1 ? (row / (rows - 1)) * 100 : 0;
  return {
    backgroundImage: cover.value ? `url(${cover.value})` : "none",
    backgroundSize: `${cols * 100}% ${rows * 100}%`,
    backgroundPosition: `${x}% ${y}%`,
  };
}

async function playTarget() {
  const w = targetPiece.value?.word;
  if (!w) return;
  speaking.value = true;
  try {
    await speak(w.en, { lessonId: w.lessonId, wordId: w.id });
  } finally {
    speaking.value = false;
  }
}

/* ---------- 拖拽（参照 OrderView 的 window 捕获阶段跟踪） ----------
 * 不用 setPointerCapture：触摸指针的捕获在部分环境不可靠，手指拖出块后收不到 up，
 * 状态会卡死、下一次点按被当成"还有手指在按"。 */
const DRAG_THRESHOLD = 10;
let grabPointerId: number | null = null;
let grabCell: number | null = null;
let startX = 0;
let startY = 0;
let moved = false;

function slotCellAt(x: number, y: number): number | null {
  if (typeof document.elementFromPoint !== "function") return null;
  const el = document.elementFromPoint(x, y);
  const slot = el?.closest("[data-cell]") as HTMLElement | null;
  if (!slot) return null;
  const v = Number(slot.dataset.cell);
  return Number.isFinite(v) ? v : null;
}

function bind() {
  window.addEventListener("pointermove", onMove, true);
  window.addEventListener("pointerup", onUp, true);
  window.addEventListener("pointercancel", onCancel, true);
}
function unbind() {
  window.removeEventListener("pointermove", onMove, true);
  window.removeEventListener("pointerup", onUp, true);
  window.removeEventListener("pointercancel", onCancel, true);
}

function endGrab() {
  unbind();
  grabPointerId = null;
  grabCell = null;
  moved = false;
  dragCell.value = null;
  overSlot.value = null;
}

function onDown(e: PointerEvent, piece: PuzzlePiece) {
  if (placed.value.has(piece.cell)) return;
  if (grabPointerId !== null) return; // 已有手指按着：多指/手掌误触不算新手势
  grabPointerId = e.pointerId ?? 0;
  grabCell = piece.cell;
  startX = e.clientX;
  startY = e.clientY;
  moved = false;
  bind();
}

function onMove(e: PointerEvent) {
  if (grabPointerId !== (e.pointerId ?? 0) || grabCell === null) return;
  if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) > DRAG_THRESHOLD) {
    moved = true;
    dragCell.value = grabCell;
  }
  if (!moved) return;
  dragPos.value = { x: e.clientX, y: e.clientY - 40 };
  const c = slotCellAt(e.clientX, e.clientY);
  overSlot.value = c;
}

function onUp(e: PointerEvent) {
  if (grabPointerId !== (e.pointerId ?? 0)) return;
  const cell = grabCell;
  const wasDrag = moved;
  const droppedOn = wasDrag ? slotCellAt(e.clientX, e.clientY) : null;
  endGrab();
  if (cell === null) return;
  // 点一下（没拖）也能放：手抖/拖不动的孩子有兜底
  if (!wasDrag) {
    attemptPlace(cell);
    return;
  }
  // 拖进某个格子才算尝试；拖到空白处只是弹回，不计错、不扣星。
  // 注意要同时传"落在哪格"和"手上这块属于哪格"：拖进错格子必须算错。
  if (droppedOn !== null) attemptPlace(cell, droppedOn);
}

function onCancel(e: PointerEvent) {
  if (grabPointerId !== (e.pointerId ?? 0)) return;
  endGrab();
}

function attemptPlace(cell: number, dropAt: number = cell) {
  place(cell, dropAt);
}

onBeforeUnmount(() => {
  endGrab();
});
</script>

<template>
  <div class="puzzle view">
    <StageHead class="pz-head" :text="progressText" tag="拼一拼" :icon="Puzzle" />

    <div class="pz-prompt">
      <button class="pz-say" aria-label="再听一遍" title="再听一遍" @click="playTarget">
        <Volume2 class="k-ico" />
        <SpeakWave v-if="speaking" size="sm" />
      </button>
      <div class="pz-word">
        <span class="pz-emoji">{{ targetPiece?.word.emoji }}</span>
        <span class="pz-en">{{ targetPiece?.word.en }}</span>
        <span class="pz-zh">{{ targetPiece?.word.zh }}</span>
      </div>
      <span class="pz-stars" :aria-label="`${stars} 星`">{{ "⭐".repeat(stars) }}</span>
    </div>

    <!-- 相框：拼图底板。空格是"洞"，落位后显示对应图块 -->
    <div class="pz-stage view-body">
      <div class="pz-board" :style="{ gridTemplateColumns: `repeat(${layout.cols}, 1fr)` }">
        <div
          v-for="cell in total"
          :key="cell - 1"
          class="pz-slot"
          :class="{
            filled: placed.has(cell - 1),
            target: cell - 1 === targetCell,
            hot: overSlot === cell - 1 && cell - 1 === targetCell
          }"
          :data-cell="cell - 1"
          :style="placed.has(cell - 1) ? cellStyle(cell - 1) : undefined"
        ></div>
      </div>
    </div>

    <!-- 托盘：洗过牌，避免"从左往右依次拖"白拿。
         不用"按列等分宽度"的网格 —— 横屏下每块会被拉成 260×195，两行就把屏幕顶爆；
         改成定高缩略块 + 换行：高度只跟一个 --pz-piece-h 走，竖屏自然 3 个一行、横屏 6 个一行。 -->
    <div class="pz-tray">
      <button
        v-for="p in layout.pieces"
        :key="p.word.id"
        class="pz-piece"
        :class="{ isNext: p.cell === targetCell, gone: placed.has(p.cell) }"
        :style="cellStyle(p.cell)"
        :aria-label="p.word.en"
        :data-haptic="p.cell === targetCell ? true : undefined"
        @pointerdown="onDown($event, p)"
      ></button>
    </div>

    <!-- 拖动中的跟手影子（跟随手指，略高于指腹，不被手指挡住） -->
    <div
      v-if="dragCell !== null"
      class="pz-ghost"
      :style="{ ...cellStyle(dragCell), left: `${dragPos.x}px`, top: `${dragPos.y}px` }"
      aria-hidden="true"
    ></div>
  </div>
</template>

<style scoped>
.puzzle {
  align-items: center;
}
.pz-head {
  margin-bottom: var(--gap-s);
}

/* —— 题面行：喇叭 + 当前词 + 星 —— */
.pz-prompt {
  display: flex;
  align-items: center;
  gap: var(--gap-m);
  width: 100%;
  flex: none;
  color: var(--pz-ink);
}
.pz-say {
  width: clamp(44px, min(9vh, 9vw), 72px);
  height: clamp(44px, min(9vh, 9vw), 72px);
  flex: none;
  border-radius: 50%;
  background: var(--blue);
  color: var(--on-tone);
  box-shadow: 0 var(--press) 0 var(--blue-dark);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: clamp(18px, min(3.4vh, 3vw), 28px);
}
.pz-say:active {
  transform: translateY(calc(var(--press) - 1px));
  box-shadow: 0 1px 0 var(--blue-dark);
}
.pz-word {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: var(--gap-s);
}
.pz-emoji {
  font-size: clamp(22px, min(4.4vh, 4vw), 38px);
  line-height: 1;
}
.pz-en {
  font-weight: var(--fw-strong);
  font-size: clamp(17px, min(3.2vh, 2.8vw), 30px);
  letter-spacing: 0.4px;
}
.pz-zh {
  color: var(--ink-soft);
  font-size: var(--fs-small);
}
.pz-stars {
  flex: none;
  font-size: clamp(12px, min(2.2vh, 2vw), 18px);
  letter-spacing: 1px;
}

/* —— 相框底板 ——
 * 舞台占满剩余高度，板子铺满舞台：封面图按 3×2 切开铺进格子，
 * 高度跟着屏幕走（竖屏板子偏方、横屏偏宽），不做等比锁定 ——
 * 锁定比例在"一屏不滚动"的约束下必然和可用高度打架，宁可让卡通封面轻微拉伸。 */
.pz-stage {
  /* flex-basis 0 + min-height 0：底板只能吃"剩下的高度"，永远挤不掉托盘。
   * 用 flex:1（basis auto）时，横屏短高度下底板的 100% 高度会参与内容尺寸计算，
   * 整列撑出屏幕、托盘被顶到可视区外（布局走查 2026-12-09 实测溢出 193px）。 */
  flex: 1 1 0;
  min-height: 0;
  display: grid;
  place-items: center;
  overflow: hidden;
}
.pz-board {
  width: 100%;
  height: 100%;
  min-height: 0;
  display: grid;
  gap: 3px;
  padding: 6px;
  border-radius: var(--radius);
  background: var(--pz-board);
  box-shadow: inset 0 4px 14px rgba(0, 0, 0, 0.12);
}
.pz-slot {
  border-radius: var(--radius-s);
  background-color: var(--pz-hole);
  background-repeat: no-repeat;
  box-shadow: inset 0 3px 8px rgba(0, 0, 0, 0.18);
  transition: box-shadow 0.2s, opacity 0.2s;
}
.pz-slot.filled {
  box-shadow: none;
  animation: pz-drop 0.28s ease-out both;
}
@keyframes pz-drop {
  0% {
    transform: scale(1.12);
    opacity: 0.6;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}
/* 目标格：一圈流动虚线 + 轻呼吸，孩子一眼知道"放这里" */
.pz-slot.target {
  outline: 3px dashed var(--pz-slot);
  outline-offset: -4px;
  animation: pz-breathe 1.6s ease-in-out infinite;
}
.pz-slot.target.hot {
  outline-style: solid;
  box-shadow: 0 0 0 4px var(--pz-slot) inset;
}
@keyframes pz-breathe {
  0%,
  100% {
    opacity: 1;
  }
  50% {
    opacity: 0.72;
  }
}

/* —— 托盘 ——
 * 定高缩略块：高度只有 --pz-piece-h 一个自由度，宽按 4:3 推出来。
 * 这样托盘总高 ≤ 2 行 × --pz-piece-h（含换行间距），横屏短高度也不会把底板挤没；
 * 一行放得下几个由宽度决定（竖屏 3 个、横屏 6 个），顺序不变、不重排已拼走的块。 */
.pz-tray {
  --pz-piece-h: clamp(44px, 11vh, 92px);
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: center;
  gap: 6px;
  width: 100%;
  flex: none;
  padding: 6px;
  border-radius: var(--radius-s);
  background: var(--card-bg);
  box-shadow: var(--shadow-soft);
}
.pz-piece {
  height: var(--pz-piece-h);
  width: calc(var(--pz-piece-h) * 4 / 3);
  flex: none;
  border-radius: 8px;
  background-color: var(--pz-hole);
  background-repeat: no-repeat;
  box-shadow: 0 2px 0 rgba(0, 0, 0, 0.12);
  cursor: grab;
  touch-action: none;
  transition: transform 0.15s, opacity 0.2s, filter 0.2s;
  -webkit-tap-highlight-color: transparent;
}
.pz-piece.isNext {
  filter: drop-shadow(0 0 6px rgba(255, 200, 60, 0.9)) brightness(1.06);
  animation: pz-lift 1.1s ease-in-out infinite;
}
@keyframes pz-lift {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-4px);
  }
}
/* 已拼走的块留在原位但变淡：位置记忆不跳，孩子不用重新找 */
.pz-piece.gone {
  opacity: 0.18;
  pointer-events: none;
  filter: grayscale(1);
}

/* 拖动影子：跟手、略高于指腹 */
.pz-ghost {
  position: fixed;
  z-index: 50;
  width: clamp(56px, 16vmin, 110px);
  aspect-ratio: 4 / 3;
  transform: translate(-50%, -50%) scale(1.12);
  border-radius: 8px;
  background-repeat: no-repeat;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.28);
  pointer-events: none;
  opacity: 0.94;
}

@media (prefers-reduced-motion: reduce) {
  .pz-piece.isNext,
  .pz-slot.target,
  .pz-slot.filled {
    animation: none;
  }
}
</style>
