<script setup lang="ts">
/**
 * 翻牌记忆（memory）—— 2026-12-13 第二批游戏化：从「奶油页面里的翻牌网格」
 * 改成整屏林地，卡片像贴在林间空地上的纸牌，配对成功盖一枚叶子章。
 *
 * 玩法逻辑一行没改（分组/配对/结算/发音全保留，单测也按原契约跑）：
 *  - 只换舞台（ActivityFrame：林地底 + HUD + 提示木牌）；
 *  - 进度从页内「3 / 12」换成外壳顶栏的星星路（ActivityFrame）；
 *  - 配对成功加一趟落叶 + 盖章，让"翻对了"有一眼可见的反馈。
 */
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { Motion } from "motion-v";
import { speak } from "../../services/speech";
import { sfxCorrect, sfxTap, sfxWrong } from "../../services/effects";
import { emitItemAnswered } from "../../domain";
import { useGameFeedback } from "../../composables/useGameFeedback";
import { SPRING } from "../../lib/motion";
import { shuffleWith } from "../../utils/quizSession";
import type { Word } from "../../data/lessons";
import ActivityFrame from "./ActivityFrame.vue";
import type { ActivityEmits } from "../../types";

const props = defineProps<{ words: Word[] }>();
const emit = defineEmits<ActivityEmits>();

const feedback = useGameFeedback();

interface Card {
  uid: string; // 唯一 id（同词图卡/词卡不同）
  wordId: string; // 配对依据
  kind: "img" | "word";
  word: Word;
}

/** 一组翻牌：4 对 = 8 张卡（图+词）。词多就分两组 */
interface Group {
  cards: Card[];
}

/** 组容量：≥8 词用 4 对/组；否则 3 对封顶、按词数减半。
 *  下限必须为 1：1 个词时 floor(1/2)=0，组数 ceil(1/0)=Infinity →
 *  buildGroups 同步死循环，标签页直接卡死（2026-11-06 审查 P0）。 */
const groupSize = computed(() =>
  props.words.length >= 8 ? 4 : Math.max(1, Math.min(3, Math.floor(props.words.length / 2)))
);

const groups = ref<Group[]>([]);
const groupIdx = ref(0);
const flipped = ref<string[]>([]); // 当前翻开未配对的卡 uid
const matchedUids = ref(new Set<string>()); // 已配对保留正面的卡
const wrongCount = ref(0);
const lockBoard = ref(false); // 翻错后翻回动画期间锁盘
const imgFail = ref<Record<string, boolean>>({});

const buildGroups = (): Group[] => {
  const picked = shuffleWith(props.words);
  const n = picked.length;
  if (!n) return [];
  // 均衡分组：组数 = ceil(词数/组容量)，余数逐组摊一个（9 词 → 3/3/3，
  // 10 词 → 4/3/3）。曾经"整除切片 + 丢弃余数"：9 词的组永远少练最后一个词；
  // 只保留余数又会出现"最后一组只有 1 对"的单薄局——摊开最稳。
  const g = Math.ceil(n / groupSize.value);
  const out: Group[] = [];
  let i = 0;
  for (let gi = 0; gi < g; gi++) {
    const size = Math.floor(n / g) + (gi < n % g ? 1 : 0);
    const slice = picked.slice(i, i + size);
    i += size;
    const cards: Card[] = slice.flatMap((w) => [
      { uid: `${w.id}-img`, wordId: w.id, kind: "img" as const, word: w },
      { uid: `${w.id}-word`, wordId: w.id, kind: "word" as const, word: w }
    ]);
    out.push({ cards: shuffleWith(cards) });
  }
  return out;
};

groups.value = buildGroups();

const groupCount = computed(() => groups.value.length);
const curGroup = computed(() => groups.value[groupIdx.value] || { cards: [] });
const totalPairs = computed(() => props.words.length);
const donePairs = computed(() => matchedUids.value.size / 2);
/** 当前组的对数：均衡分组下组间最多差 1 对，判定永远用当前组实际对数 */
const curPairs = computed(() => curGroup.value.cards.length / 2);
/** 全局累计已配对数（换组不清零：HUD 种子跨组单调递增，不回退） */
const solvedPairs = ref(0);
/** 提示木牌：多组时带上组号（HUD 只显示总进度，组的概念放这里说） */
const hint = computed(() =>
  groupCount.value > 1
    ? `第 ${groupIdx.value + 1}/${groupCount.value} 组 · 翻两张，找同一个单词的图和词`
    : "翻两张卡，找到同一个单词的图和词"
);

