<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from "vue";
import { speak } from "../../services/speech";
import { useMascot } from "../../composables/useMascot";
import { useGameFeedback } from "../../composables/useGameFeedback";
import { sfxCorrect, sfxTap, sfxWrong } from "../../services/effects";
import type { Lesson, Word } from "../../data/lessons";
import { orderSentences } from "../../utils/orderSentences";
import GameScene from "./GameScene.vue";
import BaseButton from "../ui/BaseButton.vue";
import type { ActivityEmits } from "../../types";

const props = defineProps<{ lesson: Lesson }>();
const mascot = useMascot();
const feedback = useGameFeedback();
const emit = defineEmits<ActivityEmits>();

/**
 * 题目 = 看图填空（2026-11-05，参考孩子的 The Wheels on the Bus 安静书）：
 * 框架文字印死（I see the ___ / It's a ___），只把本课实义词位置留空，
 * 底部放本课词图卡，孩子点正确的图填进空槽。不再点文字单词块排序。
 */
const items = computed(() => orderSentences(props.lesson));

const idx = ref(0);
const solved = ref(false);
const lock = ref(false);
const wrongCount = ref(0);
/** 刚点错、要抖动一下的那张图卡 id（不锁，可继续点） */
const errKey = ref<string | null>(null);

const total = computed(() => items.value.length);
const cur = computed(() => items.value[idx.value]);

/** 选项：正确答案始终在场 + 从图卡池随机抽 2 张干扰，整体洗牌排布。
 *  为什么不直接 shuffle(池).slice(0,3)：l12 安静书的图卡池有 8 张部件，
 *  裁前 3 会以 5/8 概率把正确答案裁掉——孩子对着「The ___ on the bus go
 *  round and round.」找不到可点的轮子图（2026-11-06 走查实测踩中）。 */
const options = computed<Word[]>(() => {
  const t = cur.value;
  if (!t) return [];
  const distractors = shuffle(t.candidates.filter((w) => w.id !== t.target.id)).slice(0, 2);
  return shuffle([t.target, ...distractors]);
});

/**  Fisher–Yates 洗牌：每次进题随机抽干扰、随机排图卡，避免孩子靠背位置答题 */
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const stars = computed(() => (wrongCount.value === 0 ? 3 : wrongCount.value <= 2 ? 2 : 1));

watch(total, () => emit("total", total.value), { immediate: true });

/** 进题自动朗读完整句（与听音选图同节奏），350ms 延迟避免与上题朗读打架。
 *  句柄必须可清理：重进题先掐上一条，组件卸载时清掉——否则退出玩法后
 *  会在新页面上凭空把下一句读出来（TalkView 同款问题的教训）。 */
let readTimer: number | null = null;
watch(
  idx,
  () => {
    if (readTimer !== null) clearTimeout(readTimer);
    if (!cur.value) return;
    readTimer = window.setTimeout(() => {
      readTimer = null;
      if (cur.value) speak(cur.value.en, { lessonId: props.lesson.id });
    }, 350);
  },
  { immediate: true }
);
onScopeDispose(() => {
  if (readTimer !== null) clearTimeout(readTimer);
  endPress();
});

function playSentence() {
  if (cur.value) speak(cur.value.en, { lessonId: props.lesson.id });
}

function pick(w: Word) {
  if (lock.value || solved.value || !cur.value) return;
  if (w.id === cur.value.target.id) {
    lock.value = true;
    solved.value = true;
    const combo = feedback.correct("拼对啦！", "Well done!");
    sfxCorrect(combo);
    // 整句朗读后乐鸟用英文夸一句（句子级英语输入 + 陪伴反馈；「看答案」路径不夸）
    void speak(cur.value.en, { lessonId: props.lesson.id }).then(() => mascot.cheerEn());
  } else {
    wrongCount.value++;
    errKey.value = w.id;
    feedback.wrong();
    sfxWrong();
    mascot.oopsVoice(); // 乐鸟打气（只鼓励不否定）
    // 点错也念一下孩子点到的词，让他知道自己指的是什么
    void speak(w.en, { lessonId: props.lesson.id, wordId: w.id });
    setTimeout(() => (errKey.value = null), 500);
  }
}

