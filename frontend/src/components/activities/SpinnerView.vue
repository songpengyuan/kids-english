<script setup lang="ts">
/**
 * 转盘复习（spinner）—— 登记表外首例代码事件（见 docs/ACTIVITY-VARIANTS.md）。
 *
 * 玩法口径（2026-11-02 调整：先开口、后推进）：
 *  · 点「转一转」→ 转盘高速旋转减速，顶部固定指针停到本课某词；
 *  · 停下**不主动朗读**：先展示词图，让孩子自己点麦克风大声读出来；
 *  · 孩子完成一次录音（计一次今日开口尝试）后，才出现「下一转」，进入下一词；
 *  · 一轮内每个词恰好转到一次（洗牌队列依次取，不重复）；
 *  · 全部词读完后按完成度结算，满分 3 星（纯复习、不判对错）。
 *  · 右上角小喇叭是自愿示范：孩子想先听标准发音时可点，默认不自动播。
 *
 * 舞台契约（与其他玩法一致）：emit done / progress / total / home；
 * 示范发音走 speak(word.en, { lessonId, wordId })，缺失预生成 mp3 时回退浏览器 TTS。
 * 2026-12 L16 样板课：改沉浸式 GameHud + 嘉年华浅色底，与单词炮/打地鼠同一套回家手感。
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { speak, speakText } from "../../services/speech";
import { sfxCorrect, sfxTap } from "../../services/effects";
import { celebrate } from "../../services/effects";
import { emitSpeakAttempted, emitWordSeen } from "../../domain";
import { useGameFeedback } from "../../composables/useGameFeedback";
import { useMascot } from "../../composables/useMascot";
import { shuffleWith } from "../../utils/quizSession";
import { createRecorder, recorderSupported } from "../../utils/speechScore";
import type { Phrase, Word } from "../../data/lessons";
import { inviteCue } from "../../utils/actionCue";
import GameHud from "./GameHud.vue";
import {
  RotateCw,
  Volume2,
  Mic,
  Square,
  ChevronRight,
  ThumbsUp,
} from "@lucide/vue";
import BaseButton from "../ui/BaseButton.vue";
import type { ActivityEmits } from "../../types";

const props = defineProps<{ words: Word[]; phrases?: Phrase[] }>();
const mascot = useMascot();
const emit = defineEmits<ActivityEmits>();

const feedback = useGameFeedback();

const total = computed(() => props.words.length);
watch(total, () => emit("total", total.value), { immediate: true });
/** 词数较多时只保留双色扇区，避免 12 词起（每扇区 30°）在小圆盘上图文挤成一团；
 *  当前词卡承担详情。l16 的 12 词正好卡在 30°/扇区，图片和单词会互相压住，
 *  所以边界从「> 12」收到「>= 12」 */
const dense = computed(() => total.value >= 12);

/** 一轮访问队列（洗牌：同一轮内每个词只出现一次）；扇区视觉顺序仍按 words 原始顺序 */
const queue = ref<Word[]>(shuffleWith(props.words));
/** 已完成（孩子读完并点下一转）的词数；转盘目标 = queue[doneCount] */
const doneCount = ref(0);
const current = ref<Word | null>(null);
const visited = ref<Set<string>>(new Set());
const rotation = ref(0);
const spinning = ref(false);
const imgFail = ref<Record<string, boolean>>({});

/** 本词录音状态：idle 待开口 / listening 录音中 / done 已完成一次录音 */
type MicPhase = "idle" | "listening" | "done";
const micPhase = ref<MicPhase>("idle");
const micBlocked = ref(false);
const canRecord = recorderSupported();

let recorder: ReturnType<typeof createRecorder> | null = null;
let settleTimer: ReturnType<typeof setTimeout> | null = null;
let spinTimer: ReturnType<typeof setTimeout> | null = null;
let recTimer: ReturnType<typeof setTimeout> | null = null;

