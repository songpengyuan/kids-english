<script setup lang="ts">
/**
 * 戳泡泡（pop）—— 游戏关①：破坏系玩法。
 *
 * 与「听音选图」的差别不在题目（同一套听音四选一的会话机），而在**动作反馈**：
 * 答案是漂在池塘里的泡泡，戳对的那一颗「啵」地炸开、碎片四散；
 * 戳错的不消失，只瘪一下变灰再恢复 —— 错误既不惩罚、也不能靠排除法白拿答案。
 *
 * 为什么复用 useQuizSession：出题、错题加赛、星级口径已经过单测与线上验证，
 * 换一层皮就多一个"练同一件事但玩起来完全不同"的关卡（ACTIVITY-VARIANTS 的口径：
 * 新玩法 = 新动作，逻辑层能复用就不重写）。答对后**自动**进下一题，不设"继续"按钮：
 * 戳破即走，节奏比点按钮连贯（5 岁孩子也少一次决策）。
 */
import { onBeforeUnmount, ref, watch } from "vue";
import { Volume2 } from "@lucide/vue";
import { speak } from "../../services/speech";
import { sfxPop, sfxTap, sfxWrong } from "../../services/effects";
import { emitItemAnswered } from "../../domain";
import { useQuizSession } from "../../composables/useQuizSession";
import { useGameFeedback } from "../../composables/useGameFeedback";
import type { Word } from "../../data/lessons";
import BaseSpeakWave from "../ui/BaseSpeakWave.vue";
import GameHud from "./GameHud.vue";
import BaseButton from "../ui/BaseButton.vue";
import type { ActivityEmits } from "../../types";

const props = defineProps<{ words: Word[] }>();
const emit = defineEmits<ActivityEmits>();

const feedback = useGameFeedback();

/**
 * 泡泡位（容器百分比）：固定四个位，按题号轮换映射。
 * 不用随机坐标 —— 随机会重叠、会飘到边缘被裁；轮换保证"答案不总在同一个角"，
 * 又永远在安全区内。
 */
const SLOTS = [
  { x: 26, y: 26, delay: "0s" },
  { x: 74, y: 22, delay: "-0.7s" },
  { x: 30, y: 72, delay: "-1.4s" },
  { x: 76, y: 68, delay: "-2.1s" },
];

const popped = ref<string | null>(null);
const wobId = ref<string | null>(null);
const speaking = ref(false);
const imgFail = ref<Record<string, boolean>>({});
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
    const combo = feedback.correct("戳破啦！", "Pop!");
    sfxPop(combo);
    popped.value = w.id;
    emitItemAnswered({
      lessonId: w.lessonId,
      wordId: w.id,
      correct: true,
      firstTry,
      activity: "pop",
      source: "lesson",
    });
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
    // 破裂动画 0.42s + 余韵：留 820ms 再换题，孩子来得及看清碎片
    later(advance, 820);
  },
  onWrong: (picked) => {
    feedback.wrong();
    sfxWrong();
    emitItemAnswered({
      lessonId: picked.lessonId,
      wordId: picked.id,
      correct: false,
      firstTry: false,
      activity: "pop",
      source: "lesson",
    });
    wobId.value = picked.id;
    later(() => {
      if (wobId.value === picked.id) wobId.value = null;
    }, 620);
    // 点错也读他点的那颗（孩子要知道自己点的是什么），与听音选图一致
    void speak(picked.en, { lessonId: picked.lessonId, wordId: picked.id });
  },
  onExplore: (w) => {
    sfxTap();
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
  },
});

const { q, total, wrongPicks, locked, idx } = session;

watch(total, () => emit("total", total.value), { immediate: true });

/** 破掉一颗 → 收尾当前题并进下一题；最后一题则结算 */
function advance() {
  popped.value = null;
  wobId.value = null;
  const r = session.next();
  if (r.done) emit("done", r.stars);
}

/** 统一读题入口：置 speaking → speak → finally 清（被打断也走 finally） */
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

function onPick(opt: Word) {
  if (locked.value) return;
  if (wrongPicks.value.has(opt.id)) return;
  if (popped.value) return;
  session.pick(opt);
}

/** 泡泡位：按当前题号轮换，答案不固定在同一个角 */
function slotOf(i: number) {
  const s = SLOTS[(i + idx.value) % SLOTS.length];
  return { left: `${s.x}%`, top: `${s.y}%`, animationDelay: s.delay };
}

