<script setup lang="ts">
/**
 * 打地鼠（whack）—— 动作关：听词 → 拍中从洞里钻出来的那一只。
 *
 * 视觉（2026-12 精修）：不再用纯 CSS 的平涂草地 + 扁椭圆洞，
 * 换成纸艺拼贴素材（public/games/whack：草地纹理 / 土洞 / 草叶），
 * 洞口有土堆与前沿，动物从洞里"冒出来"而不是浮在洞口上方；
 * 名签改成小木牌，命中时场地震一下 + 冲击环 + 星屑 + 「+1」，连中还有连击徽章。
 *
 * 开口（2026-12 新增「回声」）：拍中之后，先听一遍标准音，再请孩子跟着说一遍
 * （useEchoSay）。说对给"太棒了"，没说对温柔提示，**不扣星、不卡关**；
 * 设备不支持语音识别时整段跳过，玩法与旧版一致。
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { Sparkles, Volume2 } from "@lucide/vue";
import { speak } from "../../services/speech";
import { sfxPop, sfxTap, sfxWrong } from "../../services/effects";
import { useProgressStore } from "../../stores/progress";
import { useQuizSession } from "../../composables/useQuizSession";
import { useEchoSay } from "../../composables/useEchoSay";
import type { Word } from "../../data/lessons";
import EchoBubble from "./EchoBubble.vue";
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
/** 连中次数：拍对 +1，拍错清零；≥2 才露徽章 */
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

/** 回声：拍中后请孩子跟着说一遍；不支持识别的设备整段隐藏 */
const echo = useEchoSay({
  onAttempt: () => progress.addSpeakAttempt(),
  onSettle: () => later(advance, 700),
});
/** 回声兜底：识别卡住（个别机型 onend 不回调）时也要继续，不能把孩子锁死在这一题 */
const ECHO_SAFETY_MS = 5200;

const session = useQuizSession<Word>(() => props.words, {
  onProgress: (p) => emit("progress", p),
  onCorrect: (w) => {
    sfxPop();
    bonked.value = w.id;
    combo.value += 1;
    progress.recordWord(w.lessonId, w.id, { correct: 1 });
    // 先让孩子听清标准音，再请他跟着说（回声里自己会播，别重复播两遍）
    const started = echo.say(w);
    if (!started) void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
    later(advance, started ? ECHO_SAFETY_MS : 780);
  },
  onWrong: (picked) => {
    sfxWrong();
    combo.value = 0;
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
  // 回声落定与兜底计时器可能都到点：只有"这一题还没翻页"才推进
  if (!bonked.value) return;
  echo.cancel();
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
  // 回声正在收音时先别接新的一拍（否则会把孩子自己的声音当成答题）
  if (echo.phase.value === "listening") return;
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

    <div v-if="q" class="field view-body" :class="{ hit: Boolean(bonked) }">
      <!-- 场景：纸艺草地纹理 + 边角草叶（纯装饰，屏读忽略） -->
      <span class="tuft t1" aria-hidden="true"></span>
      <span class="tuft t2" aria-hidden="true"></span>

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
        <!-- pit：洞口正方形，边长 = min(格子宽, 格子高)。
             桌面宽屏格子是「宽而矮」，只按宽度算土堆就会撑破行、压到下一行；
             用 cqmin 让洞随短边收，横竖屏与桌面都不会串行 -->
        <span class="pit">
          <img class="mound" src="/games/whack/hole.webp" alt="" aria-hidden="true" />

          <button
            v-if="wordAt(n - 1)"
            class="mole"
            data-haptic
            :aria-label="wordAt(n - 1)!.en"
            @click="onHole(n - 1)"
          >
            <span class="mole-body">
              <span class="mole-card">
                <img
                  v-if="!imgFail[wordAt(n - 1)!.id] && wordAt(n - 1)!.image"
                  loading="lazy"
                  decoding="async"
                  :src="wordAt(n - 1)!.image || undefined"
                  :alt="wordAt(n - 1)!.en"
                  @error="imgFail[wordAt(n - 1)!.id] = true"
                />
                <span v-else class="mole-emoji">{{ wordAt(n - 1)!.emoji }}</span>
              </span>
            </span>
            <span class="mole-en">{{ wordAt(n - 1)!.en }}</span>
          </button>

          <span v-if="wordAt(n - 1) && bonked === wordAt(n - 1)!.id" class="ring" aria-hidden="true"></span>
          <span v-if="wordAt(n - 1) && bonked === wordAt(n - 1)!.id" class="gain" aria-hidden="true">+1</span>
          <span class="stars" aria-hidden="true"><i v-for="s in 8" :key="s"></i></span>
        </span>
      </div>

      <!-- 连中徽章：只在 ≥2 连时出现，别一上来就吵 -->
      <Transition name="combo">
        <div v-if="combo >= 2" class="combo" aria-live="polite">连中 {{ combo }} ✨</div>
      </Transition>

      <!-- 回声：拍中之后请孩子说一遍（识别不可用时整块不渲染） -->
      <Transition name="echo">
        <EchoBubble
          v-if="echo.visible.value && echo.phase.value !== 'idle'"
          class="echo-slot"
          :phase="echo.phase.value"
          :word="echo.target.value"
        />
      </Transition>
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

/* —— 草地：纸艺纹理贴图 + 顶部光 + 暗角 —— */
.field {
  position: relative;
  isolation: isolate;
  width: 100%;
  border-radius: var(--radius);
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.22), rgba(255, 255, 255, 0) 34%),
    url("/games/whack/turf.webp") center / cover no-repeat,
    var(--whack-turf);
  box-shadow:
    inset 0 6px 22px rgba(0, 0, 0, 0.16),
    inset 0 -10px 26px rgba(30, 50, 16, 0.18),
    0 6px 0 rgba(0, 0, 0, 0.05);
  display: grid;
  /* minmax(0,1fr)：横屏时格子高度不足，不能让行被地鼠撑开（否则三行叠在一起） */
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(0, 1fr));
  gap: clamp(4px, 1.2vh, 14px);
  padding: clamp(6px, 1.6vh, 18px);
  overflow: hidden;
  animation: none;
}
.field.hit {
  animation: field-hit 0.22s ease-out;
}
@keyframes field-hit {
  0%,
  100% {
    transform: translate(0, 0);
  }
  25% {
    transform: translate(2px, -1px);
  }
  55% {
    transform: translate(-2px, 1px);
  }
  80% {
    transform: translate(1px, 0);
  }
}

