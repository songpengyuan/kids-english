<script setup lang="ts">
/**
 * 接果子（catch）—— 试点游戏关，首例 l16。
 *
 * 三个试点关里唯一带「下落」的：四个选项各占一条道，慢慢从上往下走，走到头再从顶上
 * 回来（无限循环）。点中正确的那颗 = 接住，飞进底部的篮子；点错的只晃一下、继续走。
 *
 * 为什么不做「漏掉就输」：5 岁孩子的手眼协调还在长，一旦有"漏接"惩罚，注意力会从
 * "听清这个词"转成"赶时间"。所以这里没有倒计时、没有失败，下落只是**让眼睛有事做**，
 * 难度全部留在"听懂是哪个词"上。
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { Apple, ShoppingBasket, Volume2 } from "@lucide/vue";
import { speak } from "../../services/speech";
import { celebrate, sfxCollect, sfxPop, sfxTap, sfxWrong } from "../../services/effects";
import { hapticSuccess } from "../../services/haptics";
import { emitItemAnswered } from "../../domain";
import { useQuizSession } from "../../composables/useQuizSession";
import { useGameFeedback } from "../../composables/useGameFeedback";
import { useAdvanceSoon } from "../../composables/useAdvanceSoon";
import type { Phrase, Word } from "../../data/lessons";
import { actionCue } from "../../utils/actionCue";
import BaseSpeakWave from "../ui/BaseSpeakWave.vue";
import GameHud from "./GameHud.vue";
import BaseButton from "../ui/BaseButton.vue";
import type { ActivityEmits } from "../../types";

const props = defineProps<{ words: Word[]; phrases?: Phrase[] }>();
const emit = defineEmits<ActivityEmits>();

const feedback = useGameFeedback();

/** 四条道：左右位置 / 一圈用时 / 起始错位（负数延迟 = 一进场就已在下落途中）。
 *  延迟按周期均匀错开 0 / 25% / 50% / 75% —— 四颗果子永远各占一段高度，
 *  不会出现"三颗都在屏幕外、只剩一颗在飘"的空场（第一版就踩了这个）。 */
const LANES = [
  { x: 15, dur: 8.0, delay: 0, rest: 18 },
  { x: 38, dur: 8.6, delay: -2.15, rest: 44 },
  { x: 62, dur: 7.6, delay: -3.8, rest: 30 },
  { x: 82, dur: 9.0, delay: -6.75, rest: 58 },
];

const caught = ref<string | null>(null);
const bumped = ref<string | null>(null);
/** 答错教学：金圈标出该接的那一颗，并读一遍（见 onWrong） */
const taught = ref<string | null>(null);
const speaking = ref(false);
const imgFail = ref<Record<string, boolean>>({});
const combo = ref(0);
let disposed = false;

const timers = new Set<number>();
function later(fn: () => void, ms: number) {
  const t = window.setTimeout(() => {
    timers.delete(t);
    if (!disposed) fn();
  }, ms);
  timers.add(t);
}

const session = useQuizSession<Word>(() => props.words, {
  onProgress: (p) => emit("progress", p),
  onCorrect: (w, firstTry) => {
    combo.value += 1;
    feedback.correct("接住啦！", "Nice catch!");
    sfxPop(combo.value);
    sfxCollect();
    hapticSuccess();
    caught.value = w.id;
    // 全屏礼花只给 5 连（2 连太常见）
    if (combo.value >= 5) celebrate();
    emitItemAnswered({
      lessonId: w.lessonId,
      wordId: w.id,
      correct: true,
      firstTry,
      activity: "catch",
      source: "lesson",
    });
    const shownAt = Date.now();
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id }).finally(() => {
      // 读完就走，但孩子一点就立刻翻页
      soon.start(Math.max(0, 980 - (Date.now() - shownAt)));
    });
  },
  onWrong: (picked) => {
    feedback.wrong();
    sfxWrong();
    combo.value = 0;
    emitItemAnswered({
      lessonId: picked.lessonId,
      wordId: picked.id,
      correct: false,
      firstTry: false,
      activity: "catch",
      source: "lesson",
    });
    bumped.value = picked.id;
    later(() => {
      if (bumped.value === picked.id) bumped.value = null;
    }, 560);
    // 答错教学（P0）：金圈标出该接的那一颗并读一遍；翻页仍要孩子自己接对
    const target = q.value?.target;
    if (target) {
      taught.value = target.id;
      void speak(target.en, { lessonId: target.lessonId, wordId: target.id });
    }
  },
  onExplore: (w) => {
    sfxTap();
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
  },
});