onBeforeUnmount(() => {
  if (settleTimer) clearTimeout(settleTimer);
  if (spinTimer) clearTimeout(spinTimer);
  if (recTimer) clearTimeout(recTimer);
  if (recorder) recorder.release();
});

const seg = computed(() => (total.value ? 360 / total.value : 360));
/** 已完成数量 → 顶栏进度 0-100（孩子读完一词才推进一格） */
const pct = computed(() => Math.round((doneCount.value / total.value) * 100));
watch(pct, (v) => emit("progress", v));

const finished = computed(() => doneCount.value >= queue.value.length);
const isLast = computed(() => doneCount.value + 1 >= queue.value.length);

/** 圆盘交替底色（奇偶扇区）：品牌浅底 / 卡片底，模板内联 var()，无硬编码色值 */
const wheelBg = computed(() => {
  const parts: string[] = [];
  for (let i = 0; i < total.value; i++) {
    const from = i * seg.value;
    const to = (i + 1) * seg.value;
    parts.push(`${i % 2 === 0 ? "var(--brand-soft)" : "var(--card-bg)"} ${from}deg ${to}deg`);
  }
  return `conic-gradient(from 0deg, ${parts.join(", ")})`;
});

/** 扇区标签定位：先转到扇区中心角；内层再反向抵消，文字保持正向可读。
 *  水平居中（translateX）与角度抵消分两层，避免 transform 矩阵顺序把居中带偏。 */
function sectorStyle(i: number) {
  const center = i * seg.value + seg.value / 2;
  return { transform: `rotate(${center}deg)` };
}
function labelStyle(i: number) {
  const center = i * seg.value + seg.value / 2;
  return { transform: `rotate(${-center}deg)` };
}

function spin() {
  if (spinning.value || finished.value) return;
  const target = queue.value[doneCount.value];
  if (!target) return;
  const i = props.words.findIndex((w) => w.id === target.id);
  if (i < 0) return;
  sfxTap();
  spinning.value = true;

  const center = i * seg.value + seg.value / 2;
  // 单调递增累计角度：向上取整到整圈 + 多转 5 整圈。
  // CSS rotate 与 conic-gradient 同为顺时针、固定指针在正上方 0°：扇区静态中心
  // 位于 center，圆盘需再顺时针转到 (360−center)，使 center + rotation ≡ 0 (mod 360)，
  // 目标扇区中心才正对顶部指针（写成 +center 会镜像到对称扇区 j = total−1−i）。
  const targetAngle = (360 - center) % 360;
  rotation.value = Math.ceil(rotation.value / 360) * 360 + 360 * 5 + targetAngle;

  spinTimer = setTimeout(() => {
    spinning.value = false;
    current.value = target;
    visited.value.add(target.id);
    emitWordSeen({ lessonId: target.lessonId, wordId: target.id, activity: "spinner" });
    // 停下不主动发音：重置到待开口，等孩子自己点麦克风
    micPhase.value = "idle";
    micBlocked.value = false;
  }, 1900);
}

/** 点一下开始录，再点一下结束；最多 5 秒自动收尾，避免孩子忘记停止 */
async function onMicTap() {
  if (micPhase.value === "listening") {
    await stopListening();
    return;
  }
  if (!canRecord) {
    micBlocked.value = true;
    return;
  }
  try {
    if (!recorder) recorder = createRecorder();
    await recorder.start();
    micPhase.value = "listening";
    micBlocked.value = false;
    if (recTimer) clearTimeout(recTimer);
    recTimer = setTimeout(() => void stopListening(), 5000);
  } catch {
    micBlocked.value = true;
    micPhase.value = "idle";
  }
}