/** 网格列数：卡数决定（8 卡 4 列、6 卡 3 列、≤4 卡 2 列）。
 *  曾经固定 4 列，6 张卡时变成 4+2 排布、2 张卡时只占左半边，宽屏下尤其失衡。
 *  手机横屏（高 ≤480）竖向空间不够，由后置 CSS 矮屏档强制回 4 列（见样式注释）。 */
const gridCols = computed(() => {
  const pairs = curGroup.value.cards.length / 2;
  return pairs <= 2 ? 2 : Math.min(4, pairs);
});
/** 宽屏高度系数：卡宽高比 3/4，两行卡总高 ≈ 网宽×2/3（4 列）或 ≈ 网宽×8/9（3 列），
 *  用于按可视高度反推网格最大宽度，保证 iPad/桌面下放大的同时一屏装下不滚动。 */
const gridFit = computed(() => (gridCols.value === 3 ? 1.12 : 1.5));

watch(groupIdx, async () => {
  flipped.value = [];
  matchedUids.value = new Set();
  lockBoard.value = false;
});

watch(groupCount, () => emit("total", totalPairs.value), { immediate: true });

const stars = computed(() => {
  if (wrongCount.value <= 1) return 3;
  if (wrongCount.value <= 3) return 2;
  return 1;
});

watch(donePairs, async (n) => {  // HUD 种子口径是"已配对词数"，全课累计
  emit("progress", Math.round((solvedPairs.value / totalPairs.value) * 100));
  // 完成判定按"当前组实际对数"（曾经误用固定的 groupSize：
  // 10 词课最后一组只有 2 对，2 < 4 永远不结算，关卡卡死在最后一组）
  if (n < curPairs.value) return;
  // 本组配完
  await new Promise((r) => setTimeout(r, 900));
  if (groupIdx.value + 1 >= groupCount.value) {
    emit("done", stars.value);
    return;
  }
  groupIdx.value++;
});

async function flipCard(card: Card) {
  if (lockBoard.value) return;
  if (matchedUids.value.has(card.uid)) return;
  if (flipped.value.includes(card.uid)) return;
  sfxTap();
  flipped.value.push(card.uid);
  // 翻卡即发音：图卡、词卡都要读（音-图-形三重对应；曾经只有图卡出声）
  speak(card.word.en, { lessonId: card.word.lessonId, wordId: card.word.id });
  if (flipped.value.length < 2) return;

  const [a, b] = flipped.value.map((uid) => curGroup.value.cards.find((c) => c.uid === uid)!);
  if (a.wordId === b.wordId && a.kind !== b.kind) {
    // 配对成功：同词图+词
    matchedUids.value.add(a.uid);
    matchedUids.value.add(b.uid);
    solvedPairs.value++;
    flipped.value = [];
    const combo = feedback.correct("配对成功！", "It's a match!");
    sfxCorrect(combo);
    emitItemAnswered({
      lessonId: a.word.lessonId,
      wordId: a.word.id,
      correct: true,
      firstTry: true,
      activity: "memory",
      source: "lesson",
    });
    speak(a.word.en, { lessonId: a.word.lessonId, wordId: a.word.id });
  } else {
    // 配错：锁盘 1 秒后翻回
    lockBoard.value = true;
    wrongCount.value++;
    for (const card of [a, b]) {
      emitItemAnswered({
        lessonId: card.word.lessonId,
        wordId: card.word.id,
        correct: false,
        firstTry: false,
        activity: "memory",
        source: "lesson",
      });
    }
    feedback.wrong();
    sfxWrong();
    await new Promise((r) => setTimeout(r, 1000));
    flipped.value = [];
    lockBoard.value = false;
  }
}

onBeforeUnmount(() => {
  flipped.value = [];
  matchedUids.value = new Set();
});
</script>

