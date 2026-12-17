<script setup lang="ts">
/**
 * 结算页（阶段 1-3：闯关/自由练习两套结算统一；2026-10-26 自由结算轻量化）。
 *
 * - 星星展示（1~3 星渐次弹出）；
 * - 闯关模式：第 N 关完成大徽章 + 玩法名 + 重玩提示，底部始终一个"下一步"动作；
 * - 今日目标首次达成：连击火焰横幅；
 * - 开宝箱（ChestReward）：只在闯关结算「开宝箱」出口点开才挂载
 *   （2026-10-19 产品口径：闯关完成不自动开箱，停在大画面，回地图走左上角 ←）；
 * - 自由练习结算（2026-10-26 轻量化）：孩子完成一个玩法后**只给一个动作**——
 *   「继续学」（toMenu 回课程菜单）。不再自动弹贝壳奖励、不再给"换组再练"等
 *   并列出口：下一步（换词群/下一玩法）回课程菜单自己选（菜单排序即学习路径），
 *   避免完成后面临多个选项不知所措（走查时"孩子不知道接下来做什么"的同类问题）。
 * - 底部动作：下一关/开宝箱/下一课（quest）、回菜单继续学（free），由父组件处理。
 */
import { Star } from "@lucide/vue";
import { onBeforeUnmount, onMounted, ref } from "vue";
import BasePathIcon from "../ui/BasePathIcon.vue";
import ChestReward from "../rewards/ChestReward.vue";
import BaseButton from "../ui/BaseButton.vue";
import { speak, speakText, speakZh } from "../../services/speech";
import { celebrate, sfxLevelClear, sfxStar, sfxWhoosh } from "../../services/effects";

const props = defineProps<{
  mode: "quest" | "free";
  stars: number;
  streakJustHit: boolean;
  streakDays: number;
  questLevel?: number;
  actName?: string;
  nextLevel?: { actKey: string; name: string } | null;
  nextLesson?: { id: string; title: string } | null;
  /** 闯关结算：本课玩法全部通关 → 宝箱关已解锁，给"开宝箱"出口（没有它最后一关没有任何下一步） */
  chestReady?: boolean;
  /** 广度宝箱可领：本课每个玩法都达到"算通关"的星数（song/talk ≥1，其余 ≥2）且没领过。
   *  与 chestReady 不是一档：主箱奖励"玩完了"，此箱奖励"练到位了"。 */
  breadthReady?: boolean;
  /** 本课全部玩法都已通关（"本课全部完成→下一课"接力必须以它为前提：
   *  曾经只判"没有下一关"就放行——重玩最后一关但全课没通关也误报"全部完成"） */
  lessonComplete?: boolean;
  /** 该玩法的星数上限（song 记 1 分封顶，别再提示"重玩可拿满 3 星"） */
  maxStars?: number;
  /** 短冒险下一关（样板课 ?adventure=1）：优先于「继续学」 */
  adventureNext?: { actKey: string; name: string } | null;
  /** 短冒险进度：第几关 / 共几关；完成时 done=true */
  adventureProgress?: { index: number; total: number; done: boolean } | null;
  /** 本轮运动员（完成时摆出来，点一下读名字） */
  adventureCast?: { id: string; en: string; emoji: string; image?: string | null; lessonId?: string }[];
  /** 谢幕句，例如 Yes! I can do it! 点一下和家长一起说 */
  finaleLine?: { en: string; zh: string } | null;
}>();

const emit = defineEmits<{
  goNextLevel: [];
  toMenu: [];
  goNextLesson: [];
  /** 开宝箱（闯关结算页直接领地图宝箱关的奖励；领取动作由父组件 markChest） */
  openChest: [];
  /** 领广度宝箱（父组件 markBreadthChest） */
  openBreadthChest: [];
  /** 短冒险：进下一关 */
  goAdventureNext: [];
  /** 短冒险收尾：再玩一轮（换阵容重开拼图） */
  replayAdventure: [];
}>();

/**
 * 宝箱收取完就卸载 —— ChestReward 通过 @done 通知（收取完成 / 点关闭）。
 * 之前这里没接 @done：收取后组件仍留在 collected 态，界面卡在"已收进宝藏罐"没法退出。
 * 仅闯关结算的「开宝箱」出口使用（自由练习结算已轻量化，不再挂贝壳奖励）。
 */