async function stopListening() {
  if (recTimer) {
    clearTimeout(recTimer);
    recTimer = null;
  }
  if (!recorder) {
    micPhase.value = "idle";
    return;
  }
  const url = await recorder.stop();
  if (url) {
    // 仅用于判定"是否真的录到声音"，不在转盘回放；立即释放 ObjectURL，不入库不上传
    URL.revokeObjectURL(url);
    micPhase.value = "done";
    emitSpeakAttempted({ activity: "spinner", lessonId: current.value?.lessonId, wordId: current.value?.id });
    const combo = feedback.correct("读得真棒！", "Well read!");
    sfxCorrect(combo);
    mascot.cheerEn(); // 乐鸟用英文夸一句（说完一词的正反馈）
  } else {
    micPhase.value = "idle";
  }
}

/** 孩子读完 → 进入下一词；最后一词读完 → 结算（满分 3 星，无对错） */
function advance() {
  if (!current.value) return;
  sfxTap();
  doneCount.value++;
  current.value = null;
  micPhase.value = "idle";
  if (doneCount.value >= queue.value.length) {
    settleTimer = setTimeout(() => {
      celebrate();
      emit("done", 3);
    }, 900);
  }
}

/** 自愿示范：想先听标准发音时点喇叭，默认不自动播 */
function replay() {
  if (current.value) speak(current.value.en, { lessonId: current.value.lessonId, wordId: current.value.id });
}

const micLabel = computed(() => {
  if (micPhase.value === "listening") return "正在录…再点一下结束";
  if (micPhase.value === "done") return "读完啦，点下一转";
  return "点麦克风，大声读出来";
});

const tipText = computed(() =>
  current.value ? "大声读出这个词，读完点下一转" : "转一转，先自己大声读出指针指到的单词"
);
const invite = computed(() => (current.value ? inviteCue(props.phrases, current.value.en) : null));
/** 先开口说词；点「一起做动作」才听 Can you …，避免句子抢在开口前面。 */
const inviteOpen = ref(false);
watch(current, () => {
  inviteOpen.value = false;
});
function playInvite() {
  const line = invite.value;
  if (!line) return;
  inviteOpen.value = true;
  void speakText(line.en);
}
</script>

