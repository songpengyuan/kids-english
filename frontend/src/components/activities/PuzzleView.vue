<script setup lang="ts">
/**
 * 拼图拼一拼（puzzle）—— 游戏关②：建造系玩法。
 *
 * 玩法（2026-12-10 改版）：**一只动物一题**。听到哪个词，就把那只动物的词图
 * （透明底拼贴贴纸）切成 2×2 的四块，一块块拖回底板；四块到位先停在完整图上
 * 让孩子看一眼（showcase），再换下一只。一局 6 只动物、24 块。
 *
 * 为什么不再用"整张绘本封面切 6 块"：封面是一整幅插画，词和块对不上 ——
 * 听到 penguin，手上那块可能只是天空；拼完孩子也不知道自己拼的是什么。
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
import type { Lesson, Word } from "../../data/lessons";
import { speak, speakText } from "../../services/speech";
import { sfxMatch, sfxWrong } from "../../services/effects";
import { hapticSuccess } from "../../services/haptics";
import { emitItemAnswered } from "../../domain";
import { useGameFeedback } from "../../composables/useGameFeedback";
import { PUZZLE_CELLS, usePuzzleSession, type PuzzlePiece } from "../../composables/usePuzzleSession";
import { actionCue } from "../../utils/actionCue";
import BaseSpeakWave from "../ui/BaseSpeakWave.vue";
import GameHud from "./GameHud.vue";
import BaseButton from "../ui/BaseButton.vue";
import type { ActivityEmits } from "../../types";

const props = defineProps<{ lesson: Lesson; words: Word[] }>();
const emit = defineEmits<ActivityEmits>();

const feedback = useGameFeedback();

const speaking = ref(false);
const dragCell = ref<number | null>(null);
const dragPos = ref({ x: 0, y: 0 });
const overSlot = ref<number | null>(null);
/** 拼完一只的展示时长。有招牌动作句时多留一会儿，把整句读完再换下一只。 */
const SHOWCASE_MS = 1200;
const SHOWCASE_LINE_MS = 4500;
let showcaseTimer: ReturnType<typeof setTimeout> | null = null;

const wobCell = ref<number | null>(null);
let wobTimer: ReturnType<typeof setTimeout> | null = null;

const session = usePuzzleSession(() => props.words, {
  onPlace: () => {
    const combo = feedback.correct("拼上啦！", "Nice piece!");
    sfxMatch(combo);
  },
  onMiss: (piece) => {
    feedback.wrong();
    sfxWrong();
    wobCell.value = piece.cell;
    if (wobTimer) clearTimeout(wobTimer);
    wobTimer = setTimeout(() => {
      wobCell.value = null;
    }, 480);
    // 拼错不念别的词，把这只动物的名字再听一遍
    void playTarget();
  },
  onRound: (w) => {
    feedback.correct("拼好啦！", "You did it!");
    // 一只拼完记一次「听懂这个词」（原先每放一块就记一次，一轮会重复计 4 次）
    emitItemAnswered({
      lessonId: w.lessonId,
      wordId: w.id,
      correct: true,
      firstTry: true,
      activity: "puzzle",
      source: "lesson",
    });
    // 拼完一只：有「I am a seal. I can …」就读这句，让孩子听到招牌动作；没有就只读名字
    const line = actionCue(props.lesson.phrases, w.en);
    // 每只拼完给一次成功触感（整局收尾才放彩带，避免 6 连炸屏）
    hapticSuccess();
    celebrationTick(line ? SHOWCASE_LINE_MS : SHOWCASE_MS);
    if (line) void speakText(line.en);
    else void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
  },
  onComplete: () => {
    // 彩带交给流程层按星级说（本组件只做触感/单只表扬）
    emit("done", session.stars.value);
  },
});

function celebrationTick(ms = SHOWCASE_MS) {
  if (showcaseTimer) clearTimeout(showcaseTimer);
  showcaseTimer = setTimeout(() => {
    showcaseTimer = null;
    session.next();
  }, ms);
}