/* ---------- 点选 / 拖动（2026-11-12 重做命中归属） ----------
 * 孩子点卡时手指会晃、会压在卡片边缘、会两只手一起按 —— 旧实现三个坑：
 * 1) 位移只要 >8px 就算拖拽，松手没落进空槽就被整段吞掉；孩子以为没点上，
 *    再点一次常常落到旁边那张 → 表现为「选中的词和点的不一致」；
 * 2) 拖完用 400ms 时间窗压 click，把紧随其后的正常点按也一起吞了；
 * 3) activeWord 是组件级单份，第二根手指（手掌/另一只手）会把判定改到它按的卡。
 * 现在：位移 >12px 才算拖；松手时仍压在自己按下的那张卡上就按点按判定，
 * 晃到别处则静默放弃（绝不判到邻卡）；拖动结果用一次性 click 抑制；
 * 只认第一个按下的指针。键盘 Enter/Space 没有 pointer 事件，仍走 click。
 * 拖动期间在 window 上跟踪 move/up/cancel（不再依赖 setPointerCapture：
 * 触摸指针的捕获在部分环境不可靠，手指拖出卡片后收不到 up，状态会卡死，
 * 下一次点按就被当成"还有手指在按"直接丢弃）。 */
const DRAG_THRESHOLD = 12;
const dragWord = ref<Word | null>(null);
const dragPos = ref({ x: 0, y: 0 });
const dropHot = ref(false);
let pressPointerId: number | null = null;
let pressWord: Word | null = null;
let pressEl: HTMLElement | null = null;
let startX = 0;
let startY = 0;
let moved = false;
/** 一次手势只压掉浏览器紧跟 pointerup 补发的那一次 click（不再用时间窗） */
let swallowClick = false;

function hitTest(x: number, y: number): Element | null {
  if (typeof document.elementFromPoint !== "function") return null;
  return document.elementFromPoint(x, y);
}

/** 手指当前位置下是不是那个空槽（jsdom 没有 elementFromPoint，兜底 false） */
function slotUnder(x: number, y: number): boolean {
  const el = hitTest(x, y);
  return !!el && !!el.closest(".pic-slot");
}

/** 手指当前位置下是哪张图卡（取不到命中测试时返回 null） */
function cardUnder(x: number, y: number): HTMLElement | null {
  const el = hitTest(x, y);
  return el ? ((el.closest(".pic-card") as HTMLElement | null) ?? null) : null;
}

/** 手势期间在 window 上跟踪（捕获阶段）：手指拖出卡片也能收到 move/up */
function bindGestureListeners() {
  window.addEventListener("pointermove", onCardMove, true);
  window.addEventListener("pointerup", onCardUp, true);
  window.addEventListener("pointercancel", onCardCancel, true);
}
function unbindGestureListeners() {
  window.removeEventListener("pointermove", onCardMove, true);
  window.removeEventListener("pointerup", onCardUp, true);
  window.removeEventListener("pointercancel", onCardCancel, true);
}

function endPress() {
  unbindGestureListeners();
  pressPointerId = null;
  pressWord = null;
  pressEl = null;
  startX = 0;
  startY = 0;
  moved = false;
  dragWord.value = null;
  dropHot.value = false;
}

function onCardDown(e: PointerEvent, w: Word) {
  if (lock.value || solved.value) return;
  if (pressPointerId !== null) return; // 已经有一根手指在按：多指/手掌误触不算新选择
  pressPointerId = e.pointerId ?? 0; // jsdom 等环境派发的合成 PointerEvent 没有 pointerId
  pressWord = w;
  pressEl = (e.currentTarget as HTMLElement | null) ?? null;
  startX = e.clientX;
  startY = e.clientY;
  moved = false;
  swallowClick = false;
  bindGestureListeners();
}

