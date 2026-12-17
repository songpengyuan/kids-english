<script setup lang="ts">
/**
 * ActivityFrame —— 玩法统一骨架（Kid-First P2，13 个玩法共用同一副「头」）。
 *
 * 以前每个玩法自带一套顶栏/进度/题干/反馈：
 *  - GameScene + GameHud（第二批游戏化的 8 关）：回家圆键 + 一排种子进度 + 玩法木牌 + 可选 bar/hint；
 *  - 老玩法（match / speak / …）各自搭 root + StageHead + 计数文本。
 * 孩子每换一个玩法都要重新找「我在哪、做到哪、要干什么」。
 *
 * 现在收成一处（设计稿 S3）：
 *   ✕ 44px（回家 = 退出挽留）   ★★★☆ 星星路（唯一进度）   [右侧可选 #right]
 *   乐乐鸟头像 + 题干气泡（一句话 + 喇叭钮 = 重读/重听）
 *   ───────────── 舞台（默认插槽） ─────────────
 *
 * 契约：
 * - **星星路是唯一进度**：4 颗里程碑星（`utils/activityStars`），不画数字计数、
 *   也不放第二条进度条；`label` 不再当木牌显示（玩法名由进关时语音报出），只进 aria-label；
 * - **题干 ≤ 1 句**：`hint` 或 `#hint` 插槽；气泡随乐乐鸟方向（左下角）；
 * - **喇叭钮**默认发 `replay`（玩法自己重播目标音）；父级没监听时回退到朗读 `hint`，
 *   所以纯浏览类玩法什么都不绑也有得听；
 * - **✕ 只发 `home`**：退出挽留（「要回家了吗？」）由 LessonView 统一弹，
 *   玩法不许自己直接 router.push 跳走；
 * - 场景底图 / tone 沿用 GameScene 的世界语言（scene / tone / scenePos / flush）。
 */
import { computed, getCurrentInstance, useSlots } from "vue";
import { Star, Volume2, X } from "@lucide/vue";
import BaseButton from "../ui/BaseButton.vue";
import BaseSpeakWave from "../ui/BaseSpeakWave.vue";
import { speakZh } from "../../services/speech";
import { starPathStates } from "../../utils/activityStars";

const props = withDefaults(
  defineProps<{
    /** 玩法名（如「听音选图」）：仅用于无障碍念出进度，屏上不占一块木牌 */
    label: string;
    /** 已完成步数（本局） */
    done: number;
    /** 本局总步数（0 = 不计步：星星路只显示第 1 颗「进行中」） */
    total: number;
    /** 题干（一句话，显示在乐乐鸟气泡里）；也可用 #hint 插槽替换内容 */
    hint?: string;
    /** 场景底图（/games/<玩法>/<名字>.webp）。与 tone 二选一 */
    scene?: string;
    /** 纯 CSS 场景色：不加载插画，只给一层安静底色 + 顶部柔光 */
    tone?: "meadow" | "paper" | "sky" | "stage" | "";
    /** 底图对齐方式（默认 center） */
    scenePos?: string;
    /** 舞台区去掉内边距（玩法自己铺到屏幕边时用） */
    flush?: boolean;
    /** 目标音正在播：喇叭钮改显示声波（提问干什么时候在出声） */
    speaking?: boolean;
    /** 气泡里是否显示喇叭钮（默认显示；纯浏览/无重播语义的玩法可关） */
    replayable?: boolean;
  }>(),
  { hint: "", scene: "", tone: "", scenePos: "center", flush: false, speaking: false, replayable: true }
);

const emit = defineEmits<{ home: []; replay: [] }>();

const slots = useSlots();
const inst = getCurrentInstance();

const hasPrompt = computed(() => Boolean(props.hint) || Boolean(slots.hint));
const starStates = computed(() => starPathStates(props.done, props.total));
const litCount = computed(() => starStates.value.filter((s) => s === "on").length);
const starLabel = computed(
  () => `${props.label}，本局进度：点亮 ${litCount.value} / ${starStates.value.length} 颗星`
);

/**
 * 喇叭钮：父级监听了 @replay 就用玩法自己的重播（目标音/整句）；
 * 没监听就退回朗读题干，保证任何玩法都有"再听一次"。
 */
function onSpeak() {
  const raw = inst?.vnode.props ?? null;
  if (raw && "onReplay" in raw) {
    emit("replay");
    return;
  }
  if (props.hint) void speakZh(props.hint);
}
</script>

