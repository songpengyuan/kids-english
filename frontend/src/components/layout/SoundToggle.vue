<script setup lang="ts">
/**
 * 静音开关：一键关/开"音效 + 中文提示语"（单词与童谣发音不受影响，见 services/sound.ts）。
 * 公共场合/睡前刚需；家长也能在"我的"页切换。
 *
 * 迁移（2026-12-16）：按钮基座改用 shadcn Button 原语（card + icon 变体），
 * 触感仍由组件自己按语义调 hapticTap()，故关掉原语的全局 data-haptic 防双震。
 */
import { soundOn, toggleSound } from "../../services/sound";
import { hapticTap } from "../../services/haptics";
import { Volume2, VolumeX } from "@lucide/vue";
import { Button } from "../ui/shadcn";

function onToggle() {
  hapticTap();
  toggleSound();
}
</script>

<template>
  <Button
    variant="card"
    size="icon"
    :haptic="false"
    class="sound-toggle"
    :class="{ off: !soundOn }"
    :aria-label="soundOn ? '关闭音效与提示语' : '打开音效与提示语'"
    :aria-pressed="!soundOn"
    :title="soundOn ? '音效开（点一下静音）' : '已静音（点一下打开音效）'"
    @click="onToggle"
  >
    <VolumeX v-if="!soundOn" class="k-ico" />
    <Volume2 v-else class="k-ico" />
  </Button>
</template>

<style scoped>
.sound-toggle.off {
  color: var(--ink-faint);
}
</style>