/** 闯关结算的宝箱关：点"开宝箱"才弹出（不自动打断大画面），领完由父组件标记已领取 */
const questChestOpen = ref(false);
const questChestClaimed = ref(false);
function onQuestChestDone() {
  questChestOpen.value = false;
  if (!questChestClaimed.value) {
    questChestClaimed.value = true;
    emit("openChest");
  }
}

/**
 * 广度宝箱（2026-12-17）：本课每个玩法都练到"算通关"的星数后额外给一箱。
 * 独立于主宝箱：重玩某一关把最后一个玩法刷到 2★ 时，下一关按钮也在场，
 * 所以它不能塞进上面那条 v-if/v-else 链里，否则会被"下一关"挤掉。
 */
const breadthChestOpen = ref(false);
const breadthChestClaimed = ref(false);
function onBreadthChestDone() {
  breadthChestOpen.value = false;
  if (!breadthChestClaimed.value) {
    breadthChestClaimed.value = true;
    emit("openBreadthChest");
  }
}

/* 点读（2026-11-14）：结算页此前全程哑巴——孩子不识字，星星数/下一步去哪
 * 都要用耳朵接收。结算出现时自动报星数；按钮点了念按钮名。
 * 音乐门自动放行：结算页没有背景歌（玩法与歌曲互斥）。 */
/** 结算音效定时器（逐星叮 + 小号角），离场时清掉避免响在别的页面 */
const soundTimers: number[] = [];
onMounted(() => {
  // 入场轻风声 → 每颗星按 0.28s 错峰"叮"一声（与 .star 弹出动画 --d 完全对齐）
  // → 全部弹完接小号角。星落有声音，孩子不看屏幕也知道自己拿了几颗。
  sfxWhoosh();
  const max = props.maxStars || 3;
  const earned = Math.max(0, Math.min(props.stars, max));
  for (let n = 1; n <= earned; n++) {
    soundTimers.push(window.setTimeout(() => sfxStar(n), Math.round(n * 280)));
  }
  if (earned > 0) {
    soundTimers.push(window.setTimeout(() => sfxLevelClear(earned), Math.round(earned * 280) + 180));
  }
  if (props.adventureProgress?.done) {
    celebrate();
    void speakZh(`冒险完成，获得 ${props.stars} 颗星`).finally(() => {
      // 报完星再念谢幕句，留给家长一起拍手
      if (props.finaleLine) window.setTimeout(() => void speakText(props.finaleLine!.en), 480);
    });
  } else {
    void speakZh(`真棒，获得 ${props.stars} 颗星`);
  }
});
onBeforeUnmount(() => {
  for (const t of soundTimers) clearTimeout(t);
  soundTimers.length = 0;
});
function say(text: string) {
  void speakZh(text);
}
function sayAnimal(animal: { en: string; lessonId?: string; id: string }) {
  void speak(animal.en, { lessonId: animal.lessonId, wordId: animal.id });
}
function sayFinale() {
  if (props.finaleLine) void speakText(props.finaleLine.en);
}
/** 防止"下一关/下一课"按钮重复点击导致连续跳转 */
const navClicked = ref(false);
function nav(fn: () => void) {
  if (navClicked.value) return;
  navClicked.value = true;
  fn();
}
</script>

