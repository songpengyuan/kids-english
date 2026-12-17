<script setup lang="ts">
/**
 * 彩虹单词炮（cannon）—— 孩子点名想要的「大炮打单词」。
 *
 * 听音四选一复用 useQuizSession；操作改为：转炮管瞄准 → 发射炮弹。
 * 点错只晃气球，不消失、无生命值与倒计时。空炮（没打中任何气球）只重听目标，不记错。
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { ChevronLeft, ChevronRight, Volume2 } from "@lucide/vue";
import { speak } from "../../services/speech";
import { celebrate, sfxAim, sfxFire, sfxPop, sfxTap, sfxWrong } from "../../services/effects";
import { hapticSuccess } from "../../services/haptics";
import { emitItemAnswered } from "../../domain";
import { useQuizSession } from "../../composables/useQuizSession";
import { useAdvanceSoon } from "../../composables/useAdvanceSoon";
import { useGameFeedback } from "../../composables/useGameFeedback";
import type { Phrase, Word } from "../../data/lessons";
import { actionCue } from "../../utils/actionCue";
import BaseSpeakWave from "../ui/BaseSpeakWave.vue";
import GameHud from "./GameHud.vue";
import BaseButton from "../ui/BaseButton.vue";
import type { ActivityEmits } from "../../types";

const props = defineProps<{ words: Word[]; phrases?: Phrase[] }>();
const emit = defineEmits<ActivityEmits>();

const feedback = useGameFeedback();

/**
 * 扇形四位：相对炮口的瞄准角（度），0=竖直向上，负左正右。
 * 角距 25°，大于 HIT_TOLERANCE×2，不会误打隔壁。
 */
const FAN_ANGLES = [-38, -13, 13, 38] as const;
const FAN_DELAYS = ["0s", "-0.8s", "-1.5s", "-2.2s"] as const;
/** 扇心在天空区底中（对准炮口），半径用 % 铺成上拱扇形 */
const FAN_CX = 50;
const FAN_CY = 92;
const FAN_RX = 44;
const FAN_RY = 62;

const BALLOON_HUES = ["rose", "sky", "sun", "mint"] as const;
const AIM_MIN = -52;
const AIM_MAX = 52;
const AIM_STEP = 8;
/** 瞄准锥：小于气球之间的最小角距，避免打中隔壁 */
const HIT_TOLERANCE = 12;
/** 松手后若靠近扇形位，轻吸附到精确角（长按途中不吸，免得卡在半路） */
const AIM_MAGNET = 7;
const SHELL_MS = 420;
/** 长按：先等一会再连转，节奏适合小手 */
const HOLD_DELAY_MS = 280;
const HOLD_EVERY_MS = 75;

const hitId = ref<string | null>(null);
const wobId = ref<string | null>(null);
/** 命中瞬间全屏闪一下 + 口头表扬，补足「啵」声太轻的手感 */
const hitFlash = ref(false);
const missCue = ref(false);
const firing = ref(false);
const shellFlying = ref(false);
/** 炮弹在天空层从炮口飞到落点（%），与气球同坐标系才像打中 */
const shellFlight = ref<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
const speaking = ref(false);
const combo = ref(0);
const imgFail = ref<Record<string, boolean>>({});
const reveal = ref<Word | null>(null);
/** 答错教学：金圈标出该打的那一颗（见 onWrong） */
const taught = ref<string | null>(null);
/** 0 = 竖直向上；负左正右（度） */
const aimDeg = ref(0);
const cue = computed(() => (reveal.value ? actionCue(props.phrases, reveal.value.en) : null));
let disposed = false;

/** 扇形极坐标 → 天空 %（与气球 slot 同一套）；放在 computed 前面避免 TDZ/HMR 半成品引用 */
function fanXY(angleDeg: number, radiusScale = 1) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: FAN_CX + Math.sin(rad) * FAN_RX * radiusScale,
    y: FAN_CY - Math.cos(rad) * FAN_RY * radiusScale,
  };
}

/** 瞄准线与气球同坐标系：从炮口伸到扇形弧，孩子能看见打哪一颗 */
const aimBeamStyle = computed(() => {
  const muzzle = fanXY(aimDeg.value, 0.1);
  return {
    left: `${muzzle.x}%`,
    top: `${muzzle.y}%`,
    "--aim-deg": `${aimDeg.value}deg`,
  };
});