<template>
  <ActivityFrame
    class="memory"
    label="翻牌记忆"
    :done="solvedPairs"
    :total="totalPairs"
    scene="/games/memory/floor.webp"
    :hint="hint"
    @home="emit('home')"
  >
    <div class="board">
      <div
        class="grid"
        :style="{
          gridTemplateColumns: `repeat(${gridCols}, minmax(0, 1fr))`,
          '--fit': gridFit
        }"
      >
        <div
          v-for="card in curGroup.cards"
          :key="card.uid"
          class="m-card"
          :class="{
            flipped: flipped.includes(card.uid) || matchedUids.has(card.uid),
            matched: matchedUids.has(card.uid),
            wrong: lockBoard && flipped.includes(card.uid)
          }"
          data-haptic
          @pointerdown="flipCard(card)"
        >
          <Motion
            class="inner"
            :initial="false"
            :animate="{ rotateY: flipped.includes(card.uid) || matchedUids.has(card.uid) ? 180 : 0 }"
            :transition="SPRING.flip"
          >
            <div class="back">?</div>
            <div class="face">
              <template v-if="card.kind === 'img'">
                <img
                  v-if="!imgFail[card.word.id] && card.word.image"
                  loading="lazy"
                  decoding="async"
                  :src="card.word.image"
                  :alt="card.word.en"
                  @error="imgFail[card.word.id] = true"
                />
                <span v-else class="ph">{{ card.word.emoji }}</span>
              </template>
              <span v-else class="word-text">{{ card.word.en }}</span>
              <!-- 配对成功：盖一枚叶子章（只在已配对卡上出现，答错不揭示） -->
              <span v-if="matchedUids.has(card.uid)" class="stamp" aria-hidden="true">✓</span>
            </div>
          </Motion>
          <!-- 配对瞬间撒出的纸叶 -->
          <span class="spark" aria-hidden="true">
            <i v-for="n in 6" :key="n"></i>
          </span>
        </div>
      </div>
    </div>
  </ActivityFrame>
</template>

<style scoped>
.board {
  width: 100%;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}
.grid {
  display: grid;
  /* 列数由脚本按卡数写入（8 卡 4 列 / 6 卡 3 列 / ≤4 卡 2 列），宽屏下排布更整齐。
     （不用 repeat(var(--cols))：CSS 变量在 repeat 计数位置各浏览器支持不稳。
     minmax(0,1fr) 而非 1fr：裸 1fr 有 min-content 地板，窄分屏（507px）下
     长单词卡把轨道顶出 ~1px/张（审计实报 9 张越界 9px）——归零地板让轨道严格等分） */
  gap: clamp(8px, 1.4vmin, 18px);
  width: 100%;
  /* 高度反推宽度：两行卡高 ≈ 网宽×2/3，留出 HUD + 提示后一屏装下 */
  max-width: min(100%, 900px, calc((100dvh - 250px) * var(--fit, 1.5)));
}
.m-card {
  position: relative;
  aspect-ratio: 3 / 4;
  perspective: 800px;
  cursor: pointer;
  /* 手作感：卡片各歪一点点（配对后扶正），像孩子散在桌上的纸牌 */
  transform: rotate(var(--tilt, 0deg));
  transition: scale 0.12s ease;
}
.m-card:active:not(.matched) {
  scale: 0.955;
}
.m-card:nth-child(4n + 1) { --tilt: -1.1deg; }
.m-card:nth-child(4n + 2) { --tilt: 0.8deg; }
.m-card:nth-child(4n + 3) { --tilt: 0.4deg; }
.m-card:nth-child(4n) { --tilt: -0.6deg; }
.m-card.matched { --tilt: 0deg; }
.inner {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  /* 翻牌旋转由 motion-v 的 <Motion> 弹簧驱动（SPRING.flip），不再用 CSS transition */
}
.back, .face {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
  border-radius: var(--radius);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 0 rgba(92, 68, 34, 0.28), 0 8px 16px rgba(60, 40, 16, 0.18);
}
/* 背面：深紫纸卡 + 米色问号（紫是翻牌记忆的玩法色，在棕色林地上辨识度最好）。
   叠一层很淡的斜纹 + 内虚线，像手作纸牌压出来的纹路，不是一块纯色塑料。 */