<template>
  <div class="spinner view view--game">
    <div class="spinner-hud">
      <GameHud :done="doneCount" :total="total" label="转盘" @home="emit('home')" />
      <p class="spin-tip" data-testid="spin-tip">
        <Mic v-if="current" class="k-ico tip-ico" />
        <RotateCw v-else class="k-ico tip-ico" />
        {{ tipText }}
      </p>
    </div>

    <div class="board view-body" :class="{ speaking: !!current }">
      <div class="wheel-wrap" :class="{ dense }">
        <!-- 顶部固定指针 -->
        <div class="pointer" aria-hidden="true" />
        <div
          class="wheel"
          :class="{ spinning }"
          :style="{ transform: `rotate(${rotation}deg)`, background: wheelBg }"
        >
          <div
            v-for="(w, i) in words"
            :key="w.id"
            class="sector"
            :style="sectorStyle(i)"
          >
            <div class="sector-pos">
              <span class="sector-label" :class="{ hit: visited.has(w.id) }" :style="labelStyle(i)">
                <img
                  v-if="!dense && !imgFail[w.id] && w.image"
                  class="sector-img"
                  loading="lazy"
                  decoding="async"
                  :src="w.image"
                  :alt="w.en"
                  @error="imgFail[w.id] = true"
                />
                <span v-else class="sector-emoji">{{ w.emoji }}</span>
                <span class="sector-word">{{ w.en }}</span>
              </span>
            </div>
          </div>
          <div class="hub" aria-hidden="true">
            <RotateCw class="hub-ico" />
          </div>
        </div>
      </div>

      <!-- 停词阶段：词卡 + 麦克风合成一组「说出来」面板，屏上只有这一个主动作。
           停词后**不再出现「转一转」**——转盘结果已经出来了，再转一次只会把同一个词
           重新转一遍（spin 的目标恒为 queue[doneCount]），对孩子是纯干扰。 -->
      <div v-if="current" class="say">
        <!-- 整张词卡就是一个点读目标（P3 点词卡=读这个词 + P2 可点区 ≥52px）：
            原来只有卡角一个 34×34 的小喇叭能点，5 岁孩子瞄不准。 -->
        <BaseButton variant="plain"
          type="button"
          class="current"
          :aria-label="`再听一遍 ${current.en}`"
          @click="replay"
        >
          <div class="current-art">
            <img
              v-if="!imgFail[current.id] && current.image"
              :src="current.image"
              :alt="current.en"
              @error="imgFail[current.id] = true"
            />
            <span v-else class="current-emoji">{{ current.emoji }}</span>
          </div>
          <div class="current-text">
            <div class="current-row">
              <!-- 喇叭只剩"这里可以点"的视觉提示，不再单独承担点按 -->
              <span class="current-speak" aria-hidden="true">
                <Volume2 class="k-ico" />
              </span>
              <span class="current-en">{{ current.en }}</span>
            </div>
            <span class="current-zh">{{ current.zh }}</span>
          </div>
        </BaseButton>
        <p v-if="micPhase === 'done'" class="say-ok" aria-live="polite">说得棒！</p>
        <BaseButton variant="plain" v-if="invite" type="button" class="invite-btn" @click="playInvite">一起做动作</BaseButton>
        <p v-if="inviteOpen && invite" class="current-cue">{{ invite.zh }}</p>

        <!-- 麦克风不可用：不阻塞，提示直接读 + 可继续 -->
        <div v-if="micBlocked || !canRecord" class="mic-blocked">
          <p class="blocked-tip">🎤 麦克风不可用，看着词大声读出来就好</p>
          <BaseButton variant="plain" class="next-btn" data-haptic @click="advance">
            {{ isLast ? "完成" : "下一转" }}<ChevronRight class="k-ico" />
          </BaseButton>
        </div>

        <template v-else>
          <div class="mic-row">
            <BaseButton variant="plain"
              class="mic"
              :class="{ live: micPhase === 'listening' }"
              :aria-label="micPhase === 'listening' ? '结束录音' : '开始说话'"
              @click="onMicTap"
            >
              <Square v-if="micPhase === 'listening'" class="k-ico" />
              <Mic v-else class="k-ico" />
            </BaseButton>
            <BaseButton variant="plain" v-if="micPhase === 'done'" class="next-btn" data-haptic @click="advance">
              <ThumbsUp class="k-ico" />
              {{ isLast ? "完成" : "下一转" }}<ChevronRight class="k-ico" />
            </BaseButton>
          </div>
          <p class="mic-label">{{ micLabel }}</p>
        </template>
      </div>

      <!-- 起转阶段：屏上只有「转一转」，没有词卡与麦克风。
           提示 + 按钮必须包成一组，否则横屏 flex row 下两者会各自成为独立列、按钮漂到最右。 -->
      <div v-else class="idle">
        <p class="idle-hint">转盘停到哪个词，就大声读出来</p>
        <BaseButton variant="plain" class="spin-btn" :disabled="spinning || finished" data-haptic @click="spin">
          <RotateCw :class="{ spinning: spinning }" class="btn-ico" />
          {{ spinning ? "转动中…" : finished ? "完成啦" : "转一转" }}
        </BaseButton>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 嘉年华底：奶油画布 + 两团柔光（取消高饱和竖条纹和木台，让圆盘成为唯一主角） */
