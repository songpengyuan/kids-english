<script setup lang="ts">
/**
 * 拟物方向对比试验页（开发用）：同一套控件，三套外壳。
 * 路由：#/lab/skeuo
 */
import { ref } from "vue";
import { Home, Volume2 } from "@lucide/vue";
import "../../styles/skeuo-lab.css";
import BaseButton from "../../components/ui/BaseButton.vue";

type SkeuoTheme = "plastic" | "candy" | "cabin";

const themes: { id: SkeuoTheme; title: string; blurb: string }[] = [
  { id: "plastic", title: "软胶玩具机", blurb: "厚塑料壳 · 高光按键 · 指示灯进度" },
  { id: "candy", title: "糖果灯箱", blurb: "半透明果冻 · 柔边光 · 灯珠进度" },
  { id: "cabin", title: "迷你舱面板", blurb: "圆窗仪表 · 舱壁感 · 偏科幻" },
];

const theme = ref<SkeuoTheme>("plastic");
const seedOn = ref(3);
const pressed = ref(false);

const pick = (id: SkeuoTheme) => {
  theme.value = id;
};

const bumpSeed = () => {
  seedOn.value = seedOn.value >= 5 ? 1 : seedOn.value + 1;
};
</script>

<template>
  <div class="skeuo-lab" :data-theme="theme">
    <header class="sl-picker">
      <p class="sl-picker-label">拟物方向对比 · 点一下切换</p>
      <div class="sl-tabs" role="tablist">
        <BaseButton variant="plain"
          v-for="t in themes"
          :key="t.id"
          type="button"
          role="tab"
          class="sl-tab"
          :class="{ on: theme === t.id }"
          :aria-selected="theme === t.id"
          @click="pick(t.id)"
        >
          <strong>{{ t.title }}</strong>
          <span>{{ t.blurb }}</span>
        </BaseButton>
      </div>
    </header>

    <section class="sl-stage" aria-label="预览舞台">
      <!-- 仿 GameHud -->
      <div class="sl-hud">
        <BaseButton variant="plain" type="button" class="sl-home" aria-label="回家" data-haptic>
          <Home class="k-ico" :size="22" :stroke-width="2.6" />
        </BaseButton>
        <div class="sl-seeds" aria-hidden="true">
          <i v-for="n in 5" :key="n" :class="{ on: n <= seedOn }" />
        </div>
        <span class="sl-name">转盘</span>
      </div>

      <!-- 主舞台：词卡 + 喇叭 -->
      <div class="sl-board">
        <div class="sl-screen">
          <div class="sl-card" @click="bumpSeed">
            <span class="sl-emoji" aria-hidden="true">🐘</span>
            <span class="sl-word">elephant</span>
          </div>
          <BaseButton variant="plain" type="button" class="sl-speaker" aria-label="再听一次" data-haptic>
            <Volume2 class="k-ico" :size="26" :stroke-width="2.6" />
          </BaseButton>
        </div>

        <!-- 关卡站点样例 -->
        <div class="sl-stations">
          <BaseButton variant="plain" type="button" class="sl-station on">今日冒险</BaseButton>
          <BaseButton variant="plain" type="button" class="sl-station">拼图</BaseButton>
          <BaseButton variant="plain" type="button" class="sl-station">单词炮</BaseButton>
        </div>
      </div>

      <!-- 主 CTA -->
      <div class="sl-dock">
        <BaseButton variant="plain"
          type="button"
          class="sl-cta"
          data-haptic
          :class="{ down: pressed }"
          @pointerdown="pressed = true"
          @pointerup="pressed = false"
          @pointerleave="pressed = false"
          @click="bumpSeed"
        >
          我选好了
        </BaseButton>
        <BaseButton variant="plain" type="button" class="sl-cta ghost" data-haptic>
          再听一次
        </BaseButton>
      </div>
    </section>

    <p class="sl-hint">点词卡或主按钮可亮下一颗进度灯；对比按压与材质即可。</p>
  </div>
</template>

<style scoped>
.skeuo-lab {
  height: 100%;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  gap: clamp(10px, 1.8vh, 16px);
  padding:
    max(12px, env(safe-area-inset-top))
    clamp(12px, 3vw, 24px)
    max(16px, env(safe-area-inset-bottom));
  background:
    radial-gradient(120% 80% at 50% -10%, var(--sl-scene-a), transparent 55%),
    linear-gradient(180deg, var(--sl-scene-a) 0%, var(--sl-scene-b) 100%);
  color: var(--sl-ink);
  overflow: auto;
}

.sl-picker-label {
  margin: 0 0 8px;
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  color: var(--sl-ink-soft);
}

.sl-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.sl-tab {
  flex: 1 1 140px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  min-width: 0;
  padding: 10px 12px;
  border: none;
  border-radius: 16px;
  text-align: left;
  cursor: pointer;
  color: var(--sl-ink);
  background: var(--sl-face);
  box-shadow:
    inset 0 1px 0 var(--sl-face-hi),
    0 3px 0 var(--sl-shell-edge);
}

.sl-tab strong {
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
}

.sl-tab span {
  font-size: 11px;
  line-height: 1.3;
  color: var(--sl-ink-soft);
}

.sl-tab.on {
  background: var(--sl-key);
  color: var(--sl-key-ink);
  box-shadow:
    inset 0 1px 0 var(--sl-rim),
    0 3px 0 var(--sl-key-edge),
    0 0 0 3px var(--sl-glow);
}

.sl-tab.on span {
  color: var(--sl-key-ink);
  opacity: 0.9;
}