function onCardMove(e: PointerEvent) {
  if (pressPointerId !== (e.pointerId ?? 0) || !pressWord) return;
  if (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) > DRAG_THRESHOLD) {
    moved = true;
    dragWord.value = pressWord;
  }
  if (!moved) return;
  dragPos.value = { x: e.clientX, y: e.clientY };
  dropHot.value = slotUnder(e.clientX, e.clientY);
}

function onCardUp(e: PointerEvent) {
  if (pressPointerId !== (e.pointerId ?? 0)) return;
  const w = pressWord;
  const wasDrag = moved;
  const downEl = pressEl;
  const overSlot = wasDrag && slotUnder(e.clientX, e.clientY);
  endPress();
  if (!w) return;
  // 拖完浏览器可能补发一次 click：无论有没有落进空槽都压掉，避免同一次操作判两遍
  swallowClick = true;
  if (wasDrag) {
    if (overSlot) {
      sfxTap();
      pick(w);
    }
    return;
  }
  // 点按：松手时还在自己按下的这张卡上才算数。
  // 取不到命中测试（jsdom / 极端旧环境）时按"仍在原卡"处理，保证点击可用。
  const upEl = cardUnder(e.clientX, e.clientY);
  if (upEl && downEl && upEl !== downEl) return; // 手指晃到了别的卡上：放弃本次，不判邻卡
  sfxTap();
  pick(w);
}

function onCardCancel(e?: PointerEvent) {
  if (e && pressPointerId !== null && (e.pointerId ?? 0) !== pressPointerId) return;
  swallowClick = true; // 取消后浏览器也可能补发 click
  endPress();
}

function onCardClick(w: Word) {
  if (swallowClick) {
    swallowClick = false;
    return;
  }
  if (lock.value || solved.value) return;
  sfxTap();
  pick(w);
}

/** 兜底：孩子卡住时直接把正确图填进去（不计错、不降星），保证能继续 */
function revealAnswer() {
  if (lock.value || solved.value || !cur.value) return;
  lock.value = true;
  solved.value = true;
  sfxCorrect();
  void speak(cur.value.en, { lessonId: props.lesson.id });
}

function nextSentence() {
  emit("progress", Math.round(((idx.value + 1) / total.value) * 100));
  if (idx.value + 1 >= total.value) {
    emit("done", stars.value);
    return;
  }
  idx.value++;
  solved.value = false;
  lock.value = false;
  errKey.value = null;
}

function finishEmpty() {
  emit("progress", 100);
  emit("done", 0);
}
</script>