/* 边角草叶：压在纹理上，给场地"长出来"的层次 */
.tuft {
  position: absolute;
  z-index: 3;
  width: clamp(48px, 11vw, 96px);
  aspect-ratio: 1;
  background: url("/games/whack/tuft.webp") center / contain no-repeat;
  pointer-events: none;
  opacity: 0.95;
  filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.18));
}
.tuft.t1 {
  left: 2%;
  bottom: 4%;
  transform: rotate(-8deg);
}
.tuft.t2 {
  right: 3%;
  top: 6%;
  transform: rotate(154deg) scale(0.82);
}

/* —— 洞 —— */
.hole {
  position: relative;
  min-height: 0;
  container-type: size;
}
.pit {
  position: absolute;
  left: 50%;
  bottom: 0;
  width: 100cqmin;
  height: 100cqmin;
  transform: translateX(-50%);
}
/* 土堆：贴图自带土粒与深坑，比纯椭圆有厚度 */
.mound {
  position: absolute;
  left: 50%;
  bottom: -2%;
  width: 96%;
  aspect-ratio: 1;
  transform: translateX(-50%);
  object-fit: contain;
  z-index: 1;
  pointer-events: none;
  filter: drop-shadow(0 6px 6px rgba(0, 0, 0, 0.22));
}
.mole {
  position: absolute;
  inset: 0;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  padding-bottom: 18%;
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
  /* 动物可以比洞口高：往上多伸 32%，脚仍落在洞内深色区底部（素材里洞内到 13% 处） */
  top: -32%;
  bottom: 12%;
  width: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 2px;
  isolation: isolate;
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
/* 背卡：每只动物贴在一张奶油纸卡上（和 spot 的卡片同一质感）。
   草地纹理太花，灰调动物（海豹/驴/大象）直接躺在草上会糊；垫张卡，
   一眼就能分出"这是四只里的一只"。卡片恰好包住动物，随动物一起从洞里冒出来。 */
.mole-card {
  position: relative;
  z-index: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 7%;
  border-radius: 22%;
  background: var(--whack-card);
  box-shadow:
    0 3px 0 rgba(0, 0, 0, 0.1),
    0 7px 12px rgba(0, 0, 0, 0.18),
    inset 0 0 0 2px rgba(255, 255, 255, 0.85);
  transform: rotate(-1.5deg);
  pointer-events: none;
}
.mole-card img {
  /* 尺寸跟洞走：手机 ~90px，桌面 ~150px；卡片再往外扩 7% 留白 */
  height: auto;
  max-height: min(calc(100% - 12px), 76cqmin);
  width: auto;
  max-width: 76cqmin;
  aspect-ratio: 1;
  object-fit: contain;
  pointer-events: none;
  filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.16));
}
.mole-emoji {
  font-size: clamp(30px, min(7vh, 12vw), 56px);
  line-height: 1;
}