const { q, total, wrongPicks, locked, idx } = session;
const caughtWord = computed(() => props.words.find((w) => w.id === caught.value) ?? null);
const cue = computed(() => (caughtWord.value ? actionCue(props.phrases, caughtWord.value.en) : null));

watch(total, () => emit("total", total.value), { immediate: true });

function advance() {
  soon.cancel();
  taught.value = null;
  caught.value = null;
  bumped.value = null;
  const r = session.next();
  if (r.done) emit("done", r.stars);
}

const progressText = computed(() => `${Math.min(idx.value + 1, total.value)} / ${total.value}`);

const soon = useAdvanceSoon(advance);

async function playTarget() {
  const t = q.value?.target;
  if (!t) return;
  speaking.value = true;
  try {
    await speak(t.en, { lessonId: t.lessonId, wordId: t.id });
  } finally {
    speaking.value = false;
  }
}

function replay() {
  void playTarget();
}

/** 当前这道题的四个选项按道排（题号轮换左右，答案不会总在同一条道） */
function laneOf(i: number) {
  return LANES[(i + idx.value) % LANES.length];
}

function onFruit(opt: Word) {
  if (locked.value) return;
  if (wrongPicks.value.has(opt.id)) return;
  if (caught.value) return;
  session.pick(opt);
}

watch(
  () => idx.value,
  () => {
    const t = q.value?.target;
    if (!t) return;
    later(() => void playTarget(), 380);
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  disposed = true;
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  session.cleanup();
});
</script>

<template>
  <div class="catch view view--game">
    <div v-if="q" class="sky">
      <!-- 场景内 HUD：整片天空铺满屏幕 -->
      <div class="sky-hud">
        <GameHud :done="idx" :total="total" label="接果子" @home="emit('home')" />
        <div class="prompt">
          <BaseButton variant="plain" class="big-speaker anim-float" aria-label="再听一遍" title="再听一遍" @click="replay">
            <Volume2 class="k-ico" />
            <BaseSpeakWave v-if="speaking" size="lg" />
          </BaseButton>
          <p class="tip">听一听，接住落下来的小伙伴</p>
          <span v-if="combo >= 2" class="combo" aria-live="polite">连中 {{ combo }} ✨</span>
        </div>
      </div>
      <p v-if="caught" class="action-cue" aria-live="polite">
        {{ cue ? cue.zh : "接住啦！" }}
      </p>

      <!-- 两朵慢慢飘的纸云：横屏天空很宽，果子只有 4 颗时全靠这点动静撑住"天空" -->
      <span class="cloud cloud--a" aria-hidden="true"></span>
      <span class="cloud cloud--b" aria-hidden="true"></span>

      <!-- 下落跑道：只占 HUD 以下、篮子以上的中间区，果子不会从木牌/进度条后面穿过 -->
      <div class="runway">
        <BaseButton variant="plain"
          v-for="(opt, i) in q.options"
          :key="`${opt.id}-${idx}`"
          class="fruit"
          data-haptic
          :class="{ caught: caught === opt.id, bump: bumped === opt.id, 'teach-ring': taught === opt.id }"
          :style="{
            left: `${laneOf(i).x}%`,
            '--dur': `${laneOf(i).dur}s`,
            '--delay': `${laneOf(i).delay}s`,
            '--rest': `${laneOf(i).rest}%`
          }"
          :aria-label="opt.en"
          @click="onFruit(opt)"
        >
          <span class="fruit-pic">
            <span v-if="opt.color" class="dot" :style="{ background: opt.color }"></span>
            <img
              v-else-if="!imgFail[opt.id] && opt.image"
              loading="lazy"
              decoding="async"
              :src="opt.image || undefined"
              :alt="opt.en"
              @error="imgFail[opt.id] = true"
            />
            <span v-else class="ph">{{ opt.emoji }}</span>
          </span>
          <span class="en">{{ opt.en }}</span>
        </BaseButton>
      </div>

      <div class="basket" :class="{ full: Boolean(caught) }" aria-hidden="true">
        <span class="basket-face"><ShoppingBasket class="basket-svg" /></span>
        <span class="basket-tip">接住</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 沉浸式：整片天空当页面 */
