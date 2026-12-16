<script setup lang="ts">
/**
 * 主题切换（亮/暗）。迁移（2026-12-16）：按钮基座改用 shadcn Button 原语
 * （card + icon 变体）；触感由自身 hapticTap 负责，关闭原语 data-haptic 防双震。
 */
import { ref, onMounted } from "vue";
import { initTheme, toggleTheme, currentTheme } from "../../services/theme";
import { hapticTap } from "../../services/haptics";
import { Moon, Sun } from "@lucide/vue";
import { Button } from "../ui/shadcn";

const mode = ref<"light" | "dark">(currentTheme());
onMounted(() => {
  mode.value = initTheme();
});
function onToggle() {
  hapticTap();
  mode.value = toggleTheme();
}
</script>

<template>
  <Button
    variant="card"
    size="icon"
    :haptic="false"
    class="theme-toggle"
    :aria-label="mode === 'dark' ? '切换到亮色模式' : '切换到暗色模式'"
    :title="mode === 'dark' ? '切换到亮色' : '切换到暗色'"
    @click="onToggle"
  >
    <Sun v-if="mode === 'dark'" class="k-ico" />
    <Moon v-else class="k-ico" />
  </Button>
</template>