/** 命中光晕跟着被打中的那颗气球（hitId → 扇形坐标） */
const haloStyle = computed(() => {
  const i = q.value?.options.findIndex((o) => o.id === hitId.value) ?? -1;
  if (i < 0) return {};
  const p = fanXY(angleOfSlot(i));
  return { left: `${p.x}%`, top: `${p.y}%` };
});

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
    feedback.correct("打中啦！", "Great shot!");
    sfxPop(combo.value);
    hapticSuccess();
    hitFlash.value = true;
    missCue.value = false;
    firing.value = true;
    hitId.value = w.id;
    reveal.value = w;
    // 全屏礼花只给 5 连（2 连太常见）
    if (combo.value >= 5) celebrate();
    emitItemAnswered({
      lessonId: w.lessonId,
      wordId: w.id,
      correct: true,
      firstTry,
      activity: "cannon",
      source: "lesson",
    });
    const shownAt = Date.now();
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id }).finally(() => {
      // 读完就走，但孩子一点就立刻翻页
      soon.start(Math.max(0, 1100 - (Date.now() - shownAt)));
    });
    later(() => {
      firing.value = false;
      hitFlash.value = false;
    }, 520);
  },
  onWrong: (picked) => {
    feedback.wrong();
    sfxWrong();
    combo.value = 0;
    missCue.value = true;
    later(() => {
      missCue.value = false;
    }, 900);
    emitItemAnswered({
      lessonId: picked.lessonId,
      wordId: picked.id,
      correct: false,
      firstTry: false,
      activity: "cannon",
      source: "lesson",
    });
    wobId.value = picked.id;
    later(() => {
      if (wobId.value === picked.id) wobId.value = null;
    }, 620);
    // 答错教学（P0）：金圈标出该打的那一颗，并把正确的词读一遍（playTarget 就是读它）
    const target = q.value?.target;
    if (target) taught.value = target.id;
    void playTarget();
  },
  onExplore: (w) => {
    sfxTap();
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
  },
});

const { q, total, locked, idx } = session;

watch(total, () => emit("total", total.value), { immediate: true });

/** 气球瞄准角 = 扇形位角度（与视觉扇弧一致） */
function angleOfSlot(i: number) {
  return FAN_ANGLES[(i + idx.value) % FAN_ANGLES.length];
}

function findAimedOption(): Word | null {
  if (!q.value) return null;
  let bestOpt: Word | null = null;
  let bestD = Infinity;
  q.value.options.forEach((opt, i) => {
    const d = Math.abs(angleOfSlot(i) - aimDeg.value);
    if (d <= HIT_TOLERANCE && d < bestD) {
      bestD = d;
      bestOpt = opt;
    }
  });
  return bestOpt;
}

function clampAim(deg: number) {
  return Math.max(AIM_MIN, Math.min(AIM_MAX, deg));
}

/** 松手吸附到最近扇形位，让「高亮 ≈ 打中」对小孩更直觉 */
function snapAimIfNear(deg: number) {
  let best = deg;
  let bestD = AIM_MAGNET + 1;
  for (const a of FAN_ANGLES) {
    const d = Math.abs(a - deg);
    if (d <= AIM_MAGNET && d < bestD) {
      bestD = d;
      best = a;
    }
  }
  return clampAim(best);
}

/** 转一步；到极限返回 false。音效只在真的转了才响。 */
function stepAim(dir: -1 | 1): boolean {
  if (locked.value || shellFlying.value) return false;
  const next = clampAim(aimDeg.value + dir * AIM_STEP);
  if (next === aimDeg.value) return false;
  aimDeg.value = next;
  sfxAim();
  return true;
}

let holdDelayId: number | null = null;
let holdEveryId: number | null = null;

function stopAimHold() {
  if (holdDelayId != null) {
    clearTimeout(holdDelayId);
    holdDelayId = null;
  }
  if (holdEveryId != null) {
    clearInterval(holdEveryId);
    holdEveryId = null;
  }
  if (!shellFlying.value) aimDeg.value = snapAimIfNear(aimDeg.value);
}

/** 点一下转一步；按住不放连转到极限 */
function startAimHold(dir: -1 | 1, e?: PointerEvent) {
  // jsdom 的 pointer 事件可能没有 button；真机只拦非主键
  if (e != null && typeof e.button === "number" && e.button !== 0) return;
  stopAimHold();
  e?.preventDefault?.();
  const el = e?.currentTarget as HTMLElement | undefined;
  if (el?.setPointerCapture && e?.pointerId != null) {
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      /* jsdom / 未按下时可能抛 */
    }
  }
  if (!stepAim(dir)) return;
  holdDelayId = window.setTimeout(() => {
    holdDelayId = null;
    holdEveryId = window.setInterval(() => {
      if (!stepAim(dir)) stopAimHold();
    }, HOLD_EVERY_MS);
  }, HOLD_DELAY_MS);
}