const { layout, placed, total, targetCell, stars, percent, roundIndex, roundCount, currentWord, showcase } = session;

watch(total, () => emit("total", roundCount.value), { immediate: true });
watch(percent, (p) => emit("progress", p), { immediate: true });

/** 当前要拼的词（展示态 = 刚拼完的那只） */
const word = currentWord;
const cue = computed(() => (showcase.value ? actionCue(props.lesson.phrases, showcase.value.en) : null));

/** 某一格的图块样式：把这只动物的词图按 2×2 切开取对应区（sprite 方式，零额外素材） */
function cellStyle(cell: number) {
  const { cols, rows } = layout.value;
  const img = word.value?.image;
  const col = cell % cols;
  const row = Math.floor(cell / cols);
  const x = cols > 1 ? (col / (cols - 1)) * 100 : 0;
  const y = rows > 1 ? (row / (rows - 1)) * 100 : 0;
  return {
    backgroundImage: img ? `url(${img})` : "none",
    backgroundSize: `${cols * 100}% ${rows * 100}%`,
    backgroundPosition: `${x}% ${y}%`,
  };
}

async function playTarget() {
  const w = word.value;
  if (!w) return;
  speaking.value = true;
  try {
    await speak(w.en, { lessonId: w.lessonId, wordId: w.id });
  } finally {
    speaking.value = false;
  }
}

/* 换题自动读一遍这个词（不用孩子先找喇叭）；首题 immediate */
watch(roundIndex, () => void playTarget(), { immediate: true });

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
  if (showcase.value) return;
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
  session.place(cell, dropAt);
}

onBeforeUnmount(() => {
  endGrab();
  if (showcaseTimer) clearTimeout(showcaseTimer);
  if (wobTimer) clearTimeout(wobTimer);
});
</script>

<template>
  <div class="puzzle view view--game">
    <div class="pz-hud">
      <GameHud :done="roundIndex" :total="roundCount" label="拼一拼" @home="emit('home')" />
      <div class="pz-prompt">
      <BaseButton variant="plain" class="pz-say" aria-label="再听一遍" title="再听一遍" @click="playTarget">
        <BaseSpeakWave v-if="speaking" size="lg" />
        <Volume2 v-else class="k-ico" />
      </BaseButton>
      <div class="pz-word">
        <span class="pz-en">{{ word?.en }}</span>
        <span class="pz-zh">{{ word?.zh }}</span>
      </div>
      <span class="pz-stars" :aria-label="`${stars} 星`">{{ "⭐".repeat(stars) }}</span>
      </div>
    </div>

    <!-- 底板 + 托盘同尺寸上下叠：托盘里每块 = 底板上的一格 -->
    <div class="pz-stage view-body">
      <div class="pz-play">
        <div class="pz-board" :class="{ solved: Boolean(showcase) }">
          <div
            v-for="cell in PUZZLE_CELLS"
            :key="cell - 1"
            class="pz-slot"
            :class="{
              filled: placed.has(cell - 1),
              target: cell - 1 === targetCell,
              hot: overSlot === cell - 1 && cell - 1 === targetCell
            }"
            :data-cell="cell - 1"
            :style="placed.has(cell - 1) || showcase ? cellStyle(cell - 1) : undefined"
          ></div>
          <p v-if="showcase" class="pz-done">
            <span class="pz-done-emoji">{{ showcase.emoji }}</span>
            <span class="pz-done-line">{{ showcase.en }} 拼好啦！</span>
            <span v-if="cue" class="pz-cue">{{ cue.zh }}</span>
          </p>
        </div>

        <!-- 托盘：四块洗过牌，避免"从左往右依次拖"白拿 -->
        <div class="pz-tray" :class="{ hidden: Boolean(showcase) }">
          <BaseButton variant="plain"
            v-for="p in layout.rounds[roundIndex]?.pieces ?? []"
            :key="`${roundIndex}-${p.cell}`"
            class="pz-piece"
            :class="{ isNext: p.cell === targetCell, gone: placed.has(p.cell), wob: wobCell === p.cell }"
            :style="cellStyle(p.cell)"
            :aria-label="p.word.en"
            :data-haptic="p.cell === targetCell ? true : undefined"
            @pointerdown="onDown($event, p)"
          ></BaseButton>
        </div>
      </div>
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
  position: relative;
  align-items: stretch;
  gap: 0;
  padding: 0;
  /* 底板和托盘共用同一个边长：托盘里每一块 = 底板上一格的尺寸，
   * 孩子拿起一块就知道"正好放进那个格子"。竖屏放不下时按高度折半收。 */
  --pz-size: max(150px, min(calc(100vw - 32px), calc((100dvh - 300px) / 2), 340px));
}