<template>
  <!-- 整屏纸艺阅读角（2026-12-14）：句子纸贴在软木板上，词图卡摊在地板上，
       答对后空槽里长出图来、整句被念一遍，再按 Next 换下一句。 -->
  <GameScene
    class="order"
    label="拼句子"
    :done="idx"
    :total="total"
    scene="/games/order/desk.webp"
    :hint="solved ? '听一听整句，再点 Next' : '点一下图卡，或把它拖进空槽'"
    flush
    @home="emit('home')"
  >
    <template #bar>
      <BaseButton variant="plain" class="big-speaker anim-float" data-haptic aria-label="再听一遍" title="再听一遍" @click="playSentence">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
          <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
        </svg>
        <span class="bs-label">Listen</span>
      </BaseButton>
    </template>

    <div v-if="cur" class="board" :class="{ solved }">
      <!-- 句子纸：两块和纸胶带钉在软木板上，答对后纸边泛绿、轻晃一下 -->
      <div class="paper" :class="{ ok: solved }">
        <span class="tape tape-l" aria-hidden="true"></span>
        <span class="tape tape-r" aria-hidden="true"></span>

        <div class="sentence">
          <template v-if="cur.segments">
            <template v-for="(seg, i) in cur.segments" :key="i">
              <span v-if="seg.type === 'text'" class="frame">{{ seg.text }}</span>
              <span
                v-else-if="seg.type === 'pic' && seg.word.id === cur.target.id"
                class="pic-slot"
                :class="{ filled: solved, hot: dropHot && !solved }"
              >
                <template v-if="solved">
                  <img :src="seg.word.image!" :alt="seg.word.en" />
                  <span class="slot-word">{{ seg.word.en }}</span>
                </template>
              </span>
              <span v-else-if="seg.type === 'pic'" class="pic-static">
                <img :src="seg.word.image!" :alt="seg.word.en" />
              </span>
              <span v-else class="ono" :class="`ono-${seg.ono.tone}`">
                <span class="ono-emoji">{{ seg.ono.emoji }}</span>
                <span class="ono-text">{{ seg.ono.text }}</span>
              </span>
            </template>
          </template>
          <template v-else>
            <span class="frame">{{ cur.before }}</span>
            <span class="pic-slot" :class="{ filled: solved, hot: dropHot && !solved }">
              <template v-if="solved">
                <img :src="cur.target.image!" :alt="cur.target.en" />
                <span class="slot-word">{{ cur.target.en }}</span>
              </template>
            </span>
            <span class="frame">{{ cur.after }}</span>
          </template>
        </div>

        <BaseButton variant="plain"
          v-if="!solved"
          class="answer-btn"
          :disabled="lock"
          data-haptic
          aria-label="显示正确答案"
          @click="revealAnswer"
        >
          看答案
        </BaseButton>
      </div>

      <!-- 地板上的词图卡：图 + 单词（混合卡），点按或拖进空槽都算作答 -->
      <div v-if="!solved" class="bank">
        <BaseButton variant="plain"
          v-for="(o, i) in options"
          :key="o.id"
          class="pic-card"
          :class="[{ wrong: errKey === o.id }, `tilt-${i % 3}`]"
          data-haptic
          @pointerdown="onCardDown($event, o)"
          @click="onCardClick(o)"
        >
          <span class="card-tape" aria-hidden="true"></span>
          <img :src="o.image!" :alt="o.en" />
          <span class="pic-word">{{ o.en }}</span>
        </BaseButton>
      </div>

      <!-- 拖动中的浮层：跟着手指走，点击穿透（落点判定靠 elementFromPoint） -->
      <div
        v-if="dragWord"
        class="drag-ghost"
        :style="{ left: dragPos.x + 'px', top: dragPos.y + 'px' }"
        aria-hidden="true"
      >
        <img :src="dragWord.image!" alt="" />
      </div>

      <BaseButton variant="plain" v-if="solved" class="next-btn" @click="nextSentence" data-haptic>
        {{ idx + 1 >= total ? "Finish ✓" : "Next →" }}
      </BaseButton>
    </div>

    <!-- 本课没有可填空的图（词表没图）：直接放行，不白屏卡死 -->
    <div v-else class="board">
      <BaseButton variant="plain" class="next-btn" @click="finishEmpty" data-haptic>完成</BaseButton>
    </div>
  </GameScene>
</template>

<style scoped>
/* 舞台铺满：句子纸居中偏上，词图卡在地板区一排 */
.board {
  position: relative;
  flex: 1;
  min-height: 0;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  /* 上下分置：句子纸落在软木板上，词图卡散在地板区 —— 场景的分层才读得出来 */
  justify-content: space-evenly;
  gap: clamp(10px, 2.4vh, 26px);
  /* 底部多留白：整组略微上移，句子纸的胶带正好压在软木板撕边上（"钉在板上"） */
  padding: clamp(6px, 1.4vh, 16px) max(12px, env(safe-area-inset-right))
    clamp(20px, 7vh, 64px) max(12px, env(safe-area-inset-left));
}