<template>
  <div class="result view-body view-center" :class="{ finale: adventureProgress?.done }">
    <!-- 闯关：关卡完成大画面 -->
    <template v-if="mode === 'quest'">
      <div class="quest-done-badge anim-pop">第 {{ questLevel }} 关完成！</div>
      <div class="stars">
        <span
          v-for="n in maxStars || 3"
          :key="n"
          class="star"
          :class="{ dim: n > stars }"
          :style="{ '--d': n * 0.28 + 's' }"
        >
          <Star class="k-ico star-fill" />
        </span>
      </div>
      <h2>{{ actName }} · 获得 <span class="star-num">{{ stars }}</span> 颗星</h2>
      <p v-if="stars < 3 && maxStars !== 1" class="quest-total-stars">重玩可拿满 3 星</p>
      <!-- 今日目标首次达成：连击火焰横幅 -->
      <div v-if="streakJustHit" class="streak-banner anim-pop">
        <BasePathIcon name="flame" class="k-ico flame-ico" /> 今日目标达成！已连续 {{ streakDays }} 天
      </div>
      <!-- 闯关完成不开箱：停在大画面，只给一个"下一步"出口（返回地图走左上角 ←）。
           下一关不存在时依次接力：宝箱刚解锁 → 开宝箱；宝箱已领且全课通关 → 下一课。
           曾经最后一关 nextLevel 为 null 就什么都不给，宝箱解锁了孩子也不知道；
           也曾只判"没有下一关"就显示"全部完成"——重玩最后一关但全课没通关也误报。 -->
      <div v-if="nextLevel" class="btn-row">
        <BaseButton :disabled="navClicked" @click="say('下一关'); nav(() => emit('goNextLevel'))">
          下一关：<BasePathIcon :name="nextLevel.actKey" /> {{ nextLevel.name }} →
        </BaseButton>
      </div>
      <div v-else-if="chestReady && !questChestClaimed" class="btn-row">
        <BaseButton variant="green" @click="say('开宝箱'); questChestOpen = true">🎁 课程宝箱已解锁，开宝箱</BaseButton>
        <!-- 本关星级透传进宝箱：满星多 1 枚贝壳（奖励口径），也是"答得好有价格"的唯一可见处 -->
        <ChestReward v-if="questChestOpen" :stars="props.stars" @done="onQuestChestDone" />
      </div>
      <div v-else-if="lessonComplete && nextLesson" class="btn-row">
        <BaseButton variant="green" :disabled="navClicked" @click="say('下一课'); nav(() => emit('goNextLesson'))">
          本课全部完成 🎉 下一课：{{ nextLesson.title }} →
        </BaseButton>
      </div>
      <!-- 广度宝箱：与上面任何出口并列显示（重玩刷星时"下一关"也在场） -->
      <div v-if="breadthReady && !breadthChestClaimed" class="btn-row btn-row--breadth">
        <BaseButton variant="orange" @click="say('广度宝箱'); breadthChestOpen = true">
          🌟 每个玩法都练到 2 星！开广度宝箱
        </BaseButton>
        <ChestReward v-if="breadthChestOpen" :stars="3" flavor="breadth" @done="onBreadthChestDone" />
      </div>
    </template>

    <!-- 自由练习（轻量结算 2026-10-26）：星星反馈 + 连击横幅，底部只留一个动作
         「继续学」——不再自动弹贝壳奖励 / 不再并列"换组再练"等出口，
         孩子完成一个玩法后只有一条路可走：回课程菜单，下一个玩法自己挑。 -->
    <template v-else>
      <p v-if="adventureProgress" class="adv-chip anim-pop">
        {{ adventureProgress.done ? "冒险完成！" : `冒险 ${adventureProgress.index} / ${adventureProgress.total}` }}
      </p>
      <div class="stars">
        <span
          v-for="n in maxStars || 3"
          :key="n"
          class="star"
          :class="{ dim: n > stars }"
          :style="{ '--d': n * 0.28 + 's' }"
        >
          <Star class="k-ico star-fill" />
        </span>
      </div>
      <h2>
        <template v-if="adventureProgress?.done">动物们都到齐啦！获得 <span class="star-num">{{ stars }}</span> 颗星</template>
        <template v-else>真棒！获得 <span class="star-num">{{ stars }}</span> 颗星</template>
      </h2>
      <div v-if="adventureProgress?.done && adventureCast?.length" class="cast">
        <BaseButton variant="plain"
          v-for="animal in adventureCast"
          :key="animal.id"
          type="button"
          class="cast-card"
          :aria-label="`朗读 ${animal.en}`"
          @click="sayAnimal(animal)"
        >
          <img v-if="animal.image" :src="animal.image" :alt="animal.en" />
          <span v-else class="cast-emoji">{{ animal.emoji }}</span>
          <span class="cast-en">{{ animal.en }}</span>
        </BaseButton>
      </div>
      <BaseButton variant="plain"
        v-if="adventureProgress?.done && finaleLine"
        type="button"
        class="finale-say"
        @click="sayFinale"
      >
        <span class="finale-en">一起拍手：{{ finaleLine.en }}</span>
        <span v-if="finaleLine.zh" class="finale-zh">{{ finaleLine.zh }}</span>
      </BaseButton>
      <div v-if="streakJustHit" class="streak-banner anim-pop">
        <BasePathIcon name="flame" class="k-ico flame-ico" /> 今日目标达成！已连续 {{ streakDays }} 天
      </div>
      <div v-if="adventureNext" class="btn-row">
        <BaseButton
          variant="green"
          :disabled="navClicked"
          @click="say('继续冒险'); nav(() => emit('goAdventureNext'))"
        >
          继续冒险：<BasePathIcon :name="adventureNext.actKey" /> {{ adventureNext.name }} →
        </BaseButton>
      </div>
      <div v-else-if="adventureProgress?.done" class="btn-row btn-row--stack">
        <BaseButton
          variant="green"
          :disabled="navClicked"
          @click="say('再玩一次'); nav(() => emit('replayAdventure'))"
        >
          再玩一次冒险
        </BaseButton>
        <BaseButton variant="gray" @click="say('回课程'); emit('toMenu')">
          回课程看看
        </BaseButton>
      </div>
      <div v-else class="btn-row">
        <BaseButton variant="green" @click="say('继续学'); emit('toMenu')">
          继续学
        </BaseButton>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* 结算背景：极淡的暖金光芒缓缓旋转（给"过关"一点仪式感，不抢星星与按钮） */
