<script setup lang="ts">
/**
 * 听音选图（quiz）—— 2026-12-13 第二批游戏化：从「奶油页面里一张卡片」
 * 改成整屏林间空地，四张动物卡钉在空地上，乐乐鸟站在木牌旁等喂。
 *
 * 逻辑层没动（useQuizSession 出题/错题加赛/星级），换的是舞台与节奏：
 *  - 场景由 GameScene 统一铺（底图 + HUD + 提示木牌），页面顶栏让位；
 *  - 答对：图卡飞进鸟嘴（原「喂乐乐鸟」保留）→ 卡片弹起撒落叶 → 自动进下一题，
 *    不再要求孩子再点一次 "Next!"（与戳泡泡同节奏，5 岁孩子少一次决策）；
 *  - 答错：卡片抖一下、不发红消失，仍读他点的那张（错误不惩罚）。
 */
import { nextTick, onBeforeUnmount, ref, watch } from "vue";
import { speak } from "../../services/speech";
import { sfxCorrect, sfxTap, sfxWrong } from "../../services/effects";
import { useActivityRuntime } from "../../composables/useActivityRuntime";
import { useGameFeedback } from "../../composables/useGameFeedback";
import { useMascot } from "../../composables/useMascot";
import { useFlyToEl } from "../../composables/useFlyToEl";
import type { Word } from "../../data/lessons";
import { Volume2 } from "@lucide/vue";
import BaseSpeakWave from "../ui/BaseSpeakWave.vue";
import QuizFeedBird from "./QuizFeedBird.vue";
import GameScene from "./GameScene.vue";
import BaseButton from "../ui/BaseButton.vue";
import type { ActivityEmits } from "../../types";

const props = defineProps<{ words: Word[] }>();
const emit = defineEmits<ActivityEmits>();

const mascot = useMascot();
const feedback = useGameFeedback();
const imgFail = ref<Record<string, boolean>>({});

/* ---------- 喂乐乐鸟（2026-11-15 杠杆③ 皮肤首例，逻辑不动换皮） ----------
 * 舞台右上有实体鸟：答对 → 所点图卡抛物线飞入鸟嘴 → 鸟嚼两下；答错 → 鸟垂头。
 * 全局吉祥物浮层在 quiz 内退位（oopsVoice 纯语音），避免两只鸟同框。 */
const birdMood = ref<"idle" | "yum" | "oops">("idle");
const bird = ref<InstanceType<typeof QuizFeedBird> | null>(null);
const flyWord = ref<Word | null>(null);
const flyEl = ref<HTMLElement | null>(null);
const flyOne = useFlyToEl(flyEl);
let moodTimer: number | null = null;
let pressedEl: HTMLElement | null = null;

/** 组件卸载后不再推进（定时器统一登记，卸载时清掉） */
let disposed = false;
const timers = new Set<number>();
function later(fn: () => void, ms: number) {
  const t = window.setTimeout(() => {
    timers.delete(t);
    if (!disposed) fn();
  }, ms);
  timers.add(t);
}

function birdCenter(): { x: number; y: number } | null {
  const el = bird.value?.root;
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height * 0.45 }; // 鸟嘴偏上
}

async function feedBird(w: Word) {
  const from = pressedEl?.getBoundingClientRect();
  const to = birdCenter();
  if (from && to) {
    flyWord.value = w;
    await nextTick(); // fly-food 渲染出来才有元素可飞
    await flyOne(
      { x: from.left + from.width / 2, y: from.top + from.height / 2 },
      to,
      90
    );
    flyWord.value = null;
  }
  birdMood.value = "yum";
  if (moodTimer !== null) clearTimeout(moodTimer);
  moodTimer = window.setTimeout(() => (birdMood.value = "idle"), 1200);
}