.back {
  background:
    radial-gradient(circle at 50% 34%, rgba(255, 255, 255, 0.18), transparent 62%),
    repeating-linear-gradient(45deg, rgba(255, 255, 255, 0.07) 0 7px, transparent 7px 14px),
    var(--purple);
  color: var(--white);
  font-size: var(--fs-title);
  font-weight: var(--fw-strong);
  outline: 2px dashed rgba(255, 255, 255, 0.42);
  outline-offset: -8px;
}
.face {
  background: var(--memory-card);
  border: 3px solid var(--game-card-line);
  transform: rotateY(180deg);
  padding: clamp(8px, 1.2vmin, 16px);
}
.face img, .face .ph {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  font-size: var(--fs-emoji-l);
}
.word-text {
  font-weight: var(--fw-strong);
  font-size: var(--fs-title);
  color: var(--memory-ink);
  text-align: center;
}
.m-card.matched .face {
  border-color: var(--leaf-cool);
  background: var(--memory-ok);
}
.m-card.wrong .face { border-color: var(--red); }

/* 叶子章：配对成功的确认标记 */
.stamp {
  position: absolute;
  right: 6%;
  bottom: 5%;
  width: clamp(18px, 3.4vmin, 30px);
  height: clamp(18px, 3.4vmin, 30px);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--sk-gloss), var(--leaf-cool);
  color: var(--white);
  font-size: clamp(11px, 2vmin, 18px);
  font-weight: var(--fw-strong);
  box-shadow: 0 2px 0 rgba(60, 90, 30, 0.35);
  animation: stamp-in 0.32s cubic-bezier(0.2, 1.6, 0.4, 1) both;
}
@keyframes stamp-in {
  0% { transform: scale(0.2) rotate(-24deg); opacity: 0; }
  100% { transform: scale(1) rotate(0deg); opacity: 1; }
}

/* 落叶：配对瞬间从卡面撒出 */
.spark {
  position: absolute;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  z-index: 2;
}
.m-card.matched .spark { opacity: 1; }
.spark i {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 9px;
  height: 9px;
  border-radius: 2px 9px 2px 9px;
  background: var(--leaf-warm);
  transform: translate(-50%, -50%);
}
.m-card.matched .spark i { animation: mleaf-out 0.66s ease-out forwards; }
.spark i:nth-child(2), .spark i:nth-child(5) { background: var(--sk-gloss), var(--leaf-cool); }
.spark i:nth-child(1) { --dx: -1; --dy: -1; }
.spark i:nth-child(2) { --dx: 0; --dy: -1.25; }
.spark i:nth-child(3) { --dx: 1; --dy: -0.9; }
.spark i:nth-child(4) { --dx: -0.9; --dy: 0.7; }
.spark i:nth-child(5) { --dx: 0.9; --dy: 0.7; }
.spark i:nth-child(6) { --dx: 0; --dy: 1.1; }
@keyframes mleaf-out {
  0% { transform: translate(-50%, -50%) rotate(0) scale(1); opacity: 1; }
  100% {
    transform: translate(calc(-50% + var(--dx) * 78px), calc(-50% + var(--dy) * 78px)) rotate(200deg) scale(0.6);
    opacity: 0;
  }
}

/* 宽屏（iPad 竖/横屏、分屏、桌面）：卡随舞台一起放大，
 * 字号也随手变大（只改值不改结构，符合 DESIGN_SYSTEM §11.4） */
@media (min-width: 600px) {
  .grid { gap: clamp(10px, 1.5vmin, 22px); }
  .word-text { font-size: clamp(20px, min(4vh, 3vw), 40px); }
  .face .ph { font-size: clamp(36px, min(9vh, 8vw), 72px); }
  .back { font-size: clamp(24px, min(5vh, 4vw), 44px); }
}

/* 手机矮横屏（≤480px 高）：卡高原由宽度驱动，两行会顶破底边 →
 * 统一回 4 列、卡压扁到 4:5，并按视口高度封顶网格宽度。 */
@media (max-height: 480px) {
  .grid {
    grid-template-columns: repeat(4, minmax(0, 1fr)) !important;
    max-width: min(680px, calc((100dvh - 150px) * 1.7));
    gap: var(--gap-s);
  }
  .m-card { aspect-ratio: 4 / 5; }
  .word-text { font-size: var(--fs-title); }
  .face .ph { font-size: var(--fs-emoji-l); }
  .back { font-size: var(--fs-title); }
}

@media (prefers-reduced-motion: reduce) {
  .m-card { --tilt: 0deg; }
  .spark { display: none; }
}
</style>