.spinner {
  position: relative;
  align-items: stretch;
  gap: 0;
  padding: 0;
  overflow: hidden;
  background:
    radial-gradient(46% 40% at 14% 16%, color-mix(in srgb, var(--brand-bright) 36%, transparent) 0%, transparent 72%),
    radial-gradient(40% 36% at 88% 22%, color-mix(in srgb, var(--orange) 24%, transparent) 0%, transparent 70%),
    radial-gradient(90% 60% at 50% 100%, color-mix(in srgb, var(--spin-sky-a) 70%, transparent) 0%, transparent 70%),
    linear-gradient(180deg, var(--spin-sky-b) 0%, var(--spin-sky-c) 50%, var(--spin-sky-d) 100%);
}
.spinner > * {
  position: relative;
  z-index: 1;
}
.spinner-hud {
  flex: none;
  display: flex;
  flex-direction: column;
  gap: clamp(4px, 1vh, 10px);
  padding:
    max(12px, env(safe-area-inset-top))
    max(16px, env(safe-area-inset-right))
    0
    max(16px, env(safe-area-inset-left));
  z-index: 3;
}
.spin-tip {
  margin: 0 auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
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
.tip-ico { color: var(--brand); flex: none; }

.board {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gap-m);
  min-height: 0;
  padding:
    clamp(8px, 1.6vh, 16px)
    max(16px, env(safe-area-inset-right))
    max(16px, env(safe-area-inset-bottom))
    max(16px, env(safe-area-inset-left));
}
/* 停词阶段：圆盘与词卡收紧成一个整体，把屏幕中段让给「说出来」这一组 */
.board.speaking {
  gap: var(--gap-s);
}
/* 起转阶段：提示 + 转一转按钮成组，窄屏居中一列，横屏占右列 */
.idle {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gap-s);
  width: 100%;
  min-width: 0;
}

.wheel-wrap {
  position: relative;
  /* 圆盘直径：手机由 62vw 决定（≈242px，与旧版一致）；iPad/桌面加高度项与
     560px 上限放大（iPad 竖 476px、横 430px、桌面 504px），不再被 300px 卡死 */
  width: min(56vh, 62vw, 560px);
  aspect-ratio: 1;
  flex: none;
}
.pointer {
  position: absolute;
  top: -2px;
  left: 50%;
  transform: translateX(-50%);
  width: 0;
  height: 0;
  border-left: 12px solid transparent;
  border-right: 12px solid transparent;
  border-top: 20px solid var(--orange);
  z-index: 3;
  filter: drop-shadow(0 2px 2px rgba(0, 0, 0, 0.18));
}
.wheel {
  position: absolute;
  inset: 0;
  border-radius: 50%;
  overflow: hidden;
  /* 奶油外圈 + 细描边 + 悬浮投影：像一枚被托起来的转盘玩具 */
  box-shadow:
    0 0 0 clamp(5px, 1.2vh, 9px) var(--card-bg),
    0 0 0 calc(clamp(5px, 1.2vh, 9px) + 2px) var(--line),
    0 14px 30px rgba(60, 46, 30, 0.16);
  transition: transform 1.9s cubic-bezier(0.12, 0.82, 0.18, 1);
  will-change: transform;
}
.wheel:not(.spinning) {
  transition: none;
}

.sector {
  position: absolute;
  inset: 0;
  transform-origin: center;
}
.sector-pos {
  position: absolute;
  top: 9%;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  justify-content: center;
}
/* 扇区：教材小图在上、单词在下，紧凑排在外沿一圈。
   外移到 top:9%（半径更大、圆周间隔更宽）+ 小图收到 30px，
   避免 9 个扇区图文互相重叠（旧版 top:13%、图 44px、标签宽 92px 必挤）。 */
.sector-label {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  color: var(--white);
  line-height: 1.1;
}
.sector-img {
  width: 38px;
  height: 38px;
  object-fit: contain;
  border-radius: 7px;
}
.sector-emoji {
  font-size: 24px;
  line-height: 1;
}
.sector-word {
  font-size: 11px;
  font-weight: var(--fw-mid);
  white-space: nowrap;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}
.sector-label.hit .sector-word { color: var(--brand-deep); }