/* 手工纸桌面：CSS 暖底 + 轻颗粒，不依赖 desk.webp（整屏图会抢拼图注意力） */
.puzzle::before {
  content: "";
  position: absolute;
  inset: 0;
  background:
    radial-gradient(circle at 12% 18%, rgba(255, 255, 255, 0.35), transparent 22%),
    radial-gradient(circle at 88% 14%, rgba(255, 255, 255, 0.28), transparent 18%),
    radial-gradient(ellipse 40% 30% at 8% 92%, rgba(120, 160, 90, 0.18), transparent 70%),
    radial-gradient(ellipse 35% 28% at 92% 90%, rgba(120, 160, 90, 0.16), transparent 70%),
    var(--puzzle-desk);
  pointer-events: none;
  z-index: 0;
}
/* 沉浸式：题面行 + 底板 + 托盘一起铺满整屏 */
.pz-hud {
  position: relative;
  z-index: 1;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: clamp(4px, 1vh, 10px);
  padding:
    calc(env(safe-area-inset-top) + clamp(8px, 1.6vh, 16px))
    calc(env(safe-area-inset-right) + clamp(10px, 2vw, 22px))
    0
    calc(env(safe-area-inset-left) + clamp(10px, 2vw, 22px));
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
  width: clamp(52px, min(9vh, 9vw), 72px);
  height: clamp(52px, min(9vh, 9vw), 72px);
  flex: none;
  border-radius: 50%;
  background: var(--sk-gloss), var(--blue);
  color: var(--on-tone);
  box-shadow: 0 var(--press) 0 var(--blue-dark), var(--sk-shadow);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: clamp(18px, min(3.4vh, 3vw), 28px);
}
.pz-say:active {
  transform: translateY(calc(var(--press) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--blue-dark);
}
.pz-word {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: var(--gap-s);
}
.pz-en {
  font-weight: var(--fw-strong);
  font-size: clamp(17px, min(3.2vh, 2.8vw), 30px);
  letter-spacing: 0.4px;
}
.pz-zh {
  color: var(--pz-ink);
  opacity: 0.78;
  font-size: var(--fs-small);
}
.pz-stars {
  flex: none;
  font-size: clamp(12px, min(2.2vh, 2vw), 18px);
  letter-spacing: 1px;
}

/* —— 底板 ——
 * 词图是 1:1 的透明贴纸，所以底板也做成正方形：竖屏按宽度撑满，
 * 横屏高度不够时按高度收（见文件末尾的矮屏/横屏覆盖），保证四块不被拉变形。 */
.pz-stage {
  position: relative;
  z-index: 1;
  /* flex-basis 0 + min-height 0：底板只能吃"剩下的高度"，永远挤不掉托盘。 */
  flex: 1 1 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: clamp(8px, 1.4vh, 14px);
  position: relative;
  overflow: hidden;
}
.pz-play {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(10px, 1.6vh, 16px);
  max-height: 100%;
}
.pz-board {
  position: relative;
  width: var(--pz-size);
  max-width: 100%;
  aspect-ratio: 1;
  max-height: 100%;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  grid-template-rows: repeat(2, 1fr);
  gap: 3px;
  padding: 6px;
  border-radius: var(--radius);
  background: var(--pz-board);
  box-shadow: inset 0 4px 14px rgba(0, 0, 0, 0.12);
  transition: box-shadow 0.25s;
}
.pz-board.solved {
  box-shadow: inset 0 4px 14px rgba(0, 0, 0, 0.12), 0 0 0 4px var(--star-gold);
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

/* 拼完这一只的提示条：压在底板下缘，不挡图 */
.pz-done {
  position: absolute;
  z-index: 3;
  left: 50%;
  bottom: 10px;
  transform: translateX(-50%);
  margin: 0;
  padding: 10px 16px;
  border-radius: 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  /* 奶油底不跟暗色主题变，压在动物照片上仍能读清「拼好啦」 */
  background: var(--sk-gloss), var(--tip-face);
  color: var(--tip-ink);
  font-weight: var(--fw-strong);
  box-shadow: 0 4px 0 rgba(122, 88, 46, 0.22);
  animation: pz-done-in 0.35s ease-out both;
  font-size: var(--fs-body);
  white-space: normal;
  text-align: center;
  max-width: min(300px, 84vw);
}
.pz-done-line {
  font-weight: var(--fw-strong);
}
.pz-done-emoji {
  font-size: 1.25em;
}
.pz-cue {
  display: block;
  margin-top: 2px;
  font-weight: var(--fw-strong);
  font-size: var(--fs-small);
}
@keyframes pz-done-in {
  from {
    opacity: 0;
    transform: translate(-50%, 6px);
  }
  to {
    opacity: 1;
    transform: translate(-50%, 0);
  }
}

/* —— 托盘 ——
 * 和底板同尺寸的 2×2：每块 = 底板一格大，拖起来"刚好填满"。
 * 展示态整条淡出，别抢"拼好了"的注意力。 */
.pz-tray {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
  width: var(--pz-size);
  max-width: 100%;
  flex: none;
  padding: 6px;
  border-radius: var(--radius-s);
  background: var(--card-bg);
  box-shadow: var(--shadow-soft);
  transition: opacity 0.2s;
}
.pz-tray.hidden {
  opacity: 0;
  pointer-events: none;
}
.pz-piece {
  width: 100%;
  aspect-ratio: 1;
  min-width: 0;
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
.pz-piece.wob,
.pz-piece.isNext.wob {
  animation: pz-wob 0.45s ease;
}
@keyframes pz-wob {
  0%,
  100% { transform: translateX(0); }
  30% { transform: translateX(-8px) rotate(-3deg); }
  70% { transform: translateX(8px) rotate(3deg); }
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
  aspect-ratio: 1;
  transform: translate(-50%, -50%) scale(1.12);
  border-radius: 8px;
  background-repeat: no-repeat;
  box-shadow: 0 8px 18px rgba(0, 0, 0, 0.28);
  pointer-events: none;
  opacity: 0.94;
}

/* 矮屏横屏：底板上限是高度，按高度收方，否则正方形会被 max-height 压扁 */
@media (max-height: 480px) {
  /* 矮屏：底板和托盘并肩一行，都按高度收方 */
  .pz-play {
    flex-direction: row;
    gap: 14px;
    height: 100%;
    max-height: 340px;
  }
  .pz-board,
  .pz-tray {
    width: auto;
    height: 100%;
    max-height: 100%;
    aspect-ratio: 1;
  }
}
/* iPad 横屏（高度超过 480 但依旧矮于宽度）：同样并肩按高度收 */
@media (min-width: 768px) and (orientation: landscape) {
  .pz-play {
    flex-direction: row;
    gap: 18px;
    height: 100%;
    /* iPad 横屏（约 768 高）用 58dvh 把拼块放大给手指；更高的桌面窗口封顶 460，避免顶出屏幕 */
    max-height: min(58dvh, 460px);
  }
  .pz-board,
  .pz-tray {
    width: auto;
    height: 100%;
    max-height: 100%;
    aspect-ratio: 1;
  }
}

@media (prefers-reduced-motion: reduce) {
  .pz-piece.isNext,
  .pz-slot.target,
  .pz-slot.filled,
  .pz-done {
    animation: none;
  }
}
</style>