/** 在炮台附近左右拖：连续转炮，比连点按钮更适合小手 */
let dragLastX: number | null = null;
let dragSoundAt = 0;
function onAimPointerDown(e: PointerEvent) {
  if (locked.value || shellFlying.value) return;
  dragLastX = e.clientX;
  dragSoundAt = aimDeg.value;
  (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
}
function onAimPointerMove(e: PointerEvent) {
  if (dragLastX == null || locked.value || shellFlying.value) return;
  const dx = e.clientX - dragLastX;
  dragLastX = e.clientX;
  // 约 4px → 1°，拖过屏幕一半就能打到边角气球
  const next = clampAim(aimDeg.value + dx / 4);
  if (next === aimDeg.value) return;
  aimDeg.value = next;
  if (Math.abs(next - dragSoundAt) >= AIM_STEP) {
    dragSoundAt = next;
    sfxAim();
  }
}
function onAimPointerUp() {
  dragLastX = null;
  if (!shellFlying.value) aimDeg.value = snapAimIfNear(aimDeg.value);
}

function advance() {
  soon.cancel();
  taught.value = null;
  hitId.value = null;
  wobId.value = null;
  reveal.value = null;
  firing.value = false;
  shellFlying.value = false;
  const r = session.next();
  if (r.done) emit("done", r.stars);
}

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

function fire() {
  if (locked.value || hitId.value || shellFlying.value || !q.value) return;
  // 发射炮声（原先复用轻点 sfxTap，听不出"开炮"的分量）
  sfxFire();
  const aimed = findAimedOption();
  let endAngle = aimDeg.value;
  if (aimed) {
    const i = q.value.options.findIndex((o) => o.id === aimed.id);
    if (i >= 0) {
      endAngle = angleOfSlot(i);
      // 发射瞬间把炮口掰到目标，炮弹轨迹才贴气球
      aimDeg.value = endAngle;
    }
  }
  const start = fanXY(endAngle, 0.08);
  const end = aimed ? fanXY(endAngle, 1) : fanXY(endAngle, 1.2);
  shellFlight.value = { x0: start.x, y0: start.y, x1: end.x, y1: end.y };
  shellFlying.value = true;
  firing.value = true;
  later(() => {
    firing.value = false;
    shellFlying.value = false;
    shellFlight.value = null;
    if (!aimed) {
      // 空炮：不记错，再听一遍
      sfxWrong();
      void playTarget();
      return;
    }
    session.pick(aimed);
  }, SHELL_MS);
}

/**
 * 直接点气球就开炮（P0 手势兜底）。
 * 原来唯一的路是"转炮管 → 发射"，容差 12°、吸附 7°：不会瞄准的孩子会得到
 * "我明明点对了却没打中"——这是假失败，不是他答错。手指落在哪颗气球上，
 * 就把炮口掰到那颗再发射，容差问题对孩子消失。
 */
function onBalloonTap(i: number) {
  if (locked.value || hitId.value || shellFlying.value || !q.value) return;
  aimDeg.value = angleOfSlot(i);
  fire();
}

function slotOf(i: number) {
  const p = fanXY(angleOfSlot(i));
  const k = (i + idx.value) % FAN_DELAYS.length;
  return {
    left: `${p.x}%`,
    top: `${p.y}%`,
    animationDelay: FAN_DELAYS[k],
  };
}

function hueOf(i: number) {
  return `hue-${BALLOON_HUES[(i + idx.value) % BALLOON_HUES.length]}`;
}

watch(
  () => idx.value,
  () => {
    aimDeg.value = 0;
    const t = q.value?.target;
    if (!t) return;
    later(() => void playTarget(), 350);
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  disposed = true;
  stopAimHold();
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  session.cleanup();
});
</script>

<template>
  <div class="cannon view view--game" :class="{ 'is-hit': hitFlash, 'is-miss': missCue }">
    <div class="cannon-hud">
      <GameHud :done="idx" :total="total" label="单词炮" @home="emit('home')" />
      <div class="sky-row">
        <BaseButton variant="plain" class="big-speaker anim-float" aria-label="再听一遍" title="再听一遍" @click="replay">
          <Volume2 class="k-ico" />
          <BaseSpeakWave v-if="speaking" size="lg" />
        </BaseButton>
        <p class="tip" :class="{ ok: hitFlash, bad: missCue }">
          {{ hitFlash ? "打中啦！" : missCue ? "再瞄一下～" : "听一听，转炮管瞄准，再发射" }}
        </p>
        <span v-if="combo >= 2" class="combo" aria-live="polite">连中 {{ combo }} ✨</span>
      </div>
    </div>
    <span v-if="hitFlash && hitId" class="hit-halo" :style="haloStyle" aria-hidden="true" />

    <div v-if="q" class="sky view-body">
      <span class="clouds" aria-hidden="true">
        <i v-for="n in 4" :key="n"></i>
      </span>

      <div
        v-for="(opt, i) in q.options"
        :key="opt.id"
        class="balloon"
        :class="[
          hueOf(i),
          {
            hit: hitId === opt.id,
            wob: wobId === opt.id,
            right: hitId === opt.id,
            aimed: Math.abs(angleOfSlot(i) - aimDeg) <= HIT_TOLERANCE && !hitId,
            'teach-ring': taught === opt.id,
          },
        ]"
        :style="slotOf(i)"
        :aria-label="opt.en"
        :data-aim="angleOfSlot(i).toFixed(1)"
        role="button"
        tabindex="0"
        data-haptic
        @click="onBalloonTap(i)"
        @keydown.enter.prevent="onBalloonTap(i)"
        @keydown.space.prevent="onBalloonTap(i)"
      >
        <span class="balloon-body">
          <span class="pic">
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
        </span>
        <span class="string" aria-hidden="true"></span>
        <span class="burst" aria-hidden="true">
          <i v-for="n in 10" :key="n"></i>
        </span>
      </div>

      <Transition name="sticker">
        <div v-if="reveal" class="sticker" aria-hidden="true">
          <img
            v-if="!imgFail[reveal.id] && reveal.image"
            :src="reveal.image || undefined"
            :alt="reveal.en"
            @error="imgFail[reveal.id] = true"
          />
          <span v-else class="ph">{{ reveal.emoji }}</span>
          <span class="sticker-praise">打中啦！</span>
          <span class="sticker-en">{{ reveal.en }}</span>
          <span v-if="cue" class="sticker-cue">{{ cue.zh }}</span>
        </div>
      </Transition>

      <!-- 瞄准线 / 炮弹与气球同层，终点落在扇形弧上 -->
      <span
        v-if="!hitId"
        class="aim-beam"
        aria-hidden="true"
        :style="aimBeamStyle"
      />
      <span
        v-if="shellFlight"
        class="shell"
        aria-hidden="true"
        :style="{
          '--sx0': `${shellFlight.x0}%`,
          '--sy0': `${shellFlight.y0}%`,
          '--sx1': `${shellFlight.x1}%`,
          '--sy1': `${shellFlight.y1}%`,
        }"
      />
    </div>

    <div
      class="cannon-rig"
      :data-aim-deg="aimDeg"
      :style="{ '--aim-deg': `${aimDeg}deg` }"
    >
      <BaseButton variant="plain"
        type="button"
        class="aim-btn"
        data-haptic
        aria-label="炮管往左"
        :disabled="shellFlying || locked"
        @pointerdown="startAimHold(-1, $event)"
        @pointerup="stopAimHold"
        @pointercancel="stopAimHold"
        @lostpointercapture="stopAimHold"
      >
        <ChevronLeft class="k-ico" />
      </BaseButton>

      <div
        class="cannon-pad"
        :class="{ firing }"
        @pointerdown="onAimPointerDown"
        @pointermove="onAimPointerMove"
        @pointerup="onAimPointerUp"
        @pointercancel="onAimPointerUp"
      >
        <!-- 纯 CSS 炮：底座固定，只有炮管随 aimDeg 转（0°=竖直向上） -->
        <div class="cannon-stand" aria-hidden="true">
          <span class="base"></span>
          <span class="wheels"><i></i><i></i></span>
        </div>
        <div class="barrel-pivot">
          <span class="barrel">
            <span class="muzzle"></span>
          </span>
          <span v-if="firing" class="spray">
            <i v-for="n in 8" :key="n"></i>
          </span>
        </div>
      </div>

      <BaseButton variant="plain"
        type="button"
        class="aim-btn"
        data-haptic
        aria-label="炮管往右"
        :disabled="shellFlying || locked"
        @pointerdown="startAimHold(1, $event)"
        @pointerup="stopAimHold"
        @pointercancel="stopAimHold"
        @lostpointercapture="stopAimHold"
      >
        <ChevronRight class="k-ico" />
      </BaseButton>
    </div>

    <BaseButton variant="plain"
      type="button"
      class="fire-btn"
      data-haptic
      aria-label="发射"
      :disabled="shellFlying || locked || !!hitId"
      @click="fire"
    >
      发射！
    </BaseButton>
  </div>
