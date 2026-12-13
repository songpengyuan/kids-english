<script setup lang="ts">
/**
 * 找一找（spot）—— 试点游戏关，首例 l16。
 *
 * 三个试点关里唯一不催手的：一屏「藏宝图」里散着最多九张词卡，听一句词，
 * 从里面把它找出来 —— 考的是视觉搜索 + 词形辨认，而不是手速。
 *
 * 和听音选图/戳泡泡的差别在于**候选有几张**：那两关只给四选一，一眼扫完就能选；
 * 这里一屏九张，孩子得挨个看（认知上更接近"在书页里找那个动物"）。
 * 判对错仍然复用 useQuizSession —— 它只比较词 id，候选集大小由本组件决定。
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { Search, Volume2 } from "@lucide/vue";
import { speak } from "../../services/speech";
import { sfxMatch, sfxPop, sfxTap, sfxWrong } from "../../services/effects";
import { useProgressStore } from "../../stores/progress";
import { useQuizSession } from "../../composables/useQuizSession";
import type { Word } from "../../data/lessons";
import SpeakWave from "../ui/SpeakWave.vue";
import StageHead from "./StageHead.vue";

const props = defineProps<{ words: Word[] }>();
const emit = defineEmits(["done", "progress", "total"]);

const progress = useProgressStore();

/** 一屏最多摆几张（3×3）；词表不足就少摆几张 */
const SCENE_MAX = 9;

/** 每格的轻微歪斜：让卡片像被随手摆上去的，但位置固定、永不重叠 */
const TILT = [-5, 3, -2, 4, -6, 2, 5, -3, 1];

const found = ref<string | null>(null);
const shaken = ref<string | null>(null);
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
    sfxMatch();
    found.value = w.id;
    progress.recordWord(w.lessonId, w.id, { correct: 1 });
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
    // 找到后停 0.9s：让孩子看清楚"就是这一张"
    later(advance, 900);
  },
  onWrong: (picked) => {
    sfxWrong();
    progress.recordWord(picked.lessonId, picked.id, { wrong: 1 });
    shaken.value = picked.id;
    later(() => {
      if (shaken.value === picked.id) shaken.value = null;
    }, 560);
    void speak(picked.en, { lessonId: picked.lessonId, wordId: picked.id });
  },
  onExplore: (w) => {
    sfxTap();
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
  },
});

const { q, total, wrongPicks, locked, idx } = session;

watch(total, () => emit("total", total.value), { immediate: true });

function advance() {
  found.value = null;
  shaken.value = null;
  const r = session.next();
  if (r.done) emit("done", r.stars);
}

const progressText = computed(() => `${Math.min(idx.value + 1, total.value)} / ${total.value}`);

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

/** 这一屏摆哪些词：答案一定在，其余按题号从词表里轮着换（每次都像新的一张图） */
const sceneWords = computed<Word[]>(() => {
  const t = q.value?.target;
  const all = props.words;
  if (!t) return all.slice(0, SCENE_MAX);
  const others = all.filter((w) => w.id !== t.id);
  const shift = others.length ? (idx.value * 3) % others.length : 0;
  const rotated = [...others.slice(shift), ...others.slice(0, shift)];
  const picked = [t, ...rotated].slice(0, Math.min(SCENE_MAX, all.length));
  // 按 id 排序？不排：排序会让"答案"每次都落在同一格附近。
  // 这里把答案随机插进这一屏的中间位置，避免永远在左上角。
  if (picked.length > 1) {
    const at = (idx.value * 4 + 2) % picked.length;
    const rest = picked.filter((w) => w.id !== t.id);
    const out = [...rest];
    out.splice(at, 0, t);
    return out;
  }
  return picked;
});

