<script setup lang="ts">
import { computed, ref } from "vue";
import { speak } from "../../services/speech";
import { sfxTap } from "../../services/effects";
import { useProgressStore } from "../../stores/progress";
import type { Word } from "../../data/lessons";
import { Check, Volume2 } from "@lucide/vue";

const props = withDefaults(
  defineProps<{
    word: Word;
    /** sm | md | lg */
    size?: string;
    speakZhHint?: boolean;
    /** 在页内的序号，用于入场动画的阶梯延迟；-1 表示不做入场动画 */
    enterIndex?: number;
    /** 本次会话已点读过发音（显示"已听过"角标，仍可再点听发音） */
    marked?: boolean;
  }>(),
  { size: "md", speakZhHint: false, enterIndex: -1, marked: false }
);

/** 点读过（图或词）—— LearnView 用它统计点读覆盖率（星级依据） */
const emit = defineEmits<{ tap: [word: Word] }>();

const progress = useProgressStore();

const imgFailed = ref(false);
const popping = ref(false);
const rootEl = ref(null);

/**
 * 入场动画用响应式开关管理，而不是手动摘类名。
 *
 * 之前 LearnView 透传 class="anim-pop" + style="animation-delay"，点击时手动
 * remove 掉——但组件因 popping 变化重渲染时，Vue 会把父组件透传的 class/style
 * **原样补回来**，pop-in（scale(0) 起步 + fill-mode:both）便带着延迟重新播放：
 * 卡片先隐形零点几秒再蹦出来，看起来就像"点了单词页面跳走了"。
 * 改成 ref 控制后，Vue 自己摘类、且不会再补回，点击只播 tada。
 */
const entering = ref(props.enterIndex >= 0);
const enterDelay = computed(
  () => Math.min(Math.max(props.enterIndex, 0), 8) * 0.06 + "s"
);

/** 点击反馈动画：animate.css 的 tada（摇摆放大），全程卡片保持可见 */
function pop() {
  entering.value = false; // 从此入场动画彻底退场（响应式，Vue 负责摘干净）
  popping.value = false;
  requestAnimationFrame(() => (popping.value = true));
}

/** 点图片：读单词；点单词：也读单词（慢速+中文提示） */
function onImage() {
  sfxTap();
  speak(props.word.en, { lessonId: props.word.lessonId, wordId: props.word.id });
  progress.recordWord(props.word.lessonId, props.word.id, { seen: 1 }); // 今日单词明细
  emit("tap", props.word);
  pop();
}
function onWord() {
  sfxTap();
  speak(props.word.en, { rate: 0.7, lessonId: props.word.lessonId, wordId: props.word.id });
  if (props.speakZhHint) speak(props.word.zh, { lang: "zh-CN", rate: 1 });
  progress.recordWord(props.word.lessonId, props.word.id, { seen: 1 });
  emit("tap", props.word);
  pop();
}
</script>

<template>
  <div
    ref="rootEl"
    class="word-card"
    :class="[
      size,
      { 'anim-pop': entering, animate__animated: popping, animate__tada: popping, animate__faster: popping }
    ]"
    :style="entering ? { animationDelay: enterDelay } : null"
    @animationend.self="popping = false"
  >
    <div class="pic" data-haptic @click="onImage" :title="'点击听发音：' + word.en">
      <!-- 颜色词：只显示一个小色点，不要大图 -->
      <span
        v-if="word.color"
        class="color-dot"
        :style="{ background: word.color }"
      ></span>
      <template v-else>
        <img
          v-if="!imgFailed && word.image"
          loading="lazy"
          decoding="async"
          :src="word.image || undefined"
          :alt="word.en"
          @error="imgFailed = true"
        />
        <!-- 图片缺失时的 emoji 占位 -->
        <span v-else class="placeholder">{{ word.emoji }}</span>
      </template>
      <span class="speaker"><Volume2 class="k-ico" /></span>
      <!-- 已点过发音：小角标（不挡点读，孩子还能再点听一遍） -->
      <span v-if="marked" class="marked" aria-label="已听过"><Check class="k-ico" /></span>
    </div>
    <div class="word" data-haptic @click="onWord">{{ word.en }}</div>
  </div>
</template>

<style scoped>
.word-card {
  background: var(--sk-gloss), var(--card-bg);
  border-radius: var(--radius);
  box-shadow: var(--shadow-hard);
  padding: var(--gap-xs);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gap-xs);
  /* 高度由父级网格行高决定，这里必须可收缩，否则会顶破容器 */
  min-height: 0;
  min-width: 0;
  overflow: hidden;
}
.pic {
  position: relative;
  width: 100%;
  flex: 1;
  min-height: 0;
  border-radius: var(--radius-s);
  overflow: hidden;
  background: var(--media-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.pic img {
  /* 94%：留一点呼吸边，但别像 86% 那样浪费卡片空间（iPad 横屏实测差出一截） */
  width: 94%;
  height: 94%;
  object-fit: contain;
  pointer-events: none;
}
.color-dot {
  width: clamp(40px, 8vh, 72px);
  height: clamp(40px, 8vh, 72px);
  border-radius: 50%;
  border: 3px solid var(--line);
  box-shadow: inset 0 -4px 8px rgba(0,0,0,0.15);
  pointer-events: none;
}
.placeholder {
  font-size: var(--fs-emoji-l);
  line-height: 1;
}
.word-card.lg .placeholder {
  font-size: var(--fs-emoji-xl);
}
.word-card.sm .placeholder {
  font-size: clamp(20px, min(4.4vh, 3.6vw), 34px);
}
.speaker {
  position: absolute;
  right: 6px;
  bottom: 6px;
  font-size: clamp(14px, 2.3vh, 22px);
  color: var(--blue);
  opacity: 0.9;
  animation: float-y 2.4s ease-in-out infinite;
}
/* "已听过"角标：右上角小圆章，不遮挡图片主体，也保留可再点 */
.marked {
  position: absolute;
  top: 6px;
  right: 6px;
  display: flex;
  align-items: center;
  justify-content: center;
  width: clamp(20px, 3.4vh, 26px);
  height: clamp(20px, 3.4vh, 26px);
  border-radius: 50%;
  background: var(--sk-gloss), var(--ok);
  color: var(--on-tone);
  font-size: clamp(12px, 2vh, 15px);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.22);
  pointer-events: none; /* 角标本身不拦截点击，点卡片照样能再听 */
}
.word {
  font-size: clamp(15px, min(2.9vh, 2.3vw), 27px);
  font-weight: var(--fw-strong);
  letter-spacing: 0.5px;
  color: var(--ink);
  cursor: pointer;
  padding: 0 var(--gap-s);
  border-radius: var(--radius-s);
  flex: none;
  min-height: clamp(24px, 4.6vh, 44px);
  line-height: clamp(24px, 4.6vh, 44px);
  max-width: 100%;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.word:active {
  background: var(--tint-yellow);
}
.word-card.sm .word {
  font-size: clamp(13px, min(2.2vh, 1.8vw), 20px);
}
.word-card.lg .word {
  font-size: clamp(19px, min(3.8vh, 3vw), 34px);
}

/* 极矮时把"点读"图标藏掉，避免遮挡图片（480 = 批准的 tiny 档；
 * 旧值 420/340 已收口：420-480 的横屏机型一并隐藏，<340 宽设备实际不存在） */
@media (max-height: 480px) {
  .speaker {
    display: none;
  }
}
</style>
