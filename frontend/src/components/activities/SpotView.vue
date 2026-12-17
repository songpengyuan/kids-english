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
import { celebrate, sfxMatch, sfxPop, sfxTap, sfxWrong } from "../../services/effects";
import { hapticSuccess } from "../../services/haptics";
import { emitItemAnswered, emitSpeakAttempted } from "../../domain";
import { useQuizSession } from "../../composables/useQuizSession";
import { useGameFeedback } from "../../composables/useGameFeedback";
import { useEchoSay } from "../../composables/useEchoSay";
import { useAdvanceSoon } from "../../composables/useAdvanceSoon";
import type { Phrase, Word } from "../../data/lessons";
import { actionCue } from "../../utils/actionCue";
import EchoBubble from "./EchoBubble.vue";
import BaseSpeakWave from "../ui/BaseSpeakWave.vue";
import GameHud from "./GameHud.vue";
import BaseButton from "../ui/BaseButton.vue";
import type { ActivityEmits } from "../../types";

const props = defineProps<{ words: Word[]; phrases?: Phrase[] }>();
const emit = defineEmits<ActivityEmits>();

const feedback = useGameFeedback();

/** 一屏最多摆几张（3×3）；词表不足就少摆几张 */
const SCENE_MAX = 9;

/** 每格的轻微歪斜：让卡片像被随手摆上去的，但位置固定、永不重叠 */
const TILT = [-5, 3, -2, 4, -6, 2, 5, -3, 1];

const found = ref<string | null>(null);
const shaken = ref<string | null>(null);
/** 答错教学：金圈标出要找的那一个，并读一遍（见 onWrong） */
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

/** 回声：找到之后请孩子把这个词跟着说一遍；设备不支持识别时整段跳过 */
const echo = useEchoSay({
  onAttempt: () => emitSpeakAttempted({ activity: "spot" }),
  onSettle: () => later(advance, 700),
});
const ECHO_SAFETY_MS = 5200;