<template>
  <div
    class="af view view--game"
    :class="[tone ? `af--${tone}` : '', { 'af--scene': Boolean(scene) }]"
    :style="scene ? { backgroundImage: `url('${scene}')`, backgroundPosition: scenePos } : undefined"
  >
    <!-- 顶栏：✕ 回家 + 星星路（唯一进度）+ 可选右侧控件 -->
    <div class="af-top">
      <BaseButton variant="plain" type="button" class="af-close" data-haptic aria-label="回家" title="回家" @click="emit('home')">
        <X class="k-ico" aria-hidden="true" />
      </BaseButton>
      <div class="af-stars" role="img" :aria-label="starLabel">
        <span v-for="(s, i) in starStates" :key="i" class="af-star" :class="s">
          <Star class="k-ico" aria-hidden="true" :fill="s === 'on' ? 'currentColor' : 'none'" />
        </span>
      </div>
      <div class="af-right">
        <slot name="right" />
      </div>
    </div>

    <!-- 题干：乐乐鸟 + 一句话气泡 + 喇叭钮 -->
    <div v-if="hasPrompt" class="af-prompt">
      <img class="af-mascot" src="/mascot/toucan.webp" alt="" aria-hidden="true" />
      <div class="af-bubble">
        <span class="af-hint"><slot name="hint">{{ hint }}</slot></span>
        <BaseButton
          v-if="replayable"
          variant="plain"
          type="button"
          class="af-say"
          data-haptic
          :aria-label="speaking ? '正在读题' : '再听一遍'"
          title="再听一遍"
          @click="onSpeak"
        >
          <BaseSpeakWave v-if="speaking" size="lg" />
          <Volume2 v-else class="k-ico" aria-hidden="true" />
        </BaseButton>
      </div>
    </div>

    <!-- 可选横条（角色/大按钮等玩法自有控件） -->
    <div v-if="$slots.bar" class="af-bar"><slot name="bar" /></div>

    <!-- 舞台 -->
    <div class="af-stage" :class="{ 'af-stage--flush': flush }">
      <slot />
    </div>
  </div>
</template>

<style scoped>
/* 整屏场景：底图铺满（父级 .lesson--game 已是 fixed inset:0） */
.af {
  position: relative;
  align-items: stretch;
  gap: 0;
  padding: 0;
  overflow: hidden;
  background-color: var(--tint-cream);
  background-repeat: no-repeat;
  background-size: cover;
}

/* ---------- 顶栏 ---------- */
.af-top {
  flex: none;
  display: flex;
  align-items: center;
  gap: clamp(8px, 1.6vw, 14px);
  min-height: 44px;
  padding:
    max(10px, env(safe-area-inset-top))
    max(12px, env(safe-area-inset-right))
    0
    max(12px, env(safe-area-inset-left));
}
/* ✕ 回家：44px 软胶圆键（设计稿 S3 顶栏规格） */
.af-close {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--sk-gloss), var(--game-hud-face);
  color: var(--game-hud-ink);
  font-size: 19px;
  box-shadow:
    0 var(--sk-depth-sm) 0 var(--game-hud-edge),
    var(--sk-shadow);
  cursor: pointer;
  transition: transform var(--dur-fast), box-shadow var(--dur-fast);
}
.af-close:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow:
    0 1px 0 var(--game-hud-edge),
    var(--sk-shadow);
}
/* 星星路：4 颗里程碑星 = 本局唯一进度（on 亮金 / now 进行中 / off 淡） */
.af-stars {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
}
.af-star {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  font-size: 22px;
  color: var(--game-dot);
  transition: color var(--dur-base) var(--ease-out), transform var(--dur-base) var(--ease-pop);
}
.af-star.off {
  opacity: 0.55;
}
.af-star.on {
  color: var(--star-gold);
  filter: drop-shadow(0 2px 0 rgba(150, 100, 20, 0.25));
  animation: af-star-pop 0.34s cubic-bezier(0.34, 1.56, 0.64, 1);
}
.af-star.now {
  width: 28px;
  height: 28px;
  font-size: 27px;
  padding: 3px;
  border-radius: 50%;
  color: var(--brand);
  box-shadow: 0 0 0 2.5px var(--brand-tint);
}
@keyframes af-star-pop {
  0% {
    transform: scale(0.5);
  }
  60% {
    transform: scale(1.3);
  }
  100% {
    transform: scale(1);
  }
}
.af-right {
  flex: none;
  display: flex;
  align-items: center;
  gap: var(--gap-xs);
  /* 与左侧 ✕ 等宽：没有右侧控件时星路仍居中（设计稿「右侧留空」） */
  min-width: 44px;
  justify-content: flex-end;
}
/* 有右侧控件时星路不挤：星路自己 flex:1，右侧按内容宽 */
.af-right:has(> *) {
  min-width: 0;
}