/* 答对后词图卡收走、只剩句子纸与 Next：改回居中，免得中间空出一大块 */
.board.solved {
  justify-content: center;
}

/* 顶部大喇叭：场景里的一枚木钮，比旧胶囊按钮更好按 */
.big-speaker {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 56px;
  height: 56px;
  padding: 0 18px;
  border: none;
  border-radius: 999px;
  background: var(--sk-gloss), var(--game-hud-face);
  color: var(--order-ink);
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  box-shadow: 0 4px 0 var(--game-hud-edge);
  cursor: pointer;
}
.big-speaker:active {
  transform: translateY(2px) scale(var(--sk-press-scale));
  box-shadow: 0 2px 0 var(--game-hud-edge);
}
.bs-label {
  letter-spacing: 0.02em;
}

/* 句子纸：奶油纸 + 木边投影 + 两块胶带，像真的钉在软木板上 */
.paper {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: clamp(6px, 1.4vh, 12px);
  width: min(100%, 520px);
  padding: clamp(16px, 3vh, 30px) clamp(18px, 4vw, 38px) clamp(12px, 2.2vh, 20px);
  transform: rotate(-0.6deg);
  background: var(--order-paper);
  border: 2px solid var(--order-line);
  border-radius: 6px;
  box-shadow: 0 8px 0 rgba(122, 88, 46, 0.16), 0 16px 30px rgba(72, 50, 24, 0.14);
  transition: box-shadow 0.25s, border-color 0.25s;
}
.paper.ok {
  border-color: var(--leaf-cool);
  box-shadow: 0 8px 0 rgba(111, 174, 79, 0.26), 0 16px 30px rgba(72, 50, 24, 0.14);
  animation: paper-cheer 0.45s ease-out;
}
@keyframes paper-cheer {
  0% { transform: rotate(-0.6deg) scale(1); }
  40% { transform: rotate(-0.6deg) scale(1.02); }
  100% { transform: rotate(-0.6deg) scale(1); }
}
.tape {
  position: absolute;
  top: -10px;
  width: clamp(48px, 12vw, 74px);
  height: clamp(18px, 4.4vw, 24px);
  background: rgba(233, 205, 150, 0.85);
  box-shadow: 0 1px 2px rgba(90, 64, 30, 0.18);
}
.tape-l { left: 8%; transform: rotate(-6deg); }
.tape-r { right: 8%; transform: rotate(5deg); }

/* 句子本体：框架文字大而居中，中间一个虚线方槽等图 */
.sentence {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: clamp(6px, 1.2vw, 12px);
  max-width: 100%;
}
.frame {
  font-size: clamp(20px, 5.2vw, 38px);
  font-weight: var(--fw-mid);
  line-height: 1.15;
  color: var(--order-ink);
}

.pic-slot {
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  width: clamp(64px, 18vw, 112px);
  height: clamp(64px, 18vw, 112px);
  border: 3px dashed var(--order-line);
  border-radius: 8px;
  background: var(--order-slot);
  transition: border-color 0.15s, background 0.15s, transform 0.15s;
}
/* 拖动经过时的落点高亮：告诉孩子"松手就填这里" */
.pic-slot.hot {
  border-color: var(--leaf-cool);
  background: var(--order-ok);
  transform: scale(1.06);
}
.pic-slot.filled {
  border-style: solid;
  border-color: var(--leaf-cool);
  background: var(--order-ok);
  animation: slot-grow 0.34s cubic-bezier(0.2, 1.5, 0.4, 1);
}
@keyframes slot-grow {
  0% { transform: scale(0.55); }
  70% { transform: scale(1.08); }
  100% { transform: scale(1); }
}
.pic-slot img {
  width: 100%;
  min-height: 0;
  flex: 1;
  object-fit: contain;
  border-radius: var(--radius-s);
}
.slot-word {
  font-size: clamp(10px, 2.8vw, 16px);
  font-weight: var(--fw-strong);
  line-height: 1;
  color: var(--order-ink);
}