.sl-tab:active {
  transform: translateY(2px);
  box-shadow:
    inset 0 1px 0 var(--sl-face-hi),
    0 1px 0 var(--sl-shell-edge);
}

.sl-stage {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: clamp(12px, 2vh, 20px);
  padding: clamp(14px, 2.4vh, 22px);
  border-radius: 28px;
  background:
    linear-gradient(180deg, var(--sl-face-hi), var(--sl-shell));
  box-shadow:
    inset 0 2px 0 var(--sl-rim),
    inset 0 -3px 0 var(--sl-inset),
    0 10px 0 var(--sl-shell-edge),
    0 18px 32px var(--sl-shadow);
}

.sl-hud {
  display: flex;
  align-items: center;
  gap: 10px;
}

.sl-home,
.sl-speaker {
  flex: none;
  display: grid;
  place-items: center;
  width: clamp(48px, 8vmin, 58px);
  height: clamp(48px, 8vmin, 58px);
  border: none;
  border-radius: 50%;
  color: var(--sl-ink);
  background:
    radial-gradient(circle at 35% 30%, var(--sl-face-hi), var(--sl-face) 55%);
  box-shadow:
    inset 0 2px 0 var(--sl-rim),
    0 4px 0 var(--sl-shell-edge);
  cursor: pointer;
}

.sl-home:active,
.sl-speaker:active {
  transform: translateY(2px);
  box-shadow:
    inset 0 1px 0 var(--sl-rim),
    0 1px 0 var(--sl-shell-edge);
}

.sl-seeds {
  flex: 1;
  display: flex;
  justify-content: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  background: var(--sl-bezel);
  box-shadow: inset 0 2px 4px var(--sl-inset);
}

.sl-seeds i {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--sl-dot);
  box-shadow:
    inset 0 -1px 2px var(--sl-inset),
    0 1px 0 var(--sl-rim);
}

.sl-seeds i.on {
  background: var(--sl-dot-on);
  box-shadow:
    0 0 0 2px var(--sl-rim),
    0 0 8px var(--sl-glow),
    inset 0 -1px 1px var(--sl-inset);
  transform: scale(1.12);
}

.sl-name {
  flex: none;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  background: var(--sl-face);
  box-shadow:
    inset 0 1px 0 var(--sl-rim),
    0 3px 0 var(--sl-shell-edge);
}

.sl-board {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 18px;
  min-height: 180px;
  padding: 16px;
  border-radius: 22px;
  background: var(--sl-bezel);
  box-shadow:
    inset 0 4px 10px var(--sl-inset),
    inset 0 1px 0 var(--sl-rim);
}

.sl-screen {
  display: flex;
  align-items: center;
  gap: 14px;
}

.sl-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  min-width: clamp(140px, 36vw, 200px);
  padding: 18px 22px;
  border-radius: 22px;
  cursor: pointer;
  background:
    linear-gradient(160deg, var(--sl-face-hi), var(--sl-face));
  box-shadow:
    inset 0 2px 0 var(--sl-rim),
    0 6px 0 var(--sl-shell-edge),
    0 0 0 3px var(--sl-glow);
}

.sl-card:active {
  transform: translateY(3px);
  box-shadow:
    inset 0 1px 0 var(--sl-rim),
    0 2px 0 var(--sl-shell-edge);
}

.sl-emoji {
  font-size: clamp(40px, 10vmin, 56px);
  line-height: 1;
}

.sl-word {
  font-size: var(--fs-title);
  font-weight: var(--fw-strong);
  letter-spacing: 0.02em;
}

.sl-stations {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}

.sl-station {
  border: none;
  border-radius: 16px;
  padding: 8px 14px;
  font-size: var(--fs-small);
  font-weight: var(--fw-mid);
  color: var(--sl-ink);
  background: var(--sl-face);
  box-shadow:
    inset 0 1px 0 var(--sl-rim),
    0 3px 0 var(--sl-shell-edge);
  cursor: pointer;
}

.sl-station.on {
  color: var(--sl-key-ink);
  background: var(--sl-ok);
  box-shadow:
    inset 0 1px 0 var(--sl-rim),
    0 3px 0 var(--sl-ok-edge);
}

.sl-station:active {
  transform: translateY(2px);
}

.sl-dock {
  display: grid;
  grid-template-columns: 1.4fr 1fr;
  gap: 10px;
}

.sl-cta {
  border: none;
  border-radius: 18px;
  padding: 14px 18px;
  font-size: var(--fs-btn);
  font-weight: var(--fw-strong);
  color: var(--sl-key-ink);
  cursor: pointer;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--sl-key) 88%, white), var(--sl-key));
  box-shadow:
    inset 0 2px 0 var(--sl-rim),
    0 5px 0 var(--sl-key-edge),
    0 0 12px var(--sl-glow);
}

.sl-cta.ghost {
  color: var(--sl-ink);
  background:
    linear-gradient(180deg, var(--sl-face-hi), var(--sl-face));
  box-shadow:
    inset 0 2px 0 var(--sl-rim),
    0 5px 0 var(--sl-shell-edge);
}

.sl-cta:active,
.sl-cta.down {
  transform: translateY(3px);
  box-shadow:
    inset 0 1px 0 var(--sl-rim),
    0 2px 0 var(--sl-key-edge);
}

.sl-cta.ghost:active {
  box-shadow:
    inset 0 1px 0 var(--sl-rim),
    0 2px 0 var(--sl-shell-edge);
}

.sl-hint {
  margin: 0;
  text-align: center;
  font-size: var(--fs-small);
  color: var(--sl-ink-soft);
}
</style>