</template>

<style scoped>
.cannon {
  position: relative;
  align-items: stretch;
  gap: 0;
  padding: 0;
  overflow: hidden;
  background:
    radial-gradient(ellipse 90% 40% at 50% 100%, var(--cannon-hill) 0%, transparent 55%),
    radial-gradient(circle at 18% 22%, rgba(255, 255, 255, 0.55) 0%, transparent 12%),
    radial-gradient(circle at 72% 18%, rgba(255, 255, 255, 0.45) 0%, transparent 10%),
    radial-gradient(120% 70% at 50% -10%, var(--cannon-sun) 0%, transparent 55%),
    var(--cannon-sky);
}
.cannon-hud {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: clamp(4px, 1vh, 10px);
  padding:
    max(10px, env(safe-area-inset-top))
    max(12px, env(safe-area-inset-right))
    0
    max(12px, env(safe-area-inset-left));
  z-index: 3;
}
.sky-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: clamp(8px, 2vw, 14px);
  flex-wrap: wrap;
}
.big-speaker {
  position: relative;
  width: clamp(52px, 12vw, 64px);
  height: clamp(52px, 12vw, 64px);
  border: 0;
  border-radius: 50%;
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow: 0 3px 0 var(--game-hud-edge);
  color: var(--game-hud-ink);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.big-speaker .k-ico {
  width: 28px;
  height: 28px;
}
.big-speaker:active {
  transform: translateY(2px) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--game-hud-edge);
}
.tip {
  margin: 0;
  padding: clamp(4px, 0.8vh, 8px) clamp(10px, 2.4vw, 16px);
  border-radius: 999px;
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow: 0 3px 0 var(--game-hud-edge);
  color: var(--game-hud-ink);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
}
.combo {
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--sk-gloss), var(--tip-face);
  color: var(--tip-ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-small);
  animation: anim-pop 0.35s ease;
  box-shadow: 0 3px 0 rgba(122, 88, 46, 0.18);
}
.tip.ok {
  background: var(--cannon-ok-bg);
  color: var(--cannon-ok-ink);
}
.tip.bad {
  background: var(--cannon-warn-bg);
  color: var(--cannon-warn-ink);
}
/* 命中光晕（P1：原来是一次全屏白闪 —— 整块屏亮 0.45s，对光敏感的孩子很刺，
 * 而且"闪全屏"传达的是"整个场景发生了大事"，其实只是这一颗气球破了。
 * 改成落在被打中那颗气球上的局部光晕：半径 ~110px、峰值不透明度 0.22、180ms 收场。 */