/* 多词课时（如 19 词的 l11）：圆盘外沿只保留双色交替，图文详情由下方当前词卡展示 */
.wheel-wrap.dense .sector-img,
.wheel-wrap.dense .sector-word { display: none; }
.wheel-wrap.dense .sector-emoji {
  font-size: 15px;
  opacity: 0.82;
}

.hub {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 58px;
  height: 58px;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  display: flex;
  align-items: center;
  justify-content: center;
  border: 4px solid var(--card-bg);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--brand-dark);
  z-index: 2;
}
.hub-ico { width: 26px; height: 26px; }

/* 宽屏（iPad 竖/横屏、分屏、桌面）：圆盘放大后扇区图文/中心按钮/指针同步放大，
   保持「沿圆周一圈、互不重叠」的比例（放大系数 ≤ 圆盘放大系数）。
   只改「值」不改结构，符合 DESIGN_SYSTEM §11.4「改值用 600」；
   手机横屏由后置 max-height:480px 档覆盖回压缩值。 */
@media (min-width: 600px) {
  .sector-img {
    width: clamp(38px, 7vh, 64px);
    height: clamp(38px, 7vh, 64px);
    border-radius: clamp(7px, 1.4vh, 12px);
  }
  .sector-emoji { font-size: clamp(24px, 5.4vh, 44px); }
  .sector-word { font-size: clamp(11px, 2.2vh, 18px); }
  .wheel-wrap.dense .sector-emoji { font-size: clamp(15px, 3.2vh, 26px); }
  .hub {
    width: clamp(58px, 8vh, 92px);
    height: clamp(58px, 8vh, 92px);
  }
  .hub-ico {
    width: clamp(26px, 4vh, 42px);
    height: clamp(26px, 4vh, 42px);
  }
  .pointer {
    border-left-width: clamp(12px, 1.6vh, 18px);
    border-right-width: clamp(12px, 1.6vh, 18px);
    border-top-width: clamp(20px, 2.6vh, 30px);
  }
}

/* 停词阶段的操作组：词卡在上、麦克风紧贴在下，全屏只有这一处可点 */
.say {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gap-s);
  width: 100%;
}
.current {
  display: flex;
  align-items: center;
  gap: var(--gap-m);
  background: var(--sk-gloss), var(--card-bg);
  border: 2px solid var(--line);
  border-radius: var(--radius);
  padding: var(--gap-m);
  padding-bottom: calc(var(--gap-m) + var(--sk-depth-sm));
  min-height: 112px;
  min-width: min(88vw, 380px);
  max-width: min(92vw, 420px);
  justify-content: center;
  /* 整卡即按钮：软胶词卡，整张可按听标准发音 */
  font: inherit;
  color: inherit;
  box-shadow: 0 var(--sk-depth-sm) 0 var(--line), var(--sk-shadow);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: transform 0.1s, box-shadow 0.1s;
}
.current:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--line);
}
.current:focus-visible {
  outline: 2px solid var(--blue);
  outline-offset: 2px;
}
.current-art {
  width: 84px;
  height: 84px;
  display: flex;
  align-items: center;
  justify-content: center;
  flex: none;
  /* 图片解码完成前的暖底占位（同 QuizView） */
  background: var(--media-bg);
  border-radius: var(--radius-s);
}
.current-art img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}
.current-emoji { font-size: var(--fs-emoji-l); }
.current-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.current-row {
  display: flex;
  align-items: center;
  gap: var(--gap-s);
}
/* 喇叭现在是"卡片可点"的视觉提示（整卡可点，见模板注释），不再是独立按钮：
   位置/尺寸保留，避免整卡布局跳动 */