/* 名签：小木牌（带两个钉子），不再是一颗白胶囊 */
.mole-en {
  position: absolute;
  left: 50%;
  bottom: 1%;
  transform: translateX(-50%) rotate(-1.5deg);
  z-index: 4;
  padding: 1px 9px;
  border-radius: 7px;
  border: 2px solid var(--whack-sign-edge);
  background: var(--whack-sign);
  color: var(--whack-ink);
  font-weight: var(--fw-strong);
  font-size: clamp(10px, 12cqmin, 20px);
  line-height: 1.35;
  white-space: nowrap;
  max-width: 96%;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow:
    0 2px 0 rgba(0, 0, 0, 0.14),
    inset 0 -2px 0 rgba(0, 0, 0, 0.05);
  pointer-events: none;
}
.mole-en::before,
.mole-en::after {
  content: "";
  position: absolute;
  top: 50%;
  width: 3px;
  height: 3px;
  margin-top: -1.5px;
  border-radius: 50%;
  background: var(--whack-sign-edge);
  opacity: 0.8;
}
.mole-en::before {
  left: 3px;
}
.mole-en::after {
  right: 3px;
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
    transform: translateY(52%) scale(0.94, 0.9);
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

/* 命中冲击环 */
.ring {
  position: absolute;
  left: 50%;
  top: 40%;
  width: 46%;
  aspect-ratio: 1;
  border-radius: 50%;
  border: 3px solid rgba(255, 255, 255, 0.92);
  z-index: 4;
  pointer-events: none;
  animation: ring-out 0.45s ease-out forwards;
}
@keyframes ring-out {
  from {
    opacity: 0.95;
    transform: translate(-50%, -50%) scale(0.45);
  }
  to {
    opacity: 0;
    transform: translate(-50%, -50%) scale(1.5);
  }
}

/* +1 飘字 */
.gain {
  position: absolute;
  left: 50%;
  top: 24%;
  z-index: 5;
  transform: translateX(-50%);
  font-weight: var(--fw-strong);
  font-size: clamp(14px, min(2.6vh, 4vw), 22px);
  color: var(--star-gold);
  text-shadow: 0 1px 0 rgba(0, 0, 0, 0.18);
  pointer-events: none;
  animation: gain-up 0.72s ease-out forwards;
}
@keyframes gain-up {
  0% {
    opacity: 0;
    transform: translate(-50%, 6px) scale(0.8);
  }
  25% {
    opacity: 1;
    transform: translate(-50%, 0) scale(1.1);
  }
  100% {
    opacity: 0;
    transform: translate(-50%, -22px) scale(1);
  }
}

/* 连击徽章 */
.combo {
  position: absolute;
  right: 10px;
  top: 10px;
  z-index: 5;
  padding: 2px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.94);
  color: var(--whack-ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-small);
  box-shadow: var(--shadow-soft);
}
.combo-enter-active,
.combo-leave-active {
  transition: transform 0.18s, opacity 0.18s;
}
.combo-enter-from,
.combo-leave-to {
  opacity: 0;
  transform: scale(0.8) translateY(4px);
}

/* 回声气泡：贴在场地下沿居中，盖住底部一排名签也不影响答题（收音时不接新点击） */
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

/* 拍中的小星屑 */
.stars {
  position: absolute;
  left: 50%;
  top: 18%;
  width: 0;
  height: 0;
  pointer-events: none;
  opacity: 0;
  z-index: 4;
}
.hole.bonked .stars {
  opacity: 1;
}
.stars i {
  position: absolute;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--star-gold);
}
.hole.bonked .stars i {
  animation: star-out 0.55s ease-out forwards;
}
.stars i:nth-child(1) {
  --dx: -34px;
  --dy: -16px;
}
.stars i:nth-child(2) {
  --dx: 30px;
  --dy: -22px;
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
.stars i:nth-child(6) {
  --dx: -44px;
  --dy: -34px;
  --dy2: 0;
  width: 5px;
  height: 5px;
}
.stars i:nth-child(7) {
  --dx: 42px;
  --dy: -4px;
  width: 5px;
  height: 5px;
}
.stars i:nth-child(8) {
  --dx: 6px;
  --dy: -60px;
  width: 5px;
  height: 5px;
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
  /* 一排九洞时格子「窄而高」：洞按短边（宽）算只有 80px，动物跟着缩小认不出。
     横屏把土堆放宽到 118%（相邻土堆轻微压边，像一整条土埂），并整体抬到竖向中段，
     上方草地留出纵深，不再是一条贴底的土墙 */
  .pit {
    bottom: 16%;
  }
  .mound {
    width: 118%;
  }

  .tuft {
    display: none;
  }
  .echo-slot {
    bottom: 4px;
  }
}

/* 低端机/省电模式：去掉升起、抖动、星屑与呼吸，只留拍中那一下缩放 */
@media (prefers-reduced-motion: reduce) {
  .field.hit {
    animation: none;
  }
  .mole-body,
  .hole.bonked .mole-body,
  .hole.dipped .mole-body {
    animation: none;
  }
  .hole.bonked .mole-body {
    opacity: 0.35;
  }
  .stars,
  .ring,
  .gain {
    display: none;
  }

}
</style>