.hit-halo {
  position: absolute;
  z-index: 6;
  width: 230px;
  height: 230px;
  margin: -115px 0 0 -115px;
  pointer-events: none;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 250, 200, 0.34) 0%, rgba(255, 250, 200, 0.12) 42%, transparent 70%);
  animation: hit-halo 0.18s ease-out both;
}
@keyframes hit-halo {
  from { opacity: 0; transform: scale(0.55); }
  55% { opacity: 1; }
  to { opacity: 0; transform: scale(1.15); }
}
.cannon.is-hit .sky {
  filter: saturate(1.12);
}

.sky {
  position: relative;
  flex: 1;
  min-height: 0;
  width: 100%;
  overflow: hidden;
  padding-bottom: clamp(132px, 26vh, 180px);
}
.clouds {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.clouds i {
  position: absolute;
  width: clamp(48px, 12vw, 90px);
  height: clamp(22px, 5vw, 36px);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.55);
  opacity: 0.7;
}
.clouds i:nth-child(1) { left: 8%; top: 12%; }
.clouds i:nth-child(2) { left: 55%; top: 8%; width: 70px; }
.clouds i:nth-child(3) { left: 30%; top: 28%; opacity: 0.45; }
.clouds i:nth-child(4) { right: 10%; top: 22%; }