/* 句中嵌图（校车）：与图卡同风格的小方图，恒定填充不参与填空 */
.pic-static {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: clamp(52px, 14vw, 88px);
  height: clamp(52px, 14vw, 88px);
  border: 2px solid var(--order-line);
  border-radius: 6px;
  background: rgba(255, 253, 246, 0.9);
  overflow: hidden;
}
.pic-static img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

/* 拟声图形段：彩色词 + 表情图形，不参与填空 */
.ono {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.ono-emoji { font-size: clamp(20px, 5vw, 38px); }
.ono-text {
  font-size: clamp(20px, 5vw, 38px);
  font-weight: var(--fw-strong);
}
.ono-red { color: var(--red); }
.ono-blue { color: var(--c-blue); }
.ono-green { color: var(--c-green); }
.ono-orange { color: var(--c-orange); }
.ono-purple { color: var(--c-purple); }
.ono-gold { color: var(--c-gold); }
.ono-faint { color: rgba(74, 60, 40, 0.6); }

/* 地板上摊开的词图卡：三张一排，轻微歪斜 + 一条胶带 */
.bank {
  display: flex;
  flex-wrap: wrap;
  gap: clamp(10px, 3vw, 22px);
  justify-content: center;
  max-width: 100%;
}
.pic-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  width: clamp(88px, 27vw, 156px);
  height: clamp(96px, 29vw, 168px);
  padding: 6px 6px 4px;
  background: var(--order-card);
  border: 2px solid var(--order-line);
  border-radius: 8px;
  cursor: pointer;
  box-shadow: 0 5px 0 rgba(122, 88, 46, 0.16);
  /* 拖动判定需要 pointermove 不被浏览器拿去滚页面 */
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  transition: transform 0.1s, border-color 0.1s;
}
.tilt-0 { transform: rotate(-2deg); }
.tilt-1 { transform: rotate(1.5deg); }
.tilt-2 { transform: rotate(-1deg); }
.card-tape {
  position: absolute;
  top: -8px;
  left: 50%;
  width: 40%;
  height: 14px;
  transform: translateX(-50%) rotate(-3deg);
  background: rgba(233, 205, 150, 0.8);
  box-shadow: 0 1px 2px rgba(90, 64, 30, 0.16);
}
.pic-card img {
  width: 100%;
  flex: 1;
  min-height: 0;
  object-fit: contain;
  pointer-events: none;
  transition: transform 0.1s;
}
.pic-word {
  font-size: clamp(11px, 3.4vw, 17px);
  font-weight: var(--fw-strong);
  line-height: 1.1;
  color: var(--order-ink);
  pointer-events: none;
  transition: transform 0.1s;
}
/* 按压/点错的反馈只动卡里的图与词，卡片自身（也就是手指命中框）不位移、不缩放：
   孩子压着卡片边缘或在抖动期间再点一下，判定仍落在同一张卡上，
   不会因为 transform 把命中测试挪到相邻卡或间隙（2026-11-12 走查修） */
.pic-card:active img,
.pic-card:active .pic-word {
  transform: scale(0.94);
}
.pic-card.wrong {
  border-color: var(--red);
  background: var(--quiz-bad);
}
.pic-card.wrong img,
.pic-card.wrong .pic-word {
  animation: shake 0.4s;
}

/* 拖动浮层：跟着手指，不拦截命中测试 */
.drag-ghost {
  --gh: 96px;
  position: fixed;
  z-index: 999;
  width: var(--gh);
  height: var(--gh);
  margin: calc(var(--gh) / -2) 0 0 calc(var(--gh) / -2);
  padding: 6px;
  background: var(--sk-gloss), var(--game-hud-face);
  border: 2px solid var(--leaf-cool);
  border-radius: 8px;
  box-shadow: 0 6px 16px rgba(72, 50, 24, 0.3);
  pointer-events: none;
  opacity: 0.94;
}
.drag-ghost img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  25% { transform: translateX(-6px); }
  75% { transform: translateX(6px); }
}