.catch {
  gap: 0;
  padding: 0;
}
.sky-hud {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  z-index: 4;
  display: flex;
  flex-direction: column;
  gap: clamp(4px, 1vh, 10px);
  padding:
    calc(env(safe-area-inset-top) + clamp(8px, 1.6vh, 16px))
    calc(env(safe-area-inset-right) + clamp(10px, 2vw, 22px))
    0
    calc(env(safe-area-inset-left) + clamp(10px, 2vw, 22px));
  pointer-events: none;
}
.sky-hud > * {
  pointer-events: auto;
}
.prompt {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(8px, 2vw, 18px);
}
.big-speaker {
  width: clamp(52px, min(11vh, 9vw), 88px);
  height: clamp(52px, min(11vh, 9vw), 88px);
  flex: none;
  border-radius: 50%;
  font-size: clamp(26px, min(6vh, 5vw), 48px);
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  box-shadow: 0 var(--press) 0 var(--brand-dark), var(--sk-shadow);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.big-speaker:active {
  transform: translateY(calc(var(--press) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--brand-dark);
}
/* 提示语：挂在云上的小木牌 */
.tip {
  margin: 0;
  padding: clamp(4px, 0.8vh, 8px) clamp(10px, 1.8vw, 16px);
  border-radius: 999px;
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  color: var(--game-hud-ink);
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow:
    0 2px 0 var(--game-hud-edge),
    0 4px 10px rgba(0, 0, 0, 0.16);
  text-align: center;
}
.combo {
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--sk-gloss), var(--tip-face);
  color: var(--tip-ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-small);
  box-shadow: 0 3px 0 rgba(122, 88, 46, 0.18);
  animation: anim-pop 0.3s ease;
}
.action-cue {
  position: absolute;
  left: 50%;
  bottom: max(72px, calc(env(safe-area-inset-bottom) + 64px));
  transform: translateX(-50%);
  z-index: 6;
  margin: 0;
  max-width: min(320px, 86vw);
  padding: 8px 16px;
  border-radius: 999px;
  background: var(--sk-gloss), var(--tip-face);
  color: var(--tip-ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
  text-align: center;
  box-shadow: 0 4px 0 rgba(122, 88, 46, 0.22);
  pointer-events: none;
  animation: anim-pop 0.3s ease;
}

/* 天空：CSS 为主；纸云 .cloud 在横屏补氛围，不依赖整屏 sky.webp */
.sky {
  --catch-runway-top: clamp(172px, 23vh, 204px);
  --catch-runway-bottom: clamp(110px, 14.5vh, 124px);
  position: relative;
  flex: 1;
  min-height: 0;
  width: 100%;
  border-radius: 0;
  background:
    radial-gradient(circle at 20% 24%, rgba(255, 255, 255, 0.5) 0%, transparent 14%),
    radial-gradient(circle at 78% 18%, rgba(255, 255, 255, 0.4) 0%, transparent 12%),
    radial-gradient(ellipse 100% 40% at 50% 100%, var(--catch-hill) 0%, transparent 55%),
    var(--catch-sky);
  overflow: hidden;
}
/* 果子：一条道一颗，匀速往下；走到底从顶上回来，没有"漏接"这回事 */
/* 纸云：两层奶油白椭圆叠在一起做剪纸质感的云，飘得比果子慢很多 */
.cloud {
  /* CSS 天空后竖屏也需要纸云；动作题里云不能抢果子点击 */
  display: block;
  position: absolute;
  z-index: 0;
  width: clamp(120px, 26vmin, 260px);
  aspect-ratio: 2.4;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.88);
  box-shadow:
    0 8px 16px rgba(90, 120, 150, 0.12),
    inset 0 -6px 10px rgba(190, 215, 235, 0.35);
  pointer-events: none;
  animation: cloud-drift 46s linear infinite;
}
.cloud::before,
.cloud::after {
  content: "";
  position: absolute;
  border-radius: 50%;
  background: inherit;
}
.cloud::before {
  width: 52%;
  aspect-ratio: 1;
  left: 6%;
  top: -46%;
}
.cloud::after {
  width: 38%;
  aspect-ratio: 1;
  right: 12%;
  top: -32%;
}
.cloud--a {
  left: 9%;
  top: 46%;
}
.cloud--b {
  right: 7%;
  top: 26%;
  width: clamp(90px, 18vmin, 190px);
  opacity: 0.8;
  animation-duration: 62s;
  animation-direction: reverse;
}
@keyframes cloud-drift {
  from {
    translate: -4% 0;
  }
  50% {
    translate: 6% 0;
  }
  to {
    translate: -4% 0;
  }
}

/* 跑道：左右/顶部/底部都留安全边界，HUD 与篮子各占自己的带，互不压叠 */
.runway {
  position: absolute;
  top: var(--catch-runway-top);
  bottom: var(--catch-runway-bottom);
  left: max(14px, env(safe-area-inset-left));
  right: max(14px, env(safe-area-inset-right));
  z-index: 1;
  /* 果子从跑道顶外滑入：裁掉跑道外的部分并从边沿淡入/淡出，
     不从 HUD 木牌后面穿出来，也不会被硬边切一半 */
  overflow: hidden;
  -webkit-mask-image: linear-gradient(180deg, transparent 0%, var(--black) 8%, var(--black) 92%, transparent 100%);
  mask-image: linear-gradient(180deg, transparent 0%, var(--black) 8%, var(--black) 92%, transparent 100%);
  pointer-events: none;
}
.runway > * {
  pointer-events: auto;
}
.fruit {
  position: absolute;
  top: -28%;
  transform: translate(-50%, 0);
  width: clamp(68px, min(15vh, 22vmin), 112px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 8px 6px;
  border: 0;
  border-radius: 22px;
  background: var(--catch-card);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.12);
  cursor: pointer;
  animation: fruit-fall var(--dur) linear var(--delay) infinite;
  transition: scale 0.1s ease;
  -webkit-tap-highlight-color: transparent;
}
.fruit:active:not(.caught) {
  scale: 0.92;
}
@keyframes fruit-fall {
  0% {
    top: -28%;
  }
  100% {
    top: 104%;
  }
}
.fruit-pic {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.fruit-pic img {
  width: 86%;
  aspect-ratio: 1;
  object-fit: contain;
  pointer-events: none;
}
.fruit-pic .dot {
  width: 74%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 3px solid var(--pop-rim);
  box-shadow: inset 0 -4px 8px rgba(0, 0, 0, 0.16);
  pointer-events: none;
}
.fruit-pic .ph {
  font-size: var(--fs-emoji-l);
  line-height: 1.1;
}
.fruit .en {
  font-weight: var(--fw-strong);
  font-size: clamp(10px, min(1.7vh, 3.2vw), 15px);
  color: var(--catch-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
  pointer-events: none;
}

/* 接住：停下（保留当前位置）、胀一下、飞向篮子 */
.fruit.caught {
  z-index: 3;
  animation: fruit-caught 0.5s ease-in forwards;
}
@keyframes fruit-caught {
  0% {
    transform: translate(-50%, 0) scale(1);
  }
  30% {
    transform: translate(-50%, 0) scale(1.18);
  }
  100% {
    left: 50%;
    top: 92%;
    transform: translate(-50%, 0) scale(0.36);
    opacity: 0.2;
  }
}

/* 点错：左右晃一下就好，继续往下走（不消失）。
 * 两条动画各管一个属性（transform 管下落、translate 管抖动），可以同时跑；
 * 抖动那条延迟必须是 0 —— 沿用下落的负延迟会让它一秒都不播。 */
.fruit.bump {
  filter: saturate(0.35) brightness(0.96);
  animation-name: fruit-fall, fruit-bump;
  animation-duration: var(--dur), 0.5s;
  animation-timing-function: linear, ease;
  animation-iteration-count: infinite, 1;
  animation-delay: var(--delay), 0s;
}
@keyframes fruit-bump {
  0%,
  100% {
    translate: 0 0;
  }
  25% {
    translate: -6px 0;
  }
  60% {
    translate: 6px 0;
  }
}

.basket {
  position: absolute;
  left: 50%;
  bottom: max(10px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  pointer-events: none;
}
.basket-face {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: clamp(40px, min(8vh, 13vw), 62px);
  height: clamp(40px, min(8vh, 13vw), 62px);
  line-height: 1;
  color: var(--orange-dark);
  filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.18));
}
.basket-svg {
  width: 100%;
  height: 100%;
  stroke-width: 2.2;
}
.basket-tip {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--catch-ink);
  opacity: 0.8;
}
.basket.full .basket-face {
  animation: basket-hop 0.45s ease;
}
@keyframes basket-hop {
  0%,
  100% {
    transform: translateY(0) scale(1);
  }
  40% {
    transform: translateY(-8px) scale(1.14);
  }
}

/* 横屏：顶栏+听音条占掉大半屏高，压缩听音条把高度让给天空；篮子放大一点更好认 */
@media (max-height: 480px) {
  .cloud {
    display: block;
  }
  .tip {
    display: none;
  }
  .big-speaker {
    width: 52px;
    height: 52px;
    font-size: 24px;
  }
  .basket-face {
    width: 44px;
    height: 44px;
  }
}

/* 省电模式：不飘了，四颗果子静止摆成一屏（位置用各自道的 rest 百分比） */
@media (prefers-reduced-motion: reduce) {
  .fruit {
    animation: none;
    top: var(--rest);
    transform: translate(-50%, -50%);
  }

  .fruit.caught {
    animation: none;
    opacity: 0.25;
  }
  .fruit.bump {
    animation: none;
  }
}
</style>