const session = useQuizSession<Word>(() => props.words, {
  onProgress: (p) => emit("progress", p),
  onCorrect: (w, firstTry) => {
    combo.value += 1;
    feedback.correct("找到啦！", "Found it!");
    sfxPop(combo.value);
    sfxMatch(combo.value);
    hapticSuccess();
    found.value = w.id;
    // 全屏礼花只给 5 连（2 连太常见）
    if (combo.value >= 5) celebrate();
    emitItemAnswered({
      lessonId: w.lessonId,
      wordId: w.id,
      correct: true,
      firstTry,
      activity: "spot",
      source: "lesson",
    });
    // 先让孩子听清标准音（回声自己会播，别重复播两遍），再请他跟着说
    const started = echo.say(w);
    if (started) {
      later(advance, ECHO_SAFETY_MS);
    } else {
      const shownAt = Date.now();
      void speak(w.en, { lessonId: w.lessonId, wordId: w.id }).finally(() => {
        // 读完就走，但孩子一点就立刻翻页
        soon.start(Math.max(0, 900 - (Date.now() - shownAt)));
      });
    }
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
      activity: "spot",
      source: "lesson",
    });
    shaken.value = picked.id;
    later(() => {
      if (shaken.value === picked.id) shaken.value = null;
    }, 560);
    // 答错教学（P0）：金圈标出要找的那张并读一遍；孩子要自己点对才翻页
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
const foundWord = computed(() => props.words.find((w) => w.id === found.value) ?? null);
const cue = computed(() => (foundWord.value ? actionCue(props.phrases, foundWord.value.en) : null));

watch(total, () => emit("total", total.value), { immediate: true });

function advance() {
  soon.cancel();
  taught.value = null;
  // 回声落定与兜底计时器可能都到点：只有"这一题还没翻页"才推进
  if (!found.value) return;
  echo.cancel();
  found.value = null;
  shaken.value = null;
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
  if (found.value) {
    advance();
    return;
  }
  if (locked.value) return;
  if (wrongPicks.value.has(w.id)) return;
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
  <div class="spot view view--game">
    <div v-if="q" class="board" :class="{ solved: Boolean(found) }">
      <!-- 场景内 HUD：整张藏宝图铺满屏幕，回家/进度/提示都长在图上 -->
      <div class="board-hud">
        <GameHud :done="idx" :total="total" label="找一找" @home="emit('home')" />
        <div class="prompt">
          <BaseButton variant="plain" class="big-speaker anim-float" aria-label="再听一遍" title="再听一遍" @click="replay">
            <Volume2 class="k-ico" />
            <BaseSpeakWave v-if="speaking" size="lg" />
          </BaseButton>
          <p class="tip">听一听，在运动场里把它找出来</p>
          <span v-if="combo >= 2" class="combo" aria-live="polite">连中 {{ combo }} ✨</span>
        </div>
      </div>
      <p v-if="found" class="action-cue" aria-live="polite">
        {{ cue ? cue.zh : "找到啦！" }}
      </p>

      <!-- 回声：找到之后请孩子说一遍（识别不可用时整块不渲染） -->
      <Transition name="echo">
        <EchoBubble
          v-if="echo.visible.value && echo.phase.value !== 'idle'"
          class="echo-slot"
          :phase="echo.phase.value"
          :word="echo.target.value"
          @click="advance"
        />
      </Transition>

      <div class="board-grid">
      <BaseButton variant="plain"
        v-for="(w, i) in sceneWords"
        :key="`${w.id}-${idx}`"
        class="card"
        data-haptic
        :class="{ found: found === w.id, sink: shaken === w.id, 'teach-ring': taught === w.id }"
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
      </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 沉浸式：藏宝图铺满整屏 */
.spot {
  gap: 0;
  padding: 0;
}
.board-hud {
  position: relative;
  z-index: 4;
  flex: none;
  display: flex;
  flex-direction: column;
  gap: clamp(4px, 1vh, 10px);
}
.prompt {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(8px, 2vw, 18px);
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
/* 提示语：藏在图上的小木牌（藏宝图底色是浅绿，白字压不住） */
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
  bottom: max(12px, env(safe-area-inset-bottom));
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

/* 藏宝图：固定浅面插画（同池塘/草地/天空口径） */
/* 回声气泡：贴在场地下沿居中 */
.echo-slot {
  position: absolute;
  left: 50%;
  bottom: 10px;
  z-index: 6;
  transform: translateX(-50%);
}
.echo-enter-active,
.echo-leave-active {
  transition: transform 0.2s, opacity 0.2s;
}
.echo-enter-from,
.echo-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}

.board {
  position: relative;
  flex: 1;
  min-height: 0;
  isolation: isolate;
  width: 100%;
  border-radius: 0;
  /* 找一找地面：CSS 沙地/路径感，不依赖整屏 map.webp */
  background:
    radial-gradient(ellipse 35% 20% at 50% 70%, rgba(210, 180, 120, 0.55), transparent 70%),
    radial-gradient(circle at 18% 30%, rgba(255, 255, 255, 0.28), transparent 16%),
    radial-gradient(circle at 82% 24%, rgba(255, 255, 255, 0.22), transparent 14%),
    var(--spot-ground);
  display: flex;
  flex-direction: column;
  gap: clamp(4px, 1.2vh, 14px);
  padding:
    max(12px, calc(env(safe-area-inset-top) + clamp(8px, 1.6vh, 16px)))
    max(16px, calc(env(safe-area-inset-right) + clamp(8px, 1.8vw, 20px)))
    max(16px, calc(env(safe-area-inset-bottom) + clamp(6px, 1.4vh, 14px)))
    max(16px, calc(env(safe-area-inset-left) + clamp(8px, 1.8vw, 20px)));
  overflow: hidden;
}
/* 卡片区：占满 HUD 以下的全部高度 */
.board-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-auto-rows: 1fr;
  gap: clamp(4px, 1.1vh, 12px);
  /* 卡片带 −5°~5° 倾斜：给旋转后的角留出 4px 内边距，不贴出安全区 */
  padding: 4px 6px;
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
  transition: opacity 0.25s ease, filter 0.25s ease, scale 0.12s ease;
  -webkit-tap-highlight-color: transparent;
}
.card:active:not(.found) {
  scale: 0.955;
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
/* 答错：下沉 2px + 褪到 60%（不振不抖）。抖动是"撞坏了"的惩罚语汇。 */
.card.sink {
  animation: sink-fade 0.16s var(--ease-out) both;
  filter: saturate(0.4) brightness(0.96);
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
  /* 12 张卡：6 列 × 2 行。让卡片按 aspect-ratio 自己定高（原来 height:100%
   * 把卡片压成一条薄片，动物缩成小点、留白一大片） */
  .board-grid {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    grid-template-rows: repeat(2, minmax(0, 1fr));
  }
}

@media (prefers-reduced-motion: reduce) {
  .card.found,
  .card.sink,
  .card.found .ring {
    animation: none;
  }
}
</style>