/* ---------- 题干：乐乐鸟 + 气泡 + 喇叭 ---------- */
.af-prompt {
  flex: none;
  display: flex;
  align-items: flex-end;
  gap: 3px;
  margin-top: clamp(6px, 1.2vh, 12px);
  padding: 0 max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left));
}
.af-mascot {
  flex: none;
  width: clamp(42px, 7vh, 52px);
  height: auto;
  filter: drop-shadow(0 4px 6px rgba(40, 50, 80, 0.2));
}
.af-bubble {
  position: relative;
  flex: 1;
  min-width: 0;
  min-height: 52px;
  display: flex;
  align-items: center;
  gap: var(--gap-s);
  padding: 8px 10px 8px 14px;
  border-radius: 18px;
  background: var(--sk-gloss), var(--game-hud-face);
  color: var(--game-hud-ink);
  font-size: var(--fs-kid);
  font-weight: var(--fw-strong);
  line-height: 1.28;
  box-shadow:
    0 4px 0 var(--game-hud-edge),
    var(--sk-shadow);
}
/* 气泡小尾巴指向乐乐鸟（左下角） */
.af-bubble::before {
  content: "";
  position: absolute;
  left: -5px;
  bottom: 14px;
  width: 12px;
  height: 12px;
  border-radius: 2px;
  background: var(--game-hud-face);
  transform: rotate(45deg);
}
.af-hint {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px 8px;
}
.af-say {
  flex: none;
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: var(--sk-gloss), var(--brand);
  color: var(--on-tone);
  font-size: 17px;
  box-shadow: 0 var(--sk-depth-sm) 0 var(--brand-dark);
  cursor: pointer;
  transition: transform var(--dur-fast), box-shadow var(--dur-fast);
}
.af-say:active {
  transform: translateY(calc(var(--sk-depth-sm) - 1px)) scale(var(--sk-press-scale));
  box-shadow: 0 1px 0 var(--brand-dark);
}

/* ---------- 横条 / 舞台 ---------- */
.af-bar {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--gap-m);
  margin-top: clamp(4px, 1vh, 10px);
  padding: 0 max(12px, env(safe-area-inset-right)) 0 max(12px, env(safe-area-inset-left));
}
.af-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding:
    clamp(6px, 1.4vh, 14px)
    max(12px, env(safe-area-inset-right))
    max(10px, env(safe-area-inset-bottom))
    max(12px, env(safe-area-inset-left));
}
.af-stage--flush {
  padding: 0;
}

/* ---------- 纯 CSS 场景色（沿用 GameScene 的世界语言） ---------- */
.af--meadow {
  background:
    radial-gradient(120% 62% at 50% 0%, var(--scene-glow) 0%, transparent 62%),
    linear-gradient(180deg, var(--scene-meadow-top) 0%, var(--scene-meadow-bottom) 100%);
}
.af--paper {
  background:
    radial-gradient(120% 62% at 50% 0%, var(--scene-glow) 0%, transparent 62%),
    linear-gradient(180deg, var(--scene-paper-top) 0%, var(--scene-paper-bottom) 100%);
}
.af--sky {
  background:
    radial-gradient(120% 62% at 50% 0%, var(--scene-glow) 0%, transparent 62%),
    linear-gradient(180deg, var(--scene-sky-top) 0%, var(--scene-sky-bottom) 100%);
}
.af--stage {
  background:
    radial-gradient(90% 56% at 50% 4%, var(--scene-stage-glow) 0%, transparent 62%),
    linear-gradient(180deg, var(--scene-stage-top) 0%, var(--scene-stage-bottom) 100%);
}

/* 手机横屏 / 短视口（高度 ≤480px）：顶栏仍是 44px 回家键，题干气泡收成一行紧凑高度，
   把纵向空间让给舞台（唱童谣这类内容满屏的关在 390 高下需要它，否则结束键被挤出屏）。 */
@media (max-height: 480px) {
  .af-top {
    padding-top: max(6px, env(safe-area-inset-top));
  }
  .af-prompt {
    margin-top: 2px;
  }
  .af-mascot {
    width: 32px;
  }
  .af-bubble {
    min-height: 34px;
    padding: 3px 8px 3px 10px;
    border-radius: 14px;
    font-size: var(--fs-body);
    gap: var(--gap-xs);
  }
  .af-bubble::before {
    bottom: 9px;
    width: 10px;
    height: 10px;
  }
  .af-stage {
    padding-top: 2px;
    padding-bottom: max(4px, env(safe-area-inset-bottom));
  }
}

@media (prefers-reduced-motion: reduce) {
  .af-star.on,
  .af-star {
    animation: none;
    transition: none;
  }
}
</style>
