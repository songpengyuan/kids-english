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
import { Volume2 } from "@lucide/vue";
import { speak } from "../../services/speech";
import { celebrate, sfxPop, sfxTap, sfxWrong } from "../../services/effects";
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

/** 九个洞的位置（3×3）。四只地鼠按题号在九个洞里换位，避免答案总在同一个角。 */
const HOLE_COUNT = 9;
const FIELD_SLOTS = [0, 2, 6, 8, 1, 3, 5, 7, 4];

const bonked = ref<string | null>(null);
const dipped = ref<string | null>(null);
/** 答错教学的"正确答案"：金圈标出 + 读一遍（见 onWrong） */
const taught = ref<string | null>(null);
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
  onAttempt: () => emitSpeakAttempted({ activity: "whack" }),
  onSettle: () => later(advance, 700),
});
/** 回声兜底：识别卡住（个别机型 onend 不回调）时也要继续，不能把孩子锁死在这一题 */
const ECHO_SAFETY_MS = 5200;

const session = useQuizSession<Word>(() => props.words, {
  onProgress: (p) => emit("progress", p),
  onCorrect: (w, firstTry) => {
    combo.value += 1;
    feedback.correct("拍中啦！", "Nice hit!");
    sfxPop(combo.value);
    hapticSuccess();
    bonked.value = w.id;
    // 礼花是"全屏级"事件：连中 5 才配放（2 连太常见，放多了就不稀奇了）
    if (combo.value >= 5) celebrate();
    emitItemAnswered({
      lessonId: w.lessonId,
      wordId: w.id,
      correct: true,
      firstTry,
      activity: "whack",
      source: "lesson",
    });
    // 先让孩子听清标准音，再请他跟着说（回声里自己会播，别重复播两遍）
    const started = echo.say(w);
    if (started) {
      later(advance, ECHO_SAFETY_MS);
    } else {
      const shownAt = Date.now();
      void speak(w.en, { lessonId: w.lessonId, wordId: w.id }).finally(() => {
        // 读完等一小会儿就走，但这段时间里孩子一点就立刻翻页（useAdvanceSoon）
        soon.start(Math.max(0, 780 - (Date.now() - shownAt)));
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
      activity: "whack",
      source: "lesson",
    });
    dipped.value = picked.id;
    later(() => {
      if (dipped.value === picked.id) dipped.value = null;
    }, 620);
    // 答错教学（P0）：不再只"红一下就算了"——把正确答案用金圈标出来并读一遍。
    // 孩子要自己再拍一次正确的，才会翻页（这就是"点一下才继续"）。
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
const bonkedWord = computed(() => props.words.find((w) => w.id === bonked.value) ?? null);
const cue = computed(() => (bonkedWord.value ? actionCue(props.phrases, bonkedWord.value.en) : null));

watch(total, () => emit("total", total.value), { immediate: true });

function advance() {
  // 回声落定与兜底计时器可能都到点：只有"这一题还没翻页"才推进
  if (!bonked.value) return;
  soon.cancel();
  echo.cancel();
  taught.value = null;
  bonked.value = null;
  dipped.value = null;
  const r = session.next();
  if (r.done) emit("done", r.stars);
}

/** 答对之后"读完再走"，但这段时间孩子一点就立刻翻页 */
const soon = useAdvanceSoon(advance);

async function playTarget() {
  const t = q.value?.target;
  if (!t) return;
  speaking.value = true;
  try {
    // 后半局升级成短指令（Find the X），前半局仍是单词——
    // 同一套拍洞动作，从听词过渡到听懂指令（docs/gamification/03-l16.md）。
    const usePhrase = idx.value >= Math.ceil(total.value / 2);
    const line = usePhrase ? `Find the ${t.en}!` : t.en;
    await speak(line, { lessonId: t.lessonId, wordId: usePhrase ? undefined : t.id, ttsOnly: usePhrase });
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
  // 拍中之后的跟读不挡住下一只：再点一下草地或地鼠就继续
  if (bonked.value) {
    advance();
    return;
  }
  const w = wordAt(index);
  if (!w) {
    sfxTap();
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
  <div class="whack view view--game">
    <div v-if="q" class="field" :class="{ hit: Boolean(bonked) }">
      <!-- 场景：纸艺草地纹理铺满整屏 + 边角草叶（纯装饰，屏读忽略） -->
      <span class="tuft t1" aria-hidden="true"></span>
      <span class="tuft t2" aria-hidden="true"></span>

      <!-- 飘在草地上的花粉小点：给静止的场景一点呼吸感（纯装饰） -->
      <span class="motes" aria-hidden="true"><i v-for="m in 7" :key="m"></i></span>

      <!-- 场景内 HUD：回家 + 本局种子进度 + 玩法木牌；提示与喇叭也长在草地上 -->
      <div class="field-hud">
        <GameHud :done="idx" :total="total" label="打地鼠" @home="emit('home')" />
        <div class="prompt">
          <BaseButton variant="plain" class="big-speaker anim-float" aria-label="再听一遍" title="再听一遍" @click="replay">
            <Volume2 class="k-ico" />
            <BaseSpeakWave v-if="speaking" size="lg" />
          </BaseButton>
          <p class="tip">{{ idx >= Math.ceil(total / 2) ? "听指令，找出那一只" : "听一听，拍中钻出来的那一只" }}</p>
        </div>
      </div>

      <div class="field-grid">
      <div
        v-for="n in HOLE_COUNT"
        :key="n"
        class="hole"
        :class="{
          filled: Boolean(wordAt(n - 1)),
          bonked: wordAt(n - 1) && bonked === wordAt(n - 1)!.id,
          dipped: wordAt(n - 1) && dipped === wordAt(n - 1)!.id,
          'teach-ring': wordAt(n - 1) && taught === wordAt(n - 1)!.id        }"
      >
        <!-- pit：洞口正方形，边长 = min(格子宽, 格子高)。
             桌面宽屏格子是「宽而矮」，只按宽度算土堆就会撑破行、压到下一行；
             用 cqmin 让洞随短边收，横竖屏与桌面都不会串行 -->
        <span class="pit">
          <img class="mound" src="/games/whack/hole.webp" alt="" aria-hidden="true" />

          <BaseButton variant="plain"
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
          </BaseButton>

          <span v-if="wordAt(n - 1) && bonked === wordAt(n - 1)!.id" class="ring" aria-hidden="true"></span>
          <span v-if="wordAt(n - 1) && bonked === wordAt(n - 1)!.id" class="gain" aria-hidden="true">+1</span>
          <span class="stars" aria-hidden="true"><i v-for="s in 8" :key="s"></i></span>
        </span>
      </div>
      </div>

      <!-- 连中徽章：只在 ≥2 连时出现，别一上来就吵 -->
      <Transition name="combo">
        <div v-if="combo >= 2" class="combo" aria-live="polite">连中 {{ combo }} ✨</div>
      </Transition>
      <p
        v-if="bonked"
        class="action-cue action-cue--hit"
        aria-live="polite"
      >
        {{ cue ? cue.zh : "拍中啦！" }}
      </p>

      <!-- 回声：拍中之后请孩子说一遍（识别不可用时整块不渲染） -->
      <Transition name="echo">
        <EchoBubble
          v-if="echo.visible.value && echo.phase.value !== 'idle'"
          class="echo-slot"
          :phase="echo.phase.value"
          :word="echo.target.value"
          @click="advance"
        />
      </Transition>
    </div>
  </div>
</template>

<style scoped>
/* 沉浸式：整屏都是草地，页面不留白、不进卡片 */
.whack {
  gap: 0;
  padding: 0;
}
.field-hud {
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
/* 提示语做成插在草地上的一块小木牌：草地纹理太碎，白字直接压上去读不清 */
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

/* —— 草地：纸艺纹理铺满整屏 + 顶部光 + 暗角 —— */
.field {
  position: relative;
  flex: 1;
  min-height: 0;
  isolation: isolate;
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: clamp(4px, 1.2vh, 14px);
  /* iPad 横屏 env() 为 0 时也要有可见安全边界（≥16px），不能贴边 */
  padding:
    max(12px, calc(env(safe-area-inset-top) + clamp(8px, 1.6vh, 16px)))
    max(16px, calc(env(safe-area-inset-right) + clamp(10px, 2vw, 22px)))
    max(16px, calc(env(safe-area-inset-bottom) + clamp(10px, 1.8vh, 18px)))
    max(16px, calc(env(safe-area-inset-left) + clamp(10px, 2vw, 22px)));
  border-radius: 0;
  /* 草地：低饱和鼠尾草绿 + 晨光柔斑（原高饱和荧光绿太刺眼，和奶油纸卡打架） */
  background:
    linear-gradient(180deg, rgba(255, 253, 244, 0.42), rgba(255, 253, 244, 0) 36%),
    radial-gradient(ellipse 55% 40% at 18% 20%, rgba(255, 248, 222, 0.55), transparent 70%),
    radial-gradient(ellipse 45% 36% at 84% 62%, rgba(255, 246, 216, 0.36), transparent 70%),
    radial-gradient(ellipse 66% 40% at 50% 100%, rgba(110, 140, 90, 0.22), transparent 70%),
    linear-gradient(180deg, var(--whack-lawn-a) 0%, var(--whack-mound-a) 48%, var(--whack-lawn-c) 100%),
    var(--whack-turf);
  box-shadow: inset 0 -14px 36px rgba(72, 92, 58, 0.16);
  overflow: hidden;
  animation: none;
}
/* 九个洞：占满 HUD 以下的全部高度。
 * minmax(0,1fr)：横屏时格子高度不足，不能让行被地鼠撑开（否则三行叠在一起） */
.field-grid {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  grid-template-rows: repeat(3, minmax(0, 1fr));
  gap: clamp(2px, 1vh, 12px);
  /* 地鼠从洞里往上冒一段：给顶排留出冒头空间，不压到 HUD 木牌 */
  padding-top: clamp(10px, 2vh, 20px);
}
/* 顶部一层很淡的暗角：HUD 元件是奶油色，压在亮草地上需要一点对比才立得住 */
.field::after {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 22%;
  z-index: 0;
  background: linear-gradient(180deg, rgba(64, 82, 50, 0.12), rgba(64, 82, 50, 0));
  pointer-events: none;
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

/* 花粉：几颗极慢上浮的小光点，只做气氛，不抢注意力 */
.motes {
  position: absolute;
  inset: 0;
  z-index: 1;
  pointer-events: none;
  overflow: hidden;
}
.motes i {
  position: absolute;
  bottom: -6%;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: rgba(255, 250, 214, 0.9);
  box-shadow: 0 0 6px rgba(255, 246, 190, 0.8);
  opacity: 0;
  animation: mote-float 18s linear infinite;
}
.motes i:nth-child(1) { left: 8%; animation-delay: 0s; }
.motes i:nth-child(2) { left: 27%; animation-delay: 4.5s; }
.motes i:nth-child(3) { left: 46%; animation-delay: 9s; width: 4px; height: 4px; }
.motes i:nth-child(4) { left: 63%; animation-delay: 2s; }
.motes i:nth-child(5) { left: 78%; animation-delay: 12s; width: 6px; height: 6px; }
.motes i:nth-child(6) { left: 90%; animation-delay: 6.5s; }
.motes i:nth-child(7) { left: 35%; animation-delay: 15s; width: 4px; height: 4px; }
@keyframes mote-float {
  0% {
    transform: translate(0, 0) scale(0.9);
    opacity: 0;
  }
  12% {
    opacity: 0.8;
  }
  70% {
    opacity: 0.5;
  }
  100% {
    transform: translate(14px, -88vh) scale(1.1);
    opacity: 0;
  }
}

/* 边角草叶：纯 CSS 色瓣，不依赖 tuft.webp */
.tuft {
  position: absolute;
  z-index: 3;
  width: clamp(48px, 11vw, 96px);
  aspect-ratio: 1;
  pointer-events: none;
  opacity: 0.92;
  filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.18));
  background:
    radial-gradient(ellipse 28% 55% at 32% 58%, var(--whack-mound-a) 0 70%, transparent 72%),
    radial-gradient(ellipse 26% 52% at 50% 48%, var(--whack-mound-b) 0 70%, transparent 72%),
    radial-gradient(ellipse 28% 55% at 68% 58%, var(--whack-mound-c) 0 70%, transparent 72%);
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
/* 洞占格子的短边再放 24%：整屏之后每格又高又窄，只按短边算洞会显得很小、
   三排之间空得发慌；放大到 124% 相邻土堆刚好轻轻压边，像一整片连着的地鼠田 */
.pit {
  position: absolute;
  left: 50%;
  bottom: 4%;
  /* 桌面上格子很宽，124cqmin 会把土堆撑到 300px+，压成一整块泥；
     上限 240px，大屏留出草地纵深 */
  width: clamp(84px, 100cqmin, 230px);
  height: clamp(84px, 100cqmin, 230px);
  transform: translateX(-50%);
}
/* CSS 土堆兜底：hole.webp 缺失时仍有可辨的洞；有图时叠在上面 */
.pit::before {
  content: "";
  position: absolute;
  left: 50%;
  bottom: 6%;
  width: 88%;
  height: 42%;
  transform: translateX(-50%);
  border-radius: 50%;
  background:
    radial-gradient(ellipse 70% 55% at 50% 35%, var(--whack-hole-deep) 0%, var(--whack-hole-mid) 45%, var(--whack-hole-rim) 78%, var(--whack-hole-lip) 100%);
  box-shadow:
    inset 0 10px 14px rgba(0, 0, 0, 0.35),
    0 4px 0 rgba(0, 0, 0, 0.12);
  z-index: 0;
  pointer-events: none;
}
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
/* 按住地鼠先往里缩一点（scale 属性不冲掉冒头动画的 transform） */
.mole:active .mole-body {
  scale: 0.95;
}
/* 绝对定位铺满洞口上方（不用 height:100%，百分比在 flex 里会塌成几十像素） */
.mole-body {
  transition: scale 0.1s ease;
  position: absolute;
  left: 0;
  right: 0;
  /* 动物从洞口往上冒：收回到 14%（原 32% 会越过格子压到 HUD/上一排）；
     脚仍落在洞内深色区底部（素材里洞内到 13% 处） */
  top: -14%;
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
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow: 0 3px 0 var(--game-hud-edge);
  color: var(--game-hud-ink);
  font-weight: var(--fw-strong);
  font-size: var(--fs-body);
  text-align: center;
  pointer-events: none;
}
.action-cue--hit {
  background: var(--sk-gloss), var(--tip-face);
  color: var(--tip-ink);
  box-shadow: 0 4px 0 rgba(122, 88, 46, 0.22);
  animation: anim-pop 0.3s ease;
}
.combo-enter-from,
.combo-leave-to {
  opacity: 0;
  transform: scale(0.8) translateY(4px);
}

/* 回声气泡：贴在场地下沿居中。点气泡或再点草地都会接着玩，跟读不卡住下一只 */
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
  .field-hud {
    flex-direction: row;
    align-items: center;
    gap: var(--gap-s);
  }
  .prompt {
    margin-left: auto;
    gap: 8px;
  }
  .big-speaker {
    width: 44px;
    height: 44px;
    font-size: 21px;
  }
  .field-grid {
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

/* 顶部淡暗角：奶油 HUD 压在亮草地上更立得住 */
.field::after {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 22%;
  z-index: 0;
  background: linear-gradient(180deg, rgba(64, 82, 50, 0.12), rgba(64, 82, 50, 0));
  pointer-events: none;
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