.balloon {
  position: absolute;
  width: clamp(96px, 22vw, 132px);
  transform: translate(-50%, -50%);
  border: 0;
  background: none;
  padding: 0;
  cursor: default;
  pointer-events: none;
  z-index: 2;
  animation: float-y 3.2s ease-in-out infinite;
}
@keyframes float-y {
  0%, 100% { transform: translate(-50%, -50%); }
  50% { transform: translate(-50%, calc(-50% - 8px)); }
}
.balloon-body {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 10px 10px 12px;
  border-radius: 50% 50% 46% 46%;
  background:
    radial-gradient(circle at 32% 28%, var(--balloon-shine) 0%, transparent 42%),
    var(--balloon-face);
  box-shadow:
    inset 0 -10px 0 rgba(0, 0, 0, 0.08),
    0 8px 0 rgba(0, 0, 0, 0.12);
  color: var(--cannon-ink);
}
.balloon.hue-rose { --balloon-face: var(--balloon-rose); --balloon-shine: var(--balloon-rose-shine); }
.balloon.hue-sky { --balloon-face: var(--balloon-sky); --balloon-shine: var(--balloon-sky-shine); }
.balloon.hue-sun { --balloon-face: var(--balloon-sun); --balloon-shine: var(--balloon-sun-shine); }
.balloon.hue-mint { --balloon-face: var(--balloon-mint); --balloon-shine: var(--balloon-mint-shine); }
.balloon.aimed .balloon-body {
  outline: 3px solid rgba(255, 255, 255, 0.95);
  outline-offset: 2px;
  box-shadow:
    inset 0 -10px 0 rgba(0, 0, 0, 0.08),
    0 8px 0 rgba(0, 0, 0, 0.12),
    0 0 0 6px rgba(255, 200, 80, 0.45);
}
.pic {
  width: clamp(44px, 12vw, 64px);
  height: clamp(44px, 12vw, 64px);
  border-radius: 50%;
  overflow: hidden;
  background: var(--cannon-card);
  display: grid;
  place-items: center;
  box-shadow: 0 2px 0 rgba(0, 0, 0, 0.08);
}
.pic img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: center;
}
.pic .ph {
  font-size: clamp(22px, 6vw, 32px);
  line-height: 1;
}
.pic .dot {
  width: 70%;
  height: 70%;
  border-radius: 50%;
}
.en {
  font-weight: var(--fw-strong);
  font-size: clamp(12px, 3.2vw, 16px);
  white-space: nowrap;
}
.string {
  display: block;
  width: 2px;
  height: 18px;
  margin: 0 auto;
  background: rgba(80, 60, 40, 0.35);
}
.burst {
  position: absolute;
  inset: 20% 20%;
  pointer-events: none;
  opacity: 0;
}
.balloon.hit .burst {
  opacity: 1;
}
.balloon.hit .burst i {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  animation: burst-out 0.5s ease-out forwards;
}
.balloon.hit .burst i:nth-child(1) { --dx: -42px; --dy: -28px; background: var(--burst-1); }
.balloon.hit .burst i:nth-child(2) { --dx: 38px; --dy: -32px; background: var(--burst-2); }
.balloon.hit .burst i:nth-child(3) { --dx: -28px; --dy: 24px; background: var(--balloon-sun); }
.balloon.hit .burst i:nth-child(4) { --dx: 34px; --dy: 20px; background: var(--burst-4); }
.balloon.hit .burst i:nth-child(5) { --dx: 0; --dy: -46px; background: var(--burst-5); }
.balloon.hit .burst i:nth-child(6) { --dx: -48px; --dy: 4px; background: var(--burst-6); }
.balloon.hit .burst i:nth-child(7) { --dx: 48px; --dy: 2px; background: var(--burst-7); }
.balloon.hit .burst i:nth-child(8) { --dx: 12px; --dy: 40px; background: var(--burst-5); }
.balloon.hit .burst i:nth-child(9) { --dx: -16px; --dy: -40px; background: var(--sk-gloss), var(--tip-face); }
.balloon.hit .burst i:nth-child(10) { --dx: 22px; --dy: -18px; background: var(--burst-8); }
@keyframes burst-out {
  to { transform: translate(var(--dx), var(--dy)); opacity: 0; }
}
.balloon.hit {
  animation: none;
  pointer-events: none;
}
.balloon.hit .balloon-body {
  animation: pop-gone 0.45s ease-out forwards;
}
@keyframes pop-gone {
  to { transform: scale(1.2); opacity: 0; }
}
.balloon.wob .balloon-body {
  animation: wob 0.55s ease;
}
@keyframes wob {
  20% { transform: rotate(-8deg) translateX(-4px); }
  40% { transform: rotate(8deg) translateX(4px); }
  60% { transform: rotate(-5deg); }
  80% { transform: rotate(5deg); }
}

