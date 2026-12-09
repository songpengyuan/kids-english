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
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { Sparkles, Volume2 } from "@lucide/vue";
import { speak } from "../../services/speech";
import { sfxPop, sfxTap, sfxWrong } from "../../services/effects";
import { useProgressStore } from "../../stores/progress";
import { useQuizSession } from "../../composables/useQuizSession";
import type { Word } from "../../data/lessons";
import SpeakWave from "../ui/SpeakWave.vue";
import StageHead from "./StageHead.vue";

const props = defineProps<{ words: Word[] }>();
const emit = defineEmits(["done", "progress", "total"]);

const progress = useProgressStore();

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
  onCorrect: (w) => {
    sfxPop();
    popped.value = w.id;
    progress.recordWord(w.lessonId, w.id, { correct: 1 });
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
    // 破裂动画 0.42s + 余韵：留 820ms 再换题，孩子来得及看清碎片
    later(advance, 820);
  },
  onWrong: (picked) => {
    sfxWrong();
    progress.recordWord(picked.lessonId, picked.id, { wrong: 1 });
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

/** 头部进度文本：与其它玩法同构（左「N / M」右玩法标签） */
const progressText = computed(() => `${Math.min(idx.value + 1, total.value)} / ${total.value}`);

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
  <div class="pop view">
    <StageHead class="pop-head" :text="progressText" tag="戳泡泡" :icon="Sparkles" />

    <div class="pond-row">
      <button class="big-speaker anim-float" aria-label="再听一遍" title="再听一遍" @click="replay">
        <Volume2 class="k-ico" />
        <SpeakWave v-if="speaking" size="lg" />
      </button>
      <p class="tip">听一听，戳破对的泡泡</p>
    </div>

    <div v-if="q" class="pond view-body">
      <button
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
        <span class="shards" aria-hidden="true">
          <i v-for="n in 8" :key="n"></i>
        </span>
      </button>
    </div>
  </div>
</template>

<style scoped>
/* 池塘：泡泡的容器。背景是固定浅色插画（见 tokens 的 --pop-pond），
 * 深色主题下也不反转 —— 和童谣舞台同一处理，避免"暗色池塘里浮着亮泡泡"的割裂。 */
.pop {
  align-items: center;
}
.pop-head {
  margin-bottom: var(--gap-s);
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
  background: var(--blue);
  color: var(--on-tone);
  box-shadow: 0 var(--press) 0 var(--blue-dark);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.big-speaker:active {
  transform: translateY(calc(var(--press) - 1px));
  box-shadow: 0 1px 0 var(--blue-dark);
}
.tip {
  margin: 0;
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
  font-size: var(--fs-small);
  text-align: center;
}

.pond {
  position: relative;
  width: 100%;
  border-radius: var(--radius);
  background: var(--pop-pond);
  box-shadow: inset 0 4px 18px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

/* 泡泡：圆形浅面，尺寸锚 vmin —— 横竖屏都不至于挤出池塘 */
.bubble {
  position: absolute;
  transform: translate(-50%, -50%);
  width: clamp(84px, min(24vh, 36vmin), 168px);
  height: clamp(84px, min(24vh, 36vmin), 168px);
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
  -webkit-tap-highlight-color: transparent;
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
  width: 14%;
  height: 14%;
  border-radius: 50%;
  background: var(--pop-shard);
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
    transform: translate(calc(-50% + var(--dx) * 90px), calc(-50% + var(--dy) * 90px)) scale(0.35);
    opacity: 0;
  }
}

/* 低端机/省电模式：停掉浮动与碎片飞行，保留"胀大消失"这一下（信息还在，只是不飞） */
@media (prefers-reduced-motion: reduce) {
  .bubble {
    animation: none;
  }
  .shards {
    display: none;
  }
}
</style>