const session = useActivityRuntime<Word>({
  activity: "quiz",
  source: "lesson",
  words: () => props.words,
  onProgress: (p) => emit("progress", p),
  onCorrect: async (w) => {
    const combo = feedback.correct();
    sfxCorrect(combo);
    // 掌握度落库由 domain 投影器消费 item_answered 完成（useActivityRuntime 上报）
    // 图卡飞入鸟嘴 → 鸟嚼 → 播单词音 → "太棒了"（串行不互相打断）
    await feedBird(w);
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
    mascot.cheerEn();
    // 喂完再留一拍让孩子看清"卡片弹起 + 落叶"，然后自动下一题
    later(advance, 950);
  },
  onWrong: async (picked) => {
    feedback.wrong();
    sfxWrong();
    // 鸟垂头；点错也播放所点单词的读音（孩子知道自己点的是什么）
    birdMood.value = "oops";
    if (moodTimer !== null) clearTimeout(moodTimer);
    moodTimer = window.setTimeout(() => (birdMood.value = "idle"), 800);
    await speak(picked.en, { lessonId: picked.lessonId, wordId: picked.id });
    // 教育语音先行，打气殿后（纯语音：舞台鸟已做视觉反应，浮层鸟退位）
    mascot.oopsVoice();
  },
  onExplore: (w) => {
    sfxTap();
    void speak(w.en, { lessonId: w.lessonId, wordId: w.id });
  },
});

const { q, total, wrongPicks, locked, pick, cleanup, inCatchUp, idx } = session;

/** 题目总数上报 → HUD 种子数（孩子知道一共要做几题） */
watch(total, () => emit("total", total.value), { immediate: true });

/** 收尾当前题并进下一题；最后一题则结算 */
function advance() {
  const r = session.next();
  if (r.done) emit("done", r.stars);
}

/** 顶部大喇叭正在发音：朗读期间显示声波动效（样式参考宝藏详情页） */
const speaking = ref(false);

/** 统一读题发音入口：置 speaking 状态 → speak → 结束清除（被打断也走 finally） */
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

function onPick(e: Event, opt: Word) {
  if (locked.value) return;
  if (wrongPicks.value.has(opt.id)) return;
  // 记住所点图卡：答对时它要飞进鸟嘴
  pressedEl = (e.currentTarget as HTMLElement) ?? null;
  // 发音统一交给 pick 回调（答对：先单词音再"太棒了"；答错：单词音）——避免互相打断
  pick(opt);
}

watch(
  () => idx.value,
  () => {
    birdMood.value = "idle"; // 新题：鸟回到待喂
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
  speaking.value = false;
  cleanup();
  if (moodTimer !== null) clearTimeout(moodTimer);
});
</script>

<template>
  <GameScene
    class="quiz"
    label="听音选图"
    :done="idx"
    :total="total"
    scene="/games/quiz/clearing.webp"
    :hint="inCatchUp ? '刚才卡住的词，再来挑战一次！' : '听一听，点正确的图片'"
    @home="emit('home')"
  >
    <template #bar>
      <BaseButton variant="plain" class="big-speaker anim-float" aria-label="再听一遍" title="再听一遍" @click="replay">
        <Volume2 class="k-ico" />
        <BaseSpeakWave v-if="speaking" size="lg" />
      </BaseButton>
      <!-- 喂乐乐鸟：答对的图卡飞进鸟嘴（2026-11-15 杠杆③ 皮肤首例） -->
      <QuizFeedBird ref="bird" :mood="birdMood" />
    </template>

    <!-- 飞行食物：所点图卡的迷你克隆，抛物线飞进鸟嘴（useFlyToEl 驱动） -->
    <div v-if="flyWord" ref="flyEl" class="fly-food" aria-hidden="true">
      <img v-if="flyWord.image && !imgFail[flyWord.id]" :src="flyWord.image" :alt="flyWord.en" />
      <span v-else>{{ flyWord.emoji }}</span>
    </div>

    <div v-if="q" class="options">
      <div
        v-for="opt in q.options"
        :key="opt.id"
        class="opt anim-pop"
        data-haptic
        :class="{
          right: locked && opt.id === q.target.id,
          wrong: wrongPicks.has(opt.id)
        }"
        @click="onPick($event, opt)"
      >
        <!-- 手作感：卡顶一小条和纸胶带，四张卡按位置轻微旋转 -->
        <span class="tape" aria-hidden="true"></span>
        <div class="pic">
          <!-- 颜色词（l11 听音选图等）：统一显示颜色圆圈，不用 emoji/图片
               （2026-10-26：颜色词的 emoji 有的是水果🍊不是圆，孩子易误解成"看图选水果"） -->
          <span v-if="opt.color" class="quiz-color-dot" :style="{ background: opt.color }"></span>
          <img
            v-else-if="!imgFail[opt.id] && opt.image"
            loading="lazy"
            decoding="async"
            :src="opt.image || undefined"
            :alt="opt.en"
            @error="imgFail[opt.id] = true"
          />
          <span v-else class="ph">{{ opt.emoji }}</span>
        </div>
        <div class="w">{{ opt.en }}</div>
        <!-- 答对：六片纸叶从卡片里撒出来（只做庆祝，不提示答案） -->
        <span class="spark" aria-hidden="true">
          <i v-for="n in 6" :key="n"></i>
        </span>
      </div>
    </div>
  </GameScene>