watch(
  () => idx.value,
  () => {
    const t = q.value?.target;
    if (!t) return;
    later(() => void playTarget(), 350);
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
  <div class="pop view view--game">
    <!-- 场景内 HUD：进度种子 + 玩法木牌压在池塘上，页面顶栏整条让位 -->
    <div class="pop-hud">
      <GameHud :done="idx" :total="total" label="戳泡泡" @home="emit('home')" />
      <div class="pond-row">
        <BaseButton variant="plain" class="big-speaker anim-float" aria-label="再听一遍" title="再听一遍" @click="replay">
          <Volume2 class="k-ico" />
          <BaseSpeakWave v-if="speaking" size="lg" />
        </BaseButton>
        <p class="tip">听一听，戳破对的泡泡</p>
      </div>
    </div>

    <div v-if="q" class="pond view-body">
      <!-- 环境小气泡：池塘空处慢慢往上冒，纯装饰、点不到（答案泡泡才是可点的圆） -->
      <span class="ripples" aria-hidden="true">
        <i v-for="n in 6" :key="n"></i>
      </span>

      <BaseButton variant="plain"
        v-for="(opt, i) in q.options"
        :key="opt.id"
        class="bubble"
        data-haptic
        :class="{
          popped: popped === opt.id,
          wob: wobId === opt.id,
          right: popped === opt.id
        }"
        :style="slotOf(i)"
        :aria-label="opt.en"
        @click="onPick(opt)"
      >
        <span class="pic">
          <!-- 颜色词（l11）：统一用色圆，别用 emoji 水果图，孩子会当成"看图选水果" -->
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
        <span class="ring" aria-hidden="true"></span>
        <span class="shards" aria-hidden="true">
          <i v-for="n in 8" :key="n"></i>
        </span>
      </BaseButton>
    </div>
  </div>
</template>

<style scoped>
/* 整屏池塘：纸艺水面铺满屏幕（固定浅色，不随暗色主题反转 ——
 * 和童谣舞台同一处理，避免"暗色池塘里浮着亮泡泡"的割裂）。 */
.pop {
  position: relative;
  align-items: stretch;
  gap: 0;
  padding: 0;
  background: url("/games/pop/pond.webp") center / cover no-repeat;
  overflow: hidden;
}
/* HUD 独占顶部一条：.pond 在它下面 flex:1，泡泡的百分比坐标因此永远不会
 * 落进 HUD 区域（接果子是绝对定位叠上去，果子会从木牌后面穿过） */
.pop-hud {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: clamp(4px, 1vh, 10px);
  padding:
    max(12px, env(safe-area-inset-top))
    max(16px, env(safe-area-inset-right))
    0
    max(16px, env(safe-area-inset-left));
}
.pond-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--gap-m);
  flex: none;
}
.big-speaker {
  width: clamp(56px, min(13vh, 11vw), 104px);
  height: clamp(56px, min(13vh, 11vw), 104px);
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
/* 提示做成奶油小木牌：浅蓝水面上直接排深色字会糊掉（对比度不够），
 * 与打地鼠/接果子的提示同一形态 */
.tip {
  margin: 0;
  padding: clamp(4px, 0.8vh, 8px) clamp(10px, 2.4vw, 16px);
  border-radius: 999px;
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow: 0 3px 0 var(--game-hud-edge);
  color: var(--game-hud-ink);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  line-height: 1.25;
  text-align: center;
}

.pond {
  position: relative;
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
}

/* 环境气泡：6 颗小的、半透明，从池底慢慢升到水面（只做背景动静，不可点） */
.ripples {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}
.ripples i {
  position: absolute;
  bottom: -12%;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1.5px solid rgba(255, 255, 255, 0.85);
  background: rgba(255, 255, 255, 0.22);
  animation: ripple-rise 14s linear infinite;
}
.ripples i:nth-child(1) {
  left: 12%;
  animation-duration: 15s;
  animation-delay: -1s;
}
.ripples i:nth-child(2) {
  left: 28%;
  width: 6px;
  height: 6px;
  animation-duration: 19s;
  animation-delay: -7s;
}
.ripples i:nth-child(3) {
  left: 46%;
  width: 14px;
  height: 14px;
  animation-duration: 17s;
  animation-delay: -11s;
}
.ripples i:nth-child(4) {
  left: 62%;
  width: 8px;
  height: 8px;
  animation-duration: 21s;
  animation-delay: -4s;
}
.ripples i:nth-child(5) {
  left: 78%;
  animation-duration: 16s;
  animation-delay: -13s;
}
.ripples i:nth-child(6) {
  left: 90%;
  width: 7px;
  height: 7px;
  animation-duration: 23s;
  animation-delay: -9s;
}
@keyframes ripple-rise {
  0% {
    translate: 0 0;
    opacity: 0;
  }
  12% {
    opacity: 0.9;
  }
  70% {
    opacity: 0.55;
  }
  100% {
    translate: 0 -108vh;
    opacity: 0;
  }
}

/* 泡泡：圆形浅面，尺寸锚 vmin —— 横竖屏都不至于挤出池塘 */
.bubble {
  position: absolute;
  transform: translate(-50%, -50%);
  width: clamp(96px, min(25vh, 34vmin), 190px);
  height: clamp(96px, min(25vh, 34vmin), 190px);
  border-radius: 50%;
  border: 3px solid var(--pop-rim);
  background: var(--pop-bubble);
  box-shadow: 0 6px 14px rgba(0, 0, 0, 0.12), inset -6px -8px 16px rgba(120, 190, 220, 0.35);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 8px;
  cursor: pointer;
  color: var(--pop-ink);
  animation: bub-float 3.4s ease-in-out infinite;
  transition: scale 0.12s ease;
  -webkit-tap-highlight-color: transparent;
}
/* 按下去泡泡轻轻一瘪：戳破前先有"按到了"的手感 */
.bubble:active:not(.popped) {
  scale: 0.93;
}
/* 缓慢上下浮动：位移只有 4px、周期 3.4s —— 看得见"在动"，但不至于让孩子戳空 */
@keyframes bub-float {
  0%,
  100% {
    transform: translate(-50%, -50%);
  }
  50% {
    transform: translate(-50%, calc(-50% - 6px));
  }
}

.bubble .pic {
  flex: 1;
  min-height: 0;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.bubble .pic img {
  width: 74%;
  height: 74%;
  object-fit: contain;
  pointer-events: none;
}
.bubble .dot {
  width: 52%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 3px solid var(--pop-rim);
  box-shadow: inset 0 -4px 8px rgba(0, 0, 0, 0.16);
  pointer-events: none;
}
.bubble .ph {
  font-size: var(--fs-emoji-l);
  line-height: 1;
}
.bubble .en {
  flex: none;
  font-weight: var(--fw-strong);
  font-size: clamp(11px, min(1.9vh, 1.7vw), 18px);
  letter-spacing: 0.4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
}

/* 戳错：瘪一下变灰再恢复（不消失、不揭示答案） */
.bubble.wob {
  animation: bub-wob 0.5s ease;
  /* 行内 animationDelay 是给"浮动"用的负值（-0.7s/-1.4s…），换到戳破/瘪一下
   * 的动画上会让它一上来就播完 —— 必须归零，否则四颗里有几颗是"瞬间消失" */
  animation-delay: 0s !important;
  filter: saturate(0.25) brightness(0.94);
}
@keyframes bub-wob {
  0% {
    transform: translate(-50%, -50%) scale(1);
  }
  30% {
    transform: translate(calc(-50% + 5px), -50%) scale(0.9, 1.06);
  }
  60% {
    transform: translate(calc(-50% - 4px), -50%) scale(1.03, 0.94);
  }
  100% {
    transform: translate(-50%, -50%) scale(1);
  }
}

/* 戳对：胀一下再炸开 */
.bubble.popped {
  animation: bub-pop 0.42s ease-out forwards;
  animation-delay: 0s !important;
  pointer-events: none;
}
@keyframes bub-pop {
  0% {
    transform: translate(-50%, -50%) scale(1);
    opacity: 1;
  }
  35% {
    transform: translate(-50%, -50%) scale(1.22);
    opacity: 1;
  }
  100% {
    transform: translate(-50%, -50%) scale(1.6);
    opacity: 0;
  }
}

/* 破裂水环：白色细环向外扩一圆再消失，给"啵"一下一个明确的边界 */
.ring {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.95);
  opacity: 0;
  pointer-events: none;
}
.bubble.popped .ring {
  animation: ring-out 0.46s ease-out forwards;
}
@keyframes ring-out {
  0% {
    transform: scale(0.86);
    opacity: 0.9;
  }
  100% {
    transform: scale(1.75);
    opacity: 0;
  }
}

/* 碎片：默认藏着，破裂时才飞出去（8 个方向） */
.shards {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
}
.bubble.popped .shards {
  opacity: 1;
}
.shards i {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 11%;
  height: 11%;
  border-radius: 50%;
  /* 白水滴 + 淡蓝投影：原来的 #bfe8f7 在浅蓝水面上等于隐形，
   * 孩子只看到泡泡变大消失，感觉不到"炸开" */
  background: var(--pop-shard);
  box-shadow: 0 0 0 1px rgba(120, 195, 225, 0.55), 0 2px 4px rgba(60, 140, 180, 0.35);
  transform: translate(-50%, -50%);
}
.bubble.popped .shards i {
  animation: shard-fly 0.42s ease-out forwards;
}
.shards i:nth-child(1) {
  --dx: 1;
  --dy: 0;
}
.shards i:nth-child(2) {
  --dx: 0.71;
  --dy: 0.71;
}
.shards i:nth-child(3) {
  --dx: 0;
  --dy: 1;
}
.shards i:nth-child(4) {
  --dx: -0.71;
  --dy: 0.71;
}
.shards i:nth-child(5) {
  --dx: -1;
  --dy: 0;
}
.shards i:nth-child(6) {
  --dx: -0.71;
  --dy: -0.71;
}
.shards i:nth-child(7) {
  --dx: 0;
  --dy: -1;
}
.shards i:nth-child(8) {
  --dx: 0.71;
  --dy: -0.71;
}
@keyframes shard-fly {
  0% {
    transform: translate(-50%, -50%) scale(1);
    opacity: 1;
  }
  100% {
    transform: translate(calc(-50% + var(--dx) * 108px), calc(-50% + var(--dy) * 108px)) scale(0.25);
    opacity: 0;
  }
}

/* 低端机/省电模式：停掉浮动与碎片飞行，保留"胀大消失"这一下（信息还在，只是不飞） */
@media (max-height: 480px) {
  .big-speaker {
    width: 52px;
    height: 52px;
    font-size: 24px;
  }
  .pond-row {
    gap: 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .bubble {
    animation: none;
  }
  .ripples {
    display: none;
  }
  .shards {
    display: none;
  }
}
</style>