function onCard(w: Word) {
  if (locked.value) return;
  if (wrongPicks.value.has(w.id)) return;
  if (found.value) return;
  session.pick(w);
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
  <div class="spot view">
    <StageHead class="spot-head" :text="progressText" tag="找一找" :icon="Search" />

    <div class="listen-row">
      <button class="big-speaker anim-float" aria-label="再听一遍" title="再听一遍" @click="replay">
        <Volume2 class="k-ico" />
        <SpeakWave v-if="speaking" size="lg" />
      </button>
      <p class="tip">听一听，在藏宝图里把它找出来</p>
    </div>

    <div v-if="q" class="board view-body" :class="{ solved: Boolean(found) }">
      <span class="sprig s1" aria-hidden="true">🌿</span>
      <span class="sprig s2" aria-hidden="true">🌼</span>
      <span class="sprig s3" aria-hidden="true">🍃</span>

      <button
        v-for="(w, i) in sceneWords"
        :key="`${w.id}-${idx}`"
        class="card"
        data-haptic
        :class="{ found: found === w.id, shake: shaken === w.id }"
        :style="{ '--tilt': `${TILT[i % TILT.length]}deg` }"
        :aria-label="w.en"
        @click="onCard(w)"
      >
        <span class="pic">
          <span v-if="w.color" class="dot" :style="{ background: w.color }"></span>
          <img
            v-else-if="!imgFail[w.id] && w.image"
            loading="lazy"
            decoding="async"
            :src="w.image || undefined"
            :alt="w.en"
            @error="imgFail[w.id] = true"
          />
          <span v-else class="ph">{{ w.emoji }}</span>
        </span>
        <span class="en">{{ w.en }}</span>
        <span class="ring" aria-hidden="true"></span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.spot {
  align-items: center;
}
.spot-head {
  margin-bottom: var(--gap-s);
}
.listen-row {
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

/* 藏宝图：固定浅面插画（同池塘/草地/天空口径） */
.board {
  position: relative;
  width: 100%;
  border-radius: var(--radius);
  background: var(--spot-ground);
  box-shadow: inset 0 4px 18px rgba(0, 0, 0, 0.08);
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  grid-auto-rows: 1fr;
  gap: clamp(4px, 1.1vh, 12px);
  padding: clamp(8px, 2vh, 20px);
  overflow: hidden;
}
.sprig {
  position: absolute;
  font-size: clamp(18px, 4vh, 32px);
  opacity: 0.55;
  pointer-events: none;
}
.sprig.s1 {
  left: 3%;
  top: 4%;
}
.sprig.s2 {
  right: 5%;
  top: 8%;
}
.sprig.s3 {
  right: 8%;
  bottom: 4%;
}

.card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  min-height: 0;
  /* 竖屏时格子很高，卡片不必跟着拉长（拉成 1:2 的长条不像"卡片"）；
   * 横屏格子矮，max-height 兜住，图片按 contain 自己缩。 */
  aspect-ratio: 0.94;
  align-self: center;
  max-height: 100%;
  padding: 6px 4px;
  border: 0;
  border-radius: 18px;
  background: var(--spot-card);
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.1);
  transform: rotate(var(--tilt));
  cursor: pointer;
  transition: opacity 0.25s ease, filter 0.25s ease;
  -webkit-tap-highlight-color: transparent;
}
.pic {
  width: 100%;
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.pic img {
  width: 88%;
  height: 88%;
  object-fit: contain;
  pointer-events: none;
}
.pic .dot {
  width: 66%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 3px solid var(--pop-rim);
  box-shadow: inset 0 -4px 8px rgba(0, 0, 0, 0.16);
  pointer-events: none;
}
.pic .ph {
  font-size: var(--fs-emoji-l);
  line-height: 1;
}
.card .en {
  flex: none;
  font-weight: var(--fw-strong);
  font-size: clamp(9px, min(1.5vh, 3vw), 14px);
  color: var(--spot-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 100%;
  pointer-events: none;
}

/* 找到了：亮起来、放大一点；其余卡片退到背景里（不消失，孩子还能看到全图） */
.board.solved .card:not(.found) {
  opacity: 0.4;
  filter: saturate(0.4);
}
.card.found {
  z-index: 2;
  transform: rotate(0deg) scale(1.06);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
  animation: card-glow 0.6s ease;
}
.ring {
  position: absolute;
  inset: -4px;
  border-radius: 22px;
  border: 3px solid var(--star-gold);
  opacity: 0;
  pointer-events: none;
}
.card.found .ring {
  opacity: 1;
  animation: ring-pop 0.5s ease-out;
}
@keyframes ring-pop {
  0% {
    transform: scale(0.86);
    opacity: 0;
  }
  55% {
    transform: scale(1.04);
    opacity: 1;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}
@keyframes card-glow {
  0%,
  100% {
    filter: none;
  }
  40% {
    filter: brightness(1.08);
  }
}

/* 点错：晃一下就继续找（不消失、不揭示答案） */
.card.shake {
  animation: card-shake 0.5s ease;
  filter: saturate(0.4) brightness(0.96);
}
@keyframes card-shake {
  0%,
  100% {
    translate: 0 0;
  }
  20% {
    translate: -5px 0;
  }
  50% {
    translate: 5px 0;
  }
  80% {
    translate: -3px 0;
  }
}

/* 矮屏横屏：3 列铺在 844 宽里每列 270px，卡片被迫拉成薄片还把第三行顶出画面；
   改成 5 列 2 行，卡片按格子高度定尺 */
@media (max-height: 480px) {
  .spot-head {
    margin-bottom: 0;
  }
  .tip {
    display: none;
  }
  .big-speaker {
    width: 52px;
    height: 52px;
    font-size: 24px;
  }
  .board {
    grid-template-columns: repeat(5, minmax(0, 1fr));
    grid-auto-rows: minmax(0, 1fr);
  }
  .card {
    aspect-ratio: auto;
    width: 100%;
    height: 100%;
  }
}

@media (prefers-reduced-motion: reduce) {
  .card.found,
  .card.shake,
  .card.found .ring {
    animation: none;
  }
}
</style>