</template>

<style scoped>
/* 舞台铺满：四张卡占住整块空地，横屏一排四张。
   宽高都按"两行 4:5 纸卡"反推，避免手机竖屏把卡拉成两条窄长板。 */
.options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: clamp(10px, 1.6vh, 20px);
  width: 100%;
  max-width: min(100%, 900px, calc((100dvh - 270px) * 0.8));
}
.opt {
  position: relative;
  aspect-ratio: 4 / 5;
  border-radius: var(--radius);
  background: var(--sk-gloss), var(--quiz-card);
  box-shadow: 0 var(--sk-depth-sm) 0 rgba(122, 88, 46, 0.18), var(--sk-shadow);
  display: flex;
  flex-direction: column;
  align-items: center;
  cursor: pointer;
  overflow: hidden;
  border: 5px solid transparent;
  transition: border-color 0.2s, transform 0.14s, scale 0.12s;
  min-height: 0;
  min-width: 0;
  /* 手作纸卡：四张各歪一点点，像孩子贴在桌上的卡片 */
  transform: rotate(-0.8deg);
}
.opt:nth-child(2n) {
  transform: rotate(0.7deg);
}
.opt:nth-child(3n) {
  transform: rotate(0.3deg);
}
/* 按下压一下（scale 独立属性，不冲掉卡片的手作歪斜） */
.opt:active:not(.right):not(.wrong) {
  scale: 0.965;
}
.tape {
  position: absolute;
  top: -6px;
  left: 50%;
  width: clamp(44px, 34%, 96px);
  height: 14px;
  translate: -50% 0;
  rotate: -2deg;
  border-radius: 2px;
  background: rgba(255, 244, 214, 0.72);
  box-shadow: 0 1px 2px rgba(120, 92, 50, 0.22);
  pointer-events: none;
}
.pic {
  flex: 1;
  min-height: 0;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 图片解码完成前的暖底占位：否则首帧是深色空卡，弱网真机上孩子看到"图片时有时无" */
  background: var(--quiz-pic);
  border-radius: var(--radius-s);
  padding: clamp(4px, 1vh, 10px);
}
.pic img {
  max-width: 88%;
  max-height: 88%;
  width: auto;
  height: auto;
  object-fit: contain;
  pointer-events: none;
}
/* 颜色词选项：色圆（与 WordCard/连一一连一致，颜色即"图片"） */
.quiz-color-dot {
  width: clamp(44px, 22cqmin, 96px);
  height: clamp(44px, 22cqmin, 96px);
  border-radius: 50%;
  border: 3px solid var(--line);
  box-shadow: inset 0 -4px 8px rgba(0, 0, 0, 0.15);
  pointer-events: none;
}
.pic .ph {
  font-size: var(--fs-emoji-xl);
  line-height: 1;
}
.w {
  flex: none;
  width: 100%;
  text-align: center;
  font-weight: var(--fw-strong);
  letter-spacing: 0.5px;
  font-size: clamp(14px, min(2.6vh, 2vw), 24px);
  color: var(--quiz-ink);
  background: var(--quiz-label);
  padding: clamp(3px, 0.8vh, 7px) 4px;
  line-height: 1.15;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 答对：卡片弹起、绿边亮一下（不再变整块绿底，保持纸卡质感） */
.opt.right {
  border-color: var(--ok);
  animation: ocard-lift 0.45s ease-out;
  box-shadow:
    0 0 0 3px rgba(88, 204, 2, 0.28),
    var(--shadow-hard);
}
.opt.right .w,
.opt.wrong .w {
  background: transparent;
}
/* 答错：下沉一点、淡淡发红，不消失（错误不惩罚，也不靠排除法白拿答案）
   2026-12-17：抖动（shake-x）换成下沉（sink-fade）——抖动读起来是"撞坏了" */
.opt.wrong {
  border-color: var(--red);
  background: var(--quiz-bad);
  animation: sink-fade 0.16s var(--ease-out) both;
  opacity: 0.82;
}
@keyframes ocard-lift {
  0% {
    transform: rotate(-0.8deg) translateY(0) scale(1);
  }
  35% {
    transform: rotate(0deg) translateY(-10px) scale(1.04);
  }
  100% {
    transform: rotate(0deg) translateY(0) scale(1);
  }
}

/* 落叶：答对瞬间从卡片下沿撒出，0.7s 后消失 */
.spark {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
}
.opt.right .spark {
  opacity: 1;
}
.spark i {
  position: absolute;
  left: 50%;
  top: 58%;
  width: 10px;
  height: 10px;
  border-radius: 2px 10px 2px 10px;
  background: var(--leaf-warm);
  box-shadow: 0 1px 2px rgba(120, 80, 30, 0.3);
  transform: translate(-50%, -50%);
}
.opt.right .spark i {
  animation: leaf-out 0.72s ease-out forwards;
}
.spark i:nth-child(1) { --dx: -1; --dy: -0.9; }
.spark i:nth-child(2) { --dx: 0.2; --dy: -1.2; }
.spark i:nth-child(3) { --dx: 1; --dy: -0.8; }
.spark i:nth-child(4) { --dx: -0.8; --dy: 0.5; }
.spark i:nth-child(5) { --dx: 0.9; --dy: 0.6; }
.spark i:nth-child(6) { --dx: 0; --dy: 0.9; }
@keyframes leaf-out {
  0% {
    transform: translate(-50%, -50%) rotate(0deg) scale(1);
    opacity: 1;
  }
  100% {
    transform: translate(calc(-50% + var(--dx) * 92px), calc(-50% + var(--dy) * 92px)) rotate(220deg) scale(0.7);
    opacity: 0;
  }
}

/* 飞行食物（喂鸟）：屏幕坐标，层级压在所有场景元素之上 */
.fly-food {
  position: fixed;
  z-index: 30;
  width: 56px;
  height: 56px;
  left: -9999px; /* 首帧藏在屏外，flyOne 接管后再上屏 */
  top: -9999px;
  opacity: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.fly-food img,
.fly-food span {
  width: 100%;
  height: 100%;
  object-fit: contain;
  font-size: 34px;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  filter: drop-shadow(var(--shadow-chip));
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

/* 手机横屏（≤480px 高）：四张卡一排，竖向空间全给卡片 */
@media (max-height: 480px) {
  .options {
    grid-template-columns: repeat(4, 1fr);
    gap: var(--gap-s);
    /* 四张一排后高度成为约束：按视口高度反推网格宽度，
       否则 4:5 卡会顶出底边、词条被裁掉（844×390 实测） */
    max-width: min(100%, calc((100dvh - 165px) * 2.95));
  }
  .big-speaker {
    width: 52px;
    height: 52px;
    font-size: 24px;
  }
  .w {
    font-size: 12px;
    padding: 2px 2px;
  }
  .tape {
    height: 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .opt,
  .opt:nth-child(2n),
  .opt:nth-child(3n) {
    transform: none;
  }
  .spark {
    display: none;
  }
}
</style>