.result {
  isolation: isolate;
}
.result::before {
  content: "";
  position: fixed;
  left: 50%;
  top: 38%;
  width: min(150vmax, 1180px);
  height: min(150vmax, 1180px);
  transform: translate(-50%, -50%);
  z-index: -1;
  pointer-events: none;
  background: repeating-conic-gradient(
    from 0deg,
    transparent 0deg 9deg,
    color-mix(in srgb, var(--gold) 13%, transparent) 9deg 13deg,
    transparent 13deg 22deg
  );
  -webkit-mask-image: radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0.85) 0%, transparent 60%);
  mask-image: radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0.85) 0%, transparent 60%);
  animation: result-rays 42s linear infinite;
}
@keyframes result-rays {
  from {
    transform: translate(-50%, -50%) rotate(0deg);
  }
  to {
    transform: translate(-50%, -50%) rotate(360deg);
  }
}

/* 冒险收尾：奶油光斑 + 暖底，不依赖 finale.webp */
.result.finale {
  background:
    radial-gradient(circle at 20% 18%, rgba(255, 220, 120, 0.55), transparent 42%),
    radial-gradient(circle at 82% 22%, rgba(255, 160, 180, 0.35), transparent 40%),
    radial-gradient(circle at 50% 100%, rgba(120, 200, 255, 0.28), transparent 50%),
    var(--sk-gloss), var(--adv-face);
}
.cast {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  margin: 8px 0 4px;
}
.cast-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  width: clamp(72px, 18vw, 96px);
  min-height: 52px;
  padding: 8px;
  border: 0;
  border-radius: 16px;
  background: var(--card-bg);
  box-shadow: var(--shadow-soft);
  color: var(--ink);
  cursor: pointer;
  animation: anim-pop 0.35s ease both;
}
.cast-card:nth-child(2) { animation-delay: 0.08s; }
.cast-card:nth-child(3) { animation-delay: 0.16s; }
.cast-card:nth-child(4) { animation-delay: 0.24s; }
.cast-card img,
.cast-emoji {
  width: 56px;
  height: 56px;
  object-fit: contain;
  font-size: 36px;
  line-height: 56px;
}
.cast-en {
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
}
.finale-say {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  margin: 10px auto 6px;
  min-height: 56px;
  max-width: 380px;
  width: 100%;
  padding: 12px 16px;
  border: 0;
  border-radius: 18px;
  background: var(--sk-gloss), var(--adv-face);
  color: var(--adv-ink);
  box-shadow: 0 4px 0 rgba(122, 88, 46, 0.2);
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
  cursor: pointer;
}
.finale-en {
  text-align: center;
}
.finale-zh {
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  opacity: 0.85;
}
.btn-row--stack {
  flex-direction: column;
  gap: 10px;
  width: min(360px, 100%);
}
.btn-row--stack :deep(.k-btn) {
  width: 100%;
}
.adv-chip {
  margin: 0 auto 4px;
  padding: 6px 14px;
  border-radius: 999px;
  background: var(--sk-gloss), var(--adv-face);
  color: var(--adv-ink);
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  box-shadow: 0 var(--sk-depth-sm) 0 var(--adv-edge), var(--sk-shadow);
}
.stars {
  display: flex;
  gap: var(--gap-m);
  justify-content: center;
  align-items: center;
  margin: 6px 0 4px;
}
.star {
  position: relative;
  width: clamp(56px, 12vh, 80px);
  height: clamp(56px, 12vh, 80px);
  display: flex;
  align-items: center;
  justify-content: center;
  /* 星星实心亮金（--star-gold，比通用 --gold 更亮更暖） */
  color: var(--star-gold);
}
/* 拿到手的星：金色实心 + 光晕 + 逐个弹出（第 1/2/3 颗错峰 0.28s 出现） */
.star-fill {
  fill: currentColor;
}
.star:not(.dim) {
  filter: drop-shadow(0 4px 14px rgba(255, 176, 32, 0.5));
}
.star:not(.dim) .star-fill {
  animation: star-pop 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) both;
  animation-delay: var(--d);
}
.star:not(.dim)::after {
  content: "";
  position: absolute;
  inset: -8%;
  z-index: -1;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(255, 193, 7, 0.4), transparent 62%);
  animation: star-glow 0.6s ease both;
  animation-delay: var(--d);
}
/* 没拿到的星：淡灰，也要逐个淡入但不出光 */
.star.dim {
  color: var(--star-dim);
  filter: none;
}
.star.dim .star-fill {
  animation: star-fade 0.45s ease both;
  animation-delay: var(--d);
}
/* 中间的星抬高一档（多邻国式三星构图） */
.star:nth-child(2) {
  margin-top: -14px;
}
.star .k-ico {
  width: 100%;
  height: 100%;
}
/* 逐星入场：从小旋转弹出 + 定型后轻微悬浮 */
@keyframes star-pop {
  0% {
    opacity: 0;
    transform: scale(0) rotate(-30deg);
  }
  60% {
    opacity: 1;
    transform: scale(1.25) rotate(6deg);
  }
  100% {
    opacity: 1;
    transform: scale(1) rotate(0);
  }
}
@keyframes star-glow {
  0% {
    opacity: 0;
    transform: scale(0.4);
  }
  55% {
    opacity: 1;
    transform: scale(1.15);
  }
  100% {
    opacity: 0.85;
    transform: scale(1);
  }
}
@keyframes star-fade {
  0% {
    opacity: 0;
    transform: scale(0.5);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}
.star:not(.dim) .star-fill {
  animation: star-pop 0.55s cubic-bezier(0.34, 1.56, 0.64, 1) both,
    float-y 2.4s ease-in-out 0.9s infinite;
}
.star-num {
  color: var(--star-gold);
  font-size: 1.2em;
}
.btn-row {
  display: flex;
  gap: var(--gap-s);
  flex-wrap: wrap;
  justify-content: center;
}
/* 关卡完成大徽章：暖金渐变（token 混色，暗色主题自动跟随） */
.quest-done-badge {
  font-weight: var(--fw-strong);
  font-size: var(--fs-hero);
  color: var(--ink);
  background: linear-gradient(180deg, var(--card-bg), color-mix(in srgb, var(--yellow) 20%, var(--card-bg)));
  border: 3px solid color-mix(in srgb, var(--yellow) 70%, transparent);
  padding: 10px 22px;
  border-radius: var(--radius-pill);
  box-shadow: var(--shadow-hard);
}
.btn-row--breadth {
  margin-top: 6px;
}
.quest-total-stars {
  margin: 0;
  font-weight: var(--fw-mid);
  font-size: var(--fs-small);
  color: var(--ink-faint);
}
.streak-banner {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: var(--fw-strong);
  color: var(--streak-ink);
  background: var(--streak-bg);
  border-radius: var(--radius-pill);
  padding: 8px 16px;
}
.flame-ico {
  color: var(--streak-flame);
}

/* 手机横屏（项目约定断点）：纵向空间珍贵，星星/徽章/按钮全线收紧 */
@media (max-height: 480px) {
  .stars {
    gap: var(--gap-s);
  }
  .star {
    width: 44px;
    height: 44px;
  }
  .star:nth-child(2) {
    margin-top: -8px;
  }
  .star-num {
    font-size: 1.1em;
  }
  h2 {
    margin: 2px 0;
    font-size: var(--fs-body);
  }
  .quest-done-badge {
    font-size: var(--fs-title);
    padding: 6px 16px;
    border-width: 2px;
  }
  /* ⚠️ 这里曾有一份 .card-reward / .card / .card.rarity-* / .card-tip 的**逐字重复**定义，
   * 而且因为上面 @media 的大括号多撑了一段，整块被吞进"手机横屏"媒体查询里 ——
   * 只在矮屏生效、且与媒体查询外的同名规则值完全相同，纯冗余（2026-10 删除）。
   * 2026-10-17：卡片奖励整体下线（奖励统一走宝藏罐），媒体查询内外两份都已清除。 */
  .streak-banner {
    padding: 5px 12px;
    font-size: var(--fs-small);
  }
  .btn-row .k-btn {
    min-height: 44px;
    padding: 8px 14px;
    font-size: var(--fs-small);
  }
}
</style>
