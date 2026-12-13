<script setup lang="ts">
/**
 * 打地鼠（whack）—— 试点游戏关，首例 l16。
 *
 * 与「戳泡泡」的区别：泡泡是**静止**地浮着等你戳，地鼠是**从洞里钻出来**的。
 * 同样一套听音四选一的会话机（useQuizSession），换掉的是「答案怎么出现」：
 * 四个选项各占一个洞，按题号轮换位置；动物慢悠悠冒头后不缩回去，也没有倒计时
 * —— 5 岁孩子需要的是"拍中"这一下的手感，不是手速。
 *
 * 拍错不消失、不扣分：那只地鼠只是缩一下再冒出来（和泡泡"瘪一下"同口径），
 * 同时读出孩子拍的那只，让他知道拍的是什么。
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

/** 九个洞的位置（3×3）。四只地鼠按题号在九个洞里换位，避免答案总在同一个角。 */
const HOLE_COUNT = 9;
const FIELD_SLOTS = [0, 2, 6, 8, 1, 3, 5, 7, 4];

const bonked = ref<string | null>(null);
const dipped = ref<string | null>(null);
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
    bonked.value = w.id;
    progress.recordWord(w.lessonId, w.id, { correct: 1 });
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
    // 敲下去 0.36s + 余韵：留 780ms 再换题，孩子看得清"拍中了哪只"
    later(advance, 780);
  },
  onWrong: (picked) => {
    sfxWrong();
    progress.recordWord(picked.lessonId, picked.id, { wrong: 1 });
    dipped.value = picked.id;
    later(() => {
      if (dipped.value === picked.id) dipped.value = null;
    }, 620);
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
  bonked.value = null;
  dipped.value = null;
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

/** 当前题里，第 n 个洞住着谁（没人的洞返回 null） */
const holeMap = computed<Record<number, Word>>(() => {
  const map: Record<number, Word> = {};
  const opts = q.value?.options ?? [];
  opts.forEach((opt, i) => {
    const slot = FIELD_SLOTS[(i + idx.value) % FIELD_SLOTS.length];
    map[slot] = opt;
  });
  return map;
});

function wordAt(index: number): Word | null {
  return holeMap.value[index] ?? null;
}

function onHole(index: number) {
  const w = wordAt(index);
  if (!w) {
    sfxTap();
    return;
  }
  if (locked.value) return;
  if (wrongPicks.value.has(w.id)) return;
  if (bonked.value) return;
  session.pick(w);
}

watch(
  () => idx.value,
  () => {
    const t = q.value?.target;
    if (!t) return;
    // 等地鼠冒头（0.42s）再报词，声音和动作同拍
    later(() => void playTarget(), 420);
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
  <div class="whack view">
    <StageHead class="whack-head" :text="progressText" tag="打地鼠" :icon="Sparkles" />

    <div class="listen-row">
      <button class="big-speaker anim-float" aria-label="再听一遍" title="再听一遍" @click="replay">
        <Volume2 class="k-ico" />
        <SpeakWave v-if="speaking" size="lg" />
      </button>
      <p class="tip">听一听，拍中钻出来的那一只</p>
    </div>

    <div v-if="q" class="field view-body">
      <div
        v-for="n in HOLE_COUNT"
        :key="n"
        class="hole"
        :class="{
          filled: Boolean(wordAt(n - 1)),
          bonked: wordAt(n - 1) && bonked === wordAt(n - 1)!.id,
          dipped: wordAt(n - 1) && dipped === wordAt(n - 1)!.id
        }"
      >
        <button
          v-if="wordAt(n - 1)"
          class="mole"
          data-haptic
          :aria-label="wordAt(n - 1)!.en"
          @click="onHole(n - 1)"
        >
          <span class="mole-body">
            <img
              v-if="!imgFail[wordAt(n - 1)!.id] && wordAt(n - 1)!.image"
              loading="lazy"
              decoding="async"
              :src="wordAt(n - 1)!.image || undefined"
              :alt="wordAt(n - 1)!.en"
              @error="imgFail[wordAt(n - 1)!.id] = true"
            />
            <span v-else class="mole-emoji">{{ wordAt(n - 1)!.emoji }}</span>
            <span class="mole-en">{{ wordAt(n - 1)!.en }}</span>
          </span>
          <span class="stars" aria-hidden="true">
            <i v-for="s in 5" :key="s"></i>
          </span>
        </button>
        <span class="dirt" aria-hidden="true"></span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.whack {
  align-items: center;
}
.whack-head {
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

/* 草地：固定浅面插画（与池塘/相框同思路），两套主题都保持浅色 */
.field {
  position: relative;
  width: 100%;
  border-radius: var(--radius);
  background: var(--whack-turf);
  box-shadow: inset 0 4px 18px rgba(0, 0, 0, 0.08);
  display: grid;
  /* minmax(0,1fr)：横屏时格子高度不足，不能让行被地鼠撑开（否则三行叠在一起） */
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(0, 1fr));
  gap: clamp(4px, 1.2vh, 14px);
  padding: clamp(6px, 1.6vh, 18px);
  overflow: hidden;
}

.hole {
  position: relative;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  min-height: 0;
}
/* 洞口：一个压扁的深色椭圆 */
.dirt {
  position: absolute;
  left: 50%;
  bottom: 3%;
  width: 70%;
  height: 24%;
  transform: translateX(-50%);
  border-radius: 50%;
  background: var(--whack-hole);
  box-shadow: inset 0 6px 10px rgba(0, 0, 0, 0.22);
}

/* 地鼠：从洞口后面升起来（clip 由洞容器裁掉下半截，才像"钻出来"） */
.mole {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding-bottom: 12%;
  background: none;
  border: 0;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
/* 绝对定位铺满洞口上方（不用 height:100%，百分比在 flex 里会塌成几十像素） */
.mole-body {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  bottom: 12%;
  width: 100%;
  /* 图 + 名签贴着洞口往上堆；图的最大高度由容器高度算（横屏格子矮就自动缩） */
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  animation: mole-rise 0.42s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
@keyframes mole-rise {
  from {
    transform: translateY(38%) scale(0.86);
    opacity: 0.2;
  }
  to {
    transform: translateY(0) scale(1);
    opacity: 1;
  }
}
.mole-body img {
  /* 高度跟格子走：竖屏 116px 上限，横屏格子矮就自动缩，不会压到上一行 */
  height: auto;
  max-height: min(calc(100% - 26px), 116px);
  width: auto;
  max-width: 104%;
  aspect-ratio: 1;
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 4px 6px rgba(0, 0, 0, 0.18));
}
.mole-emoji {
  font-size: clamp(30px, min(7vh, 12vw), 56px);
  line-height: 1;
}
.mole-en {
  font-weight: var(--fw-strong);
  font-size: clamp(10px, min(1.7vh, 3.4vw), 16px);
  color: var(--whack-ink);
  background: var(--whack-label);
  border-radius: 999px;
  padding: 1px 8px;
  white-space: nowrap;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}

/* 拍中：压扁 + 缩回洞里 */
.hole.bonked .mole-body {
  animation: mole-bonk 0.36s ease-out forwards;
}
@keyframes mole-bonk {
  0% {
    transform: translateY(0) scale(1, 1);
  }
  45% {
    transform: translateY(6%) scale(1.16, 0.76);
  }
  100% {
    transform: translateY(46%) scale(0.94, 0.9);
    opacity: 0;
  }
}

/* 拍错：缩一下再冒出来（不消失、不揭示答案） */
.hole.dipped .mole-body {
  animation: mole-dip 0.6s ease;
}
@keyframes mole-dip {
  0%,
  100% {
    transform: translateY(0);
    filter: none;
  }
  35% {
    transform: translateY(34%);
    filter: saturate(0.25) brightness(0.95);
  }
  70% {
    transform: translateY(4%);
  }
}

/* 拍中的五颗小星星 */
.stars {
  position: absolute;
  left: 50%;
  top: 18%;
  width: 0;
  height: 0;
  pointer-events: none;
  opacity: 0;
}
.hole.bonked .stars {
  opacity: 1;
}
.stars i {
  position: absolute;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--star-gold);
}
.hole.bonked .stars i {
  animation: star-out 0.5s ease-out forwards;
}
.stars i:nth-child(1) {
  --dx: -34px;
  --dy: -18px;
}
.stars i:nth-child(2) {
  --dx: 30px;
  --dy: -24px;
}
.stars i:nth-child(3) {
  --dx: -16px;
  --dy: -40px;
}
.stars i:nth-child(4) {
  --dx: 20px;
  --dy: -38px;
}
.stars i:nth-child(5) {
  --dx: 0;
  --dy: -52px;
}
/* 矮屏横屏（844×390 / 667×375）：顶栏+听音条占掉大半屏高，压缩听音条把高度让给草地；
   3×3 在 195px 高的场地里每格只有 60px，地鼠缩到 27px 孩子认不出，
   所以整体改成「一排九个洞口」，格子宽高比反过来，动物能保持 70-100px */
@media (max-height: 480px) {
  .whack-head {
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
  .field {
    grid-template-columns: repeat(9, minmax(0, 1fr));
    grid-template-rows: 1fr;
  }
  .dirt {
    width: 86%;
  }
}

@keyframes star-out {
  0% {
    transform: translate(0, 0) scale(0.6);
    opacity: 1;
  }
  100% {
    transform: translate(var(--dx), var(--dy)) scale(1);
    opacity: 0;
  }
}

/* 低端机/省电模式：去掉升起与星星，只留拍中那一下缩放 */
@media (prefers-reduced-motion: reduce) {
  .mole-body,
  .hole.bonked .mole-body,
  .hole.dipped .mole-body {
    animation: none;
  }
  .hole.bonked .mole-body {
    opacity: 0.35;
  }
  .stars {
    display: none;
  }
}
</style>