.sticker {
  position: absolute;
  left: 50%;
  bottom: 28%;
  transform: translateX(-50%);
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: none;
}
.sticker img,
.sticker .ph {
  width: clamp(96px, 22vw, 140px);
  height: clamp(96px, 22vw, 140px);
  object-fit: contain;
  font-size: 72px;
  line-height: 1;
  filter: drop-shadow(0 6px 8px rgba(0, 0, 0, 0.18));
}
.sticker-praise {
  padding: 6px 16px;
  border-radius: 999px;
  background: var(--sk-gloss), var(--tip-face);
  color: var(--tip-ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
  box-shadow: 0 4px 0 rgba(122, 88, 46, 0.2);
  animation: anim-pop 0.35s ease;
}
.sticker-en,
.sticker-cue {
  padding: 4px 12px;
  border-radius: 999px;
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow: 0 3px 0 var(--game-hud-edge);
  color: var(--game-hud-ink);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
}
.sticker-cue {
  max-width: min(280px, 70vw);
  text-align: center;
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
}
.sticker-enter-active,
.sticker-leave-active {
  transition: opacity 0.28s ease, transform 0.28s ease;
}
.sticker-enter-from,
.sticker-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(16px) scale(0.78);
}

/* 底部：左旋 · 炮 · 右旋 */
.cannon-rig {
  position: absolute;
  left: 50%;
  bottom: calc(max(8px, env(safe-area-inset-bottom)) + 56px);
  transform: translateX(-50%);
  z-index: 6;
  display: flex;
  align-items: flex-end;
  gap: clamp(10px, 3vw, 20px);
}
.aim-btn {
  width: clamp(52px, 12vw, 64px);
  height: clamp(52px, 12vw, 64px);
  flex: none;
  border: 0;
  border-radius: 50%;
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow: 0 4px 0 var(--game-hud-edge);
  color: var(--game-hud-ink);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.aim-btn:active:not(:disabled) {
  transform: translateY(3px) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--game-hud-edge);
}
.aim-btn:disabled {
  opacity: 0.45;
}
.aim-btn .k-ico {
  width: 30px;
  height: 30px;
}

.cannon-pad {
  position: relative;
  width: clamp(132px, 36vw, 180px);
  height: clamp(110px, 20vh, 140px);
  flex: none;
  touch-action: none;
  cursor: grab;
}
.cannon-pad:active {
  cursor: grabbing;
}

/* 底座不转，炮管绕支点转 */
.cannon-stand {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 42%;
  z-index: 1;
  pointer-events: none;
}
.base {
  position: absolute;
  left: 50%;
  bottom: 28%;
  width: 62%;
  height: 58%;
  transform: translateX(-50%);
  border-radius: 18px 18px 12px 12px;
  background: var(--cannon-lever);
  box-shadow: 0 5px 0 var(--cannon-lever-edge), inset 0 2px 0 rgba(255, 255, 255, 0.45);
}
.wheels {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  justify-content: space-between;
  padding: 0 10%;
}
.wheels i {
  width: clamp(24px, 6.5vw, 34px);
  height: clamp(24px, 6.5vw, 34px);
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, var(--cannon-hub), var(--cannon-hub-deep));
  box-shadow: inset 0 0 0 4px var(--cannon-hub-rim), 0 2px 0 rgba(0, 0, 0, 0.2);
}

.barrel-pivot {
  position: absolute;
  left: 50%;
  bottom: 34%;
  width: 0;
  height: 0;
  z-index: 2;
  transform: rotate(var(--aim-deg, 0deg));
  transform-origin: center center;
  transition: transform 0.16s ease-out;
  pointer-events: none;
}
.barrel {
  position: absolute;
  left: 50%;
  bottom: 0;
  width: clamp(28px, 7vw, 36px);
  height: clamp(64px, 12vh, 86px);
  transform: translateX(-50%);
  border-radius: 14px 14px 8px 8px;
  background: var(--cannon-barrel);
  box-shadow:
    inset -5px 0 0 rgba(0, 0, 0, 0.14),
    inset 4px 0 0 rgba(255, 255, 255, 0.2),
    0 4px 0 var(--cannon-barrel-edge);
}
.muzzle {
  position: absolute;
  left: 50%;
  top: -6px;
  width: 118%;
  height: 14px;
  transform: translateX(-50%);
  border-radius: 8px;
  background: var(--cannon-wheel);
  box-shadow: inset 0 2px 0 rgba(255, 255, 255, 0.15);
}
.cannon-pad.firing .barrel {
  animation: recoil-barrel 0.32s ease;
}
@keyframes recoil-barrel {
  0%,
  100% {
    transform: translateX(-50%) translateY(0);
  }
  40% {
    transform: translateX(-50%) translateY(8px) scaleY(0.92);
  }
}