.answer-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 6px 16px;
  border: none;
  border-radius: var(--radius-pill);
  background: rgba(122, 88, 46, 0.1);
  color: rgba(74, 60, 40, 0.72);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  cursor: pointer;
}
.answer-btn:active { transform: scale(0.95); }
.answer-btn:disabled {
  opacity: 0.5;
  cursor: default;
}

.next-btn {
  display: block;
  margin: 0 auto;
  padding: clamp(12px, 2vh, 18px) clamp(32px, 7vw, 56px);
  border: none;
  border-radius: 999px;
  background: var(--sk-gloss), var(--leaf-cool);
  color: var(--on-tone);
  font-weight: var(--fw-strong);
  font-size: clamp(var(--fs-body), 2.4vh, 22px);
  cursor: pointer;
  box-shadow: 0 var(--sk-depth) 0 color-mix(in srgb, var(--leaf-cool) 65%, black), var(--sk-shadow);
}
.next-btn:active {
  transform: translateY(2px) scale(var(--sk-press-scale));
  box-shadow: 0 3px 0 rgba(72, 112, 44, 0.45);
}

/* 宽屏（iPad 竖/横屏、分屏、桌面）：句子纸与词图卡随视口放大，不再是小尺寸居中 */
@media (min-width: 600px) {
  .paper { width: min(92%, 780px); }
  /* 宽屏上句子按宽度长，不按高度缩：平板竖屏（768×1024）曾缩到 24px，纸大字小 */
  .frame, .ono-text { font-size: clamp(24px, 4.4vw, 44px); }
  .ono-emoji { font-size: clamp(28px, 4.8vw, 48px); }
  .pic-slot {
    width: clamp(92px, min(13vw, 12vh), 140px);
    height: clamp(92px, min(13vw, 12vh), 140px);
  }
  .pic-static {
    width: clamp(68px, min(9vw, 8vh), 100px);
    height: clamp(68px, min(9vw, 8vh), 100px);
  }
  .bank { gap: clamp(16px, 2.4vmin, 26px); }
  .pic-card {
    width: clamp(120px, min(16vw, 14vh), 178px);
    height: clamp(132px, min(18vw, 16vh), 196px);
  }
  .pic-word { font-size: clamp(13px, 1.7vh, 18px); }
  .big-speaker { height: 62px; }
  .drag-ghost { --gh: clamp(104px, 11vw, 132px); }
}

/* 手机矮横屏（≤480px 高）：纵向链条压缩，句子纸 + 三张卡要一屏装下 */
@media (max-height: 480px) {
  .board {
    gap: 8px;
    justify-content: flex-start;
    padding: 4px 12px 6px;
  }
  .paper { padding: 8px 16px 6px; gap: 4px; width: min(100%, 620px); }
  .tape { top: -6px; height: 12px; width: 44px; }
  .frame, .ono-text { font-size: 26px; }
  .ono-emoji { font-size: 26px; }
  .pic-slot { width: 54px; height: 54px; border-width: 2px; }
  .slot-word { font-size: var(--fs-small); }
  .pic-static { width: 46px; height: 46px; }
  .answer-btn { padding: 3px 10px; font-size: var(--fs-small); }
  .bank { gap: 10px; }
  .pic-card { width: 96px; height: 104px; padding: 4px 4px 2px; gap: 0; }
  .pic-word { font-size: var(--fs-small); line-height: 1; }
  .card-tape { top: -5px; height: 10px; }
  .next-btn { padding: 8px 26px; font-size: var(--fs-body); }
  .big-speaker { height: 44px; min-width: 44px; padding: 0 14px; font-size: var(--fs-small); }
  .drag-ghost { --gh: 84px; }
}
</style>