<script setup lang="ts">
/**
 * 关卡答题反馈层（全局唯一，挂在 LessonView 玩法局上）。
 *
 * 只做三件事，全部 pointer-events:none，不挡任何触控：
 *  - 答对：屏幕四缘一圈柔和绿光 + 中央偏上一枚夸奖胶囊（✓ + 中文大字 + 英文小字）
 *    + 星屑四散；
 *  - 答错：一圈暖橙描边 + 胶囊轻轻左右摇一下（不出现大红叉，避免打击幼儿）；
 *  - 连续夸奖 / 连续答错时用 key 重播动画（每次 id 递增）。
 *
 * 音效由各玩法自己调用（答对 sfxCorrect(combo) / 答错 sfxWrong()），
 * 本组件纯粹是视觉反馈，不另发声。
 */
import { Check, X } from "@lucide/vue";
import { useGameFeedback } from "../../composables/useGameFeedback";

const { praise, pulse, miss } = useGameFeedback();
</script>

<template>
  <div class="fb-layer" aria-live="polite" aria-atomic="true">
    <span v-if="pulse" :key="`ok-${pulse}`" class="fb-vignette fb-vignette--ok" aria-hidden="true"></span>
    <span v-if="miss" :key="`bad-${miss}`" class="fb-vignette fb-vignette--bad" aria-hidden="true"></span>

    <div v-if="praise" :key="praise.id" class="fb-praise" :class="`fb-praise--${praise.tone}`">
      <span v-if="praise.tone === 'ok'" class="fb-burst" aria-hidden="true">
        <i v-for="n in 10" :key="n" :style="{ '--a': `${n * 36}deg`, '--t': `${n * 14}ms` }"></i>
      </span>
      <span class="fb-chip">
        <span class="fb-ico" aria-hidden="true">
          <Check v-if="praise.tone === 'ok'" class="k-ico" />
          <X v-else class="k-ico" />
        </span>
        <span class="fb-text">
          <b>{{ praise.text }}</b>
          <small v-if="praise.sub">{{ praise.sub }}</small>
        </span>
      </span>
    </div>
  </div>
</template>

<style scoped>
.fb-layer {
  position: fixed;
  inset: 0;
  z-index: 55;
  pointer-events: none;
  overflow: hidden;
}

/* ---------- 全屏边缘柔光（vignette） ---------- */
.fb-vignette {
  position: absolute;
  inset: 0;
}
.fb-vignette--ok {
  box-shadow: inset 0 0 110px 8px color-mix(in srgb, var(--c-green) 34%, transparent);
  animation: fb-glow 0.55s ease-out both;
}
.fb-vignette--bad {
  box-shadow: inset 0 0 100px 6px color-mix(in srgb, var(--c-orange) 36%, transparent);
  animation: fb-glow 0.5s ease-out both;
}
@keyframes fb-glow {
  0% {
    opacity: 0.25;
  }
  25% {
    opacity: 1;
  }
  100% {
    opacity: 0;
  }
}

/* ---------- 夸奖胶囊 ---------- */
/* 落位右上（HUD 玩法名牌下方）：正中是各关的喇叭+提示木牌/乐乐鸟，
   放正中会把提示语与喇叭一起盖住；右上角这条带在所有玩法里都是空的 */
.fb-praise {
  position: absolute;
  right: max(14px, env(safe-area-inset-right));
  top: clamp(92px, 14vh, 122px);
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}
.fb-chip {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 8px 18px 8px 9px;
  border-radius: 999px;
  background: var(--sk-gloss), var(--card-bg);
  box-shadow:
    0 4px 0 var(--line),
    var(--shadow-float);
  color: var(--ink);
  white-space: nowrap;
}
.fb-praise--ok .fb-chip {
  box-shadow:
    0 4px 0 color-mix(in srgb, var(--ok) 38%, var(--line)),
    var(--shadow-float);
  animation: fb-chip-in 0.42s cubic-bezier(0.34, 1.56, 0.64, 1) both;
}
.fb-praise--bad .fb-chip {
  box-shadow:
    0 4px 0 color-mix(in srgb, var(--c-orange) 38%, var(--line)),
    var(--shadow-float);
  animation: fb-chip-shake 0.45s ease both;
}
.fb-ico {
  flex: none;
  width: clamp(34px, 5.5vmin, 42px);
  height: clamp(34px, 5.5vmin, 42px);
  border-radius: 50%;
  display: grid;
  place-items: center;
  color: var(--on-tone);
}
.fb-ico .k-ico {
  width: 58%;
  height: 58%;
  stroke-width: 3.4;
}
.fb-praise--ok .fb-ico {
  background: var(--sk-gloss), var(--ok);
  box-shadow: 0 3px 0 var(--ok-dark);
}
.fb-praise--bad .fb-ico {
  background: var(--sk-gloss), var(--c-orange);
  box-shadow: 0 3px 0 var(--c-orange-deep);
}
.fb-text {
  display: flex;
  flex-direction: column;
  line-height: 1.05;
}
.fb-text b {
  font-size: clamp(17px, 2.6vmin, 22px);
  font-weight: var(--fw-strong);
}
.fb-text small {
  margin-top: 2px;
  font-size: var(--fs-tiny);
  font-weight: var(--fw-mid);
  color: var(--ink-soft);
}

/* ---------- 星屑四散（仅答对） ---------- */
.fb-burst {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 0;
  height: 0;
}
.fb-burst i {
  position: absolute;
  left: 0;
  top: 0;
  width: 9px;
  height: 9px;
  margin: -4.5px;
  border-radius: 50%;
  opacity: 0;
  transform: rotate(var(--a)) translateY(-18px) scale(0.4);
  animation: fb-burst 0.62s ease-out var(--t) both;
}
.fb-burst i:nth-child(5n + 1) {
  background: var(--c-gold);
}
.fb-burst i:nth-child(5n + 2) {
  background: var(--c-blue);
}
.fb-burst i:nth-child(5n + 3) {
  background: var(--c-orange);
}
.fb-burst i:nth-child(5n + 4) {
  background: var(--c-teal);
}
.fb-burst i:nth-child(5n + 5) {
  background: var(--c-pink);
}
@keyframes fb-burst {
  0% {
    opacity: 0;
    transform: rotate(var(--a)) translateY(-10px) scale(0.3);
  }
  25% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: rotate(var(--a)) translateY(-68px) scale(1);
  }
}

@keyframes fb-chip-in {
  0% {
    opacity: 0;
    transform: translateY(10px) scale(0.72);
  }
  60% {
    opacity: 1;
    transform: translateY(-2px) scale(1.06);
  }
  100% {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}
@keyframes fb-chip-shake {
  0% {
    opacity: 0;
    transform: translateX(0) scale(0.82);
  }
  20% {
    opacity: 1;
  }
  35% {
    transform: translateX(-7px) rotate(-2deg);
  }
  55% {
    transform: translateX(6px) rotate(2deg);
  }
  75% {
    transform: translateX(-3px);
  }
  100% {
    opacity: 1;
    transform: translateX(0) scale(1);
  }
}
/* 矮屏（手机横屏）把胶囊收紧一点，贴在 HUD 名牌下方 */
@media (max-height: 480px) {
  .fb-praise {
    top: 80px;
  }
  .fb-chip {
    padding: 5px 14px 5px 6px;
    gap: 8px;
  }
}
</style>