.current-speak {
  border: none;
  background: var(--sk-gloss), var(--brand-soft);
  color: var(--brand-deep);
  border-radius: var(--radius-pill);
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
}
.current-en {
  /* 停词后词本身是焦点：升到 hero 级（宽度不足时由 clamp 的 vw 项兜底） */
  font-size: var(--fs-hero);
  font-weight: var(--fw-strong);
  color: var(--ink);
  line-height: 1.15;
}
.current-zh {
  font-size: var(--fs-body);
  color: var(--ink-soft);
}
.invite-btn {
  min-height: 52px;
  padding: 10px 16px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--sk-gloss), var(--brand-soft);
  color: var(--brand-deep);
  font-size: var(--fs-body);
  font-weight: var(--fw-mid);
  box-shadow: 0 var(--sk-depth-sm) 0 color-mix(in srgb, var(--brand-deep) 30%, transparent), var(--sk-shadow);
  cursor: pointer;
  transition: transform 0.1s, box-shadow 0.1s;
}
.invite-btn:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 color-mix(in srgb, var(--brand-deep) 30%, transparent);
}
.say-ok {
  margin: 0;
  padding: 6px 14px;
  border-radius: 999px;
  background: var(--spin-ok-bg);
  color: var(--spin-ok-ink);
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  box-shadow: 0 3px 0 rgba(47, 107, 31, 0.2);
  animation: anim-pop 0.3s ease;
}
.current-cue {
  margin: 0;
  padding: 6px 14px;
  border-radius: 999px;
  background: var(--sk-gloss), var(--tip-face);
  color: var(--tip-ink);
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  text-align: center;
  box-shadow: 0 3px 0 rgba(122, 88, 46, 0.18);
}
.idle-hint {
  margin: 0;
  padding: clamp(4px, 0.8vh, 8px) clamp(10px, 2.4vw, 16px);
  border-radius: 999px;
  /* 集市照片上 --ink-faint 会糊掉，跟单词炮提示同一张奶油牌 */
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow: 0 3px 0 var(--game-hud-edge);
  color: var(--game-hud-ink);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  text-align: center;
}

/* 麦克风与提示 */
.mic-row {
  display: flex;
  align-items: center;
  gap: var(--gap-m);
}
.mic {
  width: 68px;
  height: 68px;
  flex: none;
  border-radius: 50%;
  border: none;
  cursor: pointer;
  background: var(--sk-gloss), var(--orange);
  color: var(--on-tone);
  box-shadow: 0 var(--sk-depth) 0 var(--orange-dark), var(--sk-shadow);
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  transition: transform 0.1s, box-shadow 0.1s;
}
.mic .k-ico { width: 30px; height: 30px; }
.mic:active,
.mic.live {
  transform: translateY(calc(var(--sk-depth) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--orange-dark);
}
.mic.live {
  animation: mic-pulse 1s infinite;
}
@keyframes mic-pulse {
  0%,
  100% { outline: 5px solid rgba(255, 159, 67, 0.32); }
  50% { outline: 12px solid rgba(255, 159, 67, 0.14); }
}
.mic-label {
  margin: 0;
  font-weight: var(--fw-strong);
  color: var(--ink-soft);
  font-size: var(--fs-small);
}
.next-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: none;
  background: var(--sk-gloss), var(--ok);
  color: var(--white);
  font-weight: var(--fw-strong);
  font-size: var(--fs-btn);
  border-radius: var(--radius-pill);
  min-height: 52px;
  padding: var(--gap-s) var(--gap-l);
  cursor: pointer;
  box-shadow: 0 var(--press) 0 var(--ok-dark), var(--sk-shadow);
  transition: transform 0.1s, box-shadow 0.1s;
}
.next-btn .k-ico { width: 20px; height: 20px; }
.next-btn:active {
  transform: translateY(calc(var(--press) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--ok-dark);
}
.mic-blocked {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gap-s);
}
.blocked-tip {
  margin: 0;
  padding: clamp(4px, 0.8vh, 8px) clamp(10px, 2.4vw, 16px);
  border-radius: 999px;
  background: var(--sk-gloss), var(--game-hud-face);
  box-shadow: 0 3px 0 var(--game-hud-edge);
  text-align: center;
  font-weight: var(--fw-mid);
  color: var(--game-hud-ink);
  font-size: var(--fs-small);
}