.aim-beam {
  position: absolute;
  width: 4px;
  height: min(52%, 280px);
  margin-left: -2px;
  transform: translateY(-100%) rotate(var(--aim-deg, 0deg));
  transform-origin: bottom center;
  border-radius: 999px;
  background: linear-gradient(180deg, rgba(255, 220, 80, 0.05), rgba(255, 200, 60, 0.7));
  box-shadow: 0 0 8px rgba(255, 200, 60, 0.35);
  opacity: 0.9;
  z-index: 1;
  pointer-events: none;
  transition: left 0.16s ease-out, top 0.16s ease-out, transform 0.16s ease-out;
}

.shell {
  position: absolute;
  left: var(--sx0);
  top: var(--sy0);
  width: 22px;
  height: 22px;
  margin: -11px 0 0 -11px;
  border-radius: 50%;
  background: var(--cannon-fire);
  box-shadow: 0 2px 0 rgba(0, 0, 0, 0.22), 0 0 10px rgba(255, 140, 80, 0.55);
  animation: shell-fly 0.42s cubic-bezier(0.2, 0.7, 0.3, 1) forwards;
  z-index: 5;
  pointer-events: none;
}
@keyframes shell-fly {
  0% {
    left: var(--sx0);
    top: var(--sy0);
    transform: scale(0.7);
    opacity: 1;
  }
  78% {
    opacity: 1;
    transform: scale(1.15);
  }
  100% {
    left: var(--sx1);
    top: var(--sy1);
    transform: scale(0.85);
    opacity: 0;
  }
}

.spray {
  position: absolute;
  left: 50%;
  bottom: clamp(58px, 11vh, 80px);
  width: 0;
  height: 0;
}
.spray i {
  position: absolute;
  left: 0;
  top: 0;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  animation: spray-up 0.48s ease-out forwards;
}
.spray i:nth-child(1) { --sx: -18px; --sy: -70px; background: var(--burst-1); }
.spray i:nth-child(2) { --sx: 8px; --sy: -84px; background: var(--burst-2); animation-delay: 0.03s; }
.spray i:nth-child(3) { --sx: 22px; --sy: -62px; background: var(--balloon-sun); animation-delay: 0.05s; }
.spray i:nth-child(4) { --sx: -6px; --sy: -96px; background: var(--burst-4); animation-delay: 0.02s; }
.spray i:nth-child(5) { --sx: -28px; --sy: -50px; background: var(--burst-6); animation-delay: 0.06s; }
.spray i:nth-child(6) { --sx: 30px; --sy: -48px; background: var(--burst-7); animation-delay: 0.04s; }
.spray i:nth-child(7) { --sx: 0; --sy: -110px; background: var(--burst-5); animation-delay: 0.01s; }
.spray i:nth-child(8) { --sx: 14px; --sy: -74px; background: var(--burst-8); animation-delay: 0.07s; }
@keyframes spray-up {
  0% { transform: translate(0, 0) scale(0.6); opacity: 1; }
  100% { transform: translate(var(--sx), var(--sy)) scale(1.2); opacity: 0; }
}

.fire-btn {
  position: absolute;
  left: 50%;
  bottom: max(8px, env(safe-area-inset-bottom));
  transform: translateX(-50%);
  z-index: 7;
  min-height: 52px;
  min-width: clamp(140px, 40vw, 200px);
  padding: 10px 22px;
  border: 0;
  border-radius: 999px;
  background: var(--sk-gloss), var(--cannon-fire-btn);
  color: var(--cannon-fire-ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-btn);
  box-shadow: 0 5px 0 var(--cannon-fire-edge);
  cursor: pointer;
}
.fire-btn:active:not(:disabled) {
  transform: translateX(-50%) translateY(4px) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--cannon-fire-edge);
}
.fire-btn:disabled {
  opacity: 0.5;
}

@media (min-width: 768px) and (orientation: landscape) {
  .balloon { width: clamp(120px, 15vw, 160px); }
  .sky { padding-bottom: clamp(140px, 28vh, 200px); }
}

@media (max-height: 480px) {
  .sky { padding-bottom: 118px; }
  .cannon-pad { height: 72px; width: 100px; }
  .balloon { width: 76px; }
  .cannon-rig { bottom: calc(max(6px, env(safe-area-inset-bottom)) + 48px); }
  /* 矮屏也保持 ≥52：5 岁手指不能靠缩小主按钮凑布局 */
  .fire-btn { min-height: 52px; padding: 8px 16px; }
}

@media (prefers-reduced-motion: reduce) {
  .balloon,
  .big-speaker,
  .barrel-pivot,
  .cannon-pad.firing .barrel,
  .shell,
  .spray i,
  .burst i {
    animation: none;
    transition: none;
  }
  .shell {
    opacity: 0;
  }
}
</style>
