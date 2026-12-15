<script setup lang="ts">
/**
 * 游戏关的「回声」气泡：拍中/找到之后，请孩子把那个词跟着说一遍。
 *
 * 只负责显示；何时开麦、说什么、说得好不好由 useEchoSay 决定。
 * 定位交给使用方（父级加 position:absolute 的类），因为各关场景不一样。
 */
import { Mic } from "@lucide/vue";
import type { EchoPhase } from "../../composables/useEchoSay";
import type { Word } from "../../data/lessons";

defineProps<{ phase: EchoPhase; word: Word | null }>();
</script>

<template>
  <div class="echo" :class="phase" role="status" aria-live="polite">
    <span class="echo-mic"><Mic class="echo-mic-ico" /></span>
    <span class="echo-text">
      <template v-if="phase === 'good'">太棒了！</template>
      <template v-else-if="phase === 'soft'">再听一遍，跟着说～</template>
      <template v-else>
        跟我说：<b>{{ word?.en }}</b>
      </template>
    </span>
    <span class="echo-wave" aria-hidden="true"><i></i><i></i><i></i></span>
  </div>
</template>

<style scoped>
.echo {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px 6px 8px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.96);
  color: var(--ink);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2);
  max-width: 92%;
}
.echo-text {
  font-size: var(--fs-small);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--talk-ink); /* 气泡恒定白底：暗色下 --ink 会变浅，用固定深墨 --talk-ink */
}
.echo-text b {
  font-size: 1.15em;
}
.echo-mic {
  width: 34px;
  height: 34px;
  flex: none;
  border-radius: 50%;
  background: var(--sk-gloss), var(--blue);
  color: var(--on-tone);
  display: grid;
  place-items: center;
}
.echo-mic-ico {
  width: 18px;
  height: 18px;
}
.echo.listening .echo-mic {
  animation: mic-pulse 1.2s ease-in-out infinite;
}
@keyframes mic-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(64, 170, 230, 0.45);
  }
  50% {
    box-shadow: 0 0 0 10px rgba(64, 170, 230, 0);
  }
}
.echo.good .echo-mic {
  background: var(--green);
  box-shadow: 0 0 0 4px rgba(120, 200, 120, 0.35);
}
.echo-wave {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 16px;
}
.echo-wave i {
  width: 3px;
  height: 6px;
  border-radius: 2px;
  background: var(--ink-faint);
}
.echo.listening .echo-wave i {
  animation: wave 0.9s ease-in-out infinite;
}
.echo.listening .echo-wave i:nth-child(2) {
  animation-delay: 0.15s;
}
.echo.listening .echo-wave i:nth-child(3) {
  animation-delay: 0.3s;
}
.echo.good .echo-wave,
.echo.soft .echo-wave {
  display: none;
}
@keyframes wave {
  0%,
  100% {
    height: 5px;
  }
  50% {
    height: 15px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .echo.listening .echo-mic,
  .echo.listening .echo-wave i {
    animation: none;
  }
}
</style>