.spin-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--gap-s);
  border: none;
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  font-weight: var(--fw-strong);
  font-size: var(--fs-btn);
  border-radius: var(--radius-pill);
  /* 主操作触控 ≥52（适配指南主操作下限 44，样板课统一抬到 52） */
  min-height: 52px;
  padding: var(--gap-s) var(--gap-l);
  cursor: pointer;
  box-shadow: 0 var(--press) 0 var(--brand-dark), var(--sk-shadow);
  transition: transform 0.1s, box-shadow 0.1s;
}
.spin-btn:active:not(:disabled) {
  transform: translateY(calc(var(--press) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--brand-dark);
}
.spin-btn:disabled {
  opacity: 0.55;
  cursor: default;
  box-shadow: none;
}
.btn-ico { width: 22px; height: 22px; }
.btn-ico.spinning { animation: spin-ico 0.9s linear infinite; }
@keyframes spin-ico {
  to { transform: rotate(360deg); }
}

/* iPad 横屏：圆盘和「说出来」并排。圆盘按高度收，词卡留在右侧，不被圆盘挤出屏幕。 */
@media (min-width: 768px) and (orientation: landscape) {
  .board {
    flex-direction: row;
    align-items: center;
    justify-content: center;
    gap: clamp(28px, 5vw, 64px);
  }
  .wheel-wrap {
    width: min(56vh, 42vw, 450px);
  }
  .say,
  .idle {
    width: min(380px, 36vw);
    flex: none;
    justify-content: center;
  }
}

/* 手机矮横屏（≤480px 高）：圆盘改由视口高度主导并整体压缩，
   否则 300px 圆盘 + 词卡 + 按钮会把底部按钮挤出视口（参照 QuizView/MatchView 矮横屏惯例）。 */
@media (max-height: 480px) {
  .spinner-head { margin-bottom: var(--gap-xs); }
  /* 矮横屏竖向只剩 ~250px：改成「圆盘在左、词卡+麦克风在右」的横排，
     否则竖排到底部提示会被切掉（740×360 实测）。 */
  .board { flex-direction: row; gap: var(--gap-l); }
  .wheel-wrap { width: min(34vh, 200px); }
  .sector-pos { top: 8%; }
  .sector-img { width: 24px; height: 24px; border-radius: 4px; }
  .sector-emoji { font-size: 17px; }
  .sector-word { font-size: 9px; }
  .hub { width: 40px; height: 40px; border-width: 2px; }
  .hub-ico { width: 20px; height: 20px; }
  /* 覆盖上方 600 档的放大值（手机横屏 ≥600 宽也会命中该档） */
  .wheel-wrap.dense .sector-emoji { font-size: 15px; }
  .pointer {
    border-left-width: 12px;
    border-right-width: 12px;
    border-top-width: 20px;
  }
  .say { width: auto; gap: 4px; }
  .idle { width: auto; gap: 4px; }
  .current {
    min-height: 52px;
    min-width: min(64vw, 300px);
    padding: 4px var(--gap-m);
    padding-bottom: calc(4px + var(--sk-depth-sm));
    gap: var(--gap-s);
  }
  .current-art { width: 44px; height: 44px; }
  .current-en { font-size: var(--fs-title); }
  .current-speak { width: 28px; height: 28px; }
  .mic { width: 52px; height: 52px; }
  .mic .k-ico { width: 22px; height: 22px; }
  .mic-label { font-size: var(--fs-small); line-height: 1.2; }
  .next-btn { padding: 6px var(--gap-m); }
  .spin-btn { padding: 6px var(--gap-m); }
  .btn-ico { width: 18px; height: 18px; }
}

@media (prefers-reduced-motion: reduce) {
  .wheel {
    transition: none;
  }
  .btn-ico.spinning,
  .mic.live {
    animation: none;
  }
}
</style>
