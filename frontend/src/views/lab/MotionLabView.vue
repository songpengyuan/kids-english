<script setup lang="ts">
/**
 * 动效实验室（开发用，路由 #/lab/motion）—— 统一动效契约的活样例
 *
 * 这是后续交互的参照页：
 *  - 弹簧预设：全部来自 lib/motion.ts 的 SPRING，这里不写任何曲线数字；
 *  - 翻牌 / 拖拽：motion-v 的 <Motion> 声明式用法（拖拽松手果冻回弹）；
 *  - 2D 物理：matter-js + lib/physics.ts，真实重力/碰撞/回弹。
 * 只读样例，不参与教学流程；不进底栏（与 /lab/skeuo 同级）。
 */
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { Motion } from "motion-v";
import { Body, Composite, Render, Runner } from "matter-js";
import { DRAG_SPRING, SPRING, type SpringKey } from "../../lib/motion";
import { clearPhysicsBox, createPhysicsBox, jellyBall } from "../../lib/physics";
import BaseButton from "../../components/ui/BaseButton.vue";

const presets: { key: SpringKey; label: string; note: string }[] = [
  { key: "press", label: "Press", note: "按压抬手 · 快而稳" },
  { key: "pop", label: "Pop", note: "弹入 · 带一点回弹" },
  { key: "flip", label: "Flip", note: "翻牌 · 收束不过弹" },
  { key: "jelly", label: "Jelly", note: "果冻回弹 · 拖拽释放" },
  { key: "soft", label: "Soft", note: "落位 · 不回弹" },
];

const on = reactive<Partial<Record<SpringKey, boolean>>>({});
function toggle(k: SpringKey) {
  on[k] = !on[k];
}

const flipped = ref(false);

/* ---------- 2D 物理演示（matter-js） ---------- */
const physicsEl = ref<HTMLElement | null>(null);
let resetPhysics: (() => void) | null = null;
let stopPhysics: (() => void) | null = null;

/** 颜色从 CSS 变量读，跟随主题（不在脚本里写死亮色） */
function tokenColor(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

onMounted(() => {
  const host = physicsEl.value;
  if (!host) return;
  // jsdom / 无 canvas 2D 的环境直接跳过，页面其余部分照常
  try {
    if (!document.createElement("canvas").getContext("2d")) return;
  } catch {
    return;
  }

  const W = 320;
  const H = 200;
  const engine = createPhysicsBox({ width: W, height: H, gravityY: 0.9, wallRestitution: 0.5 });
  const colors = [
    tokenColor("--brand", "#4C6EEB"),
    tokenColor("--orange", "#EE8B5B"),
    tokenColor("--green", "#2E9E7A"),
    tokenColor("--purple", "#8C7AE6"),
    tokenColor("--red", "#E26767"),
  ];
  const balls = colors.map((color, i) => {
    const b = jellyBall(70 + i * 46, 28 + (i % 2) * 26, 14);
    b.render.fillStyle = color;
    return b;
  });
  Composite.add(engine.world, balls);

  const render = Render.create({
    element: host,
    engine,
    options: { width: W, height: H, wireframes: false, background: "transparent" },
  });
  const runner = Runner.create();
  Render.run(render);
  Runner.run(runner, engine);

  resetPhysics = () => {
    balls.forEach((b, i) => {
      Body.setPosition(b, { x: 70 + i * 46, y: 28 + (i % 2) * 26 });
      Body.setVelocity(b, { x: 0, y: 0 });
      Body.setAngularVelocity(b, 0);
    });
  };
  stopPhysics = () => {
    Render.stop(render);
    Runner.stop(runner);
    clearPhysicsBox(engine);
    render.canvas?.remove();
  };
});

onBeforeUnmount(() => {
  stopPhysics?.();
  stopPhysics = null;
  resetPhysics = null;
});

/** 模板可安全调用的重播入口（matter 初始化在 onMounted 才完成） */
function replayPhysics() {
  resetPhysics?.();
}
</script>

<template>
  <div class="ml-page">
    <header class="ml-header">
      <h1>动效实验室</h1>
      <p class="ml-hint">
        开发用活样例：弹簧预设（motion-v）· 翻牌/拖拽果冻回弹 · 2D 物理（matter-js）。
        新交互一律从这里取预设，不另写曲线。
      </p>
    </header>

    <section class="ml-section" aria-label="弹簧预设">
      <h2>SPRING 预设</h2>
      <p class="ml-hint">点一下再点一下：同一状态切换，五种预设的手感差异一目了然。</p>
      <div class="ml-row">
        <Motion
          v-for="p in presets"
          :key="p.key"
          as="button"
          type="button"
          class="ml-chip"
          :class="{ on: on[p.key] }"
          :animate="{ y: on[p.key] ? -10 : 0, scale: on[p.key] ? 1.06 : 1 }"
          :transition="SPRING[p.key]"
          data-haptic
          @click="toggle(p.key)"
        >
          <strong>{{ p.label }}</strong>
          <small>{{ p.note }}</small>
        </Motion>
      </div>
    </section>

    <section class="ml-section" aria-label="翻牌与拖拽">
      <h2>翻牌 · 拖拽回弹</h2>
      <p class="ml-hint">翻牌用 SPRING.flip；拖拽卡松手按 SPRING.jelly 弹回原位。</p>
      <div class="ml-demo">
        <div class="ml-flip-wrap">
          <Motion
            as="button"
            type="button"
            class="ml-flip"
            aria-label="翻牌演示"
            :animate="{ rotateY: flipped ? 180 : 0 }"
            :transition="SPRING.flip"
            data-haptic
            @click="flipped = !flipped"
          >
            <span class="ml-face ml-back">?</span>
            <span class="ml-face ml-front">🐘</span>
          </Motion>
        </div>

        <Motion
          class="ml-drag"
          drag
          drag-snap-to-origin
          :drag-elastic="0.55"
          :drag-transition="DRAG_SPRING"
          :while-drag="{ scale: 1.08, cursor: 'grabbing' }"
          :transition="SPRING.press"
          data-haptic
        >
          拖我 · 松手果冻回弹
        </Motion>
      </div>
    </section>

    <section class="ml-section" aria-label="2D 物理演示">
      <h2>2D 物理 · matter-js</h2>
      <p class="ml-hint">
        真实重力 + 碰撞 + 弹性（lib/physics.ts 的 createPhysicsBox / jellyBall）。
        需要碰撞/堆叠的玩法从这里接入，动态 import 加载。
      </p>
      <div class="ml-physics-wrap">
        <div ref="physicsEl" class="ml-physics"></div>
      </div>
      <BaseButton variant="plain" type="button" class="ml-reset" data-haptic @click="replayPhysics">再来一次</BaseButton>
    </section>
  </div>
</template>

<style scoped>
.ml-page {
  height: 100%;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: var(--gap-m);
  padding:
    max(16px, env(safe-area-inset-top))
    clamp(14px, 3vw, 28px)
    max(24px, env(safe-area-inset-bottom));
  background: var(--bg);
  color: var(--ink);
}
.ml-header h1 {
  margin: 0 0 4px;
  font-size: var(--fs-title);
  font-weight: var(--fw-strong);
}
.ml-hint {
  margin: 0;
  font-size: var(--fs-small);
  color: var(--ink-soft);
  line-height: 1.5;
}
.ml-section {
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
  padding: var(--gap-m);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--card-bg);
}
.ml-section h2 {
  margin: 0;
  font-size: var(--fs-body);
  font-weight: var(--fw-strong);
}
.ml-row,
.ml-demo {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gap-s);
  align-items: center;
}
.ml-chip {
  min-height: var(--tap-min);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 0 var(--gap-m);
  border: 1px solid var(--line);
  border-radius: var(--radius-s);
  background: var(--bg);
  color: var(--ink);
  cursor: pointer;
}
.ml-chip strong {
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
}
.ml-chip small {
  font-size: var(--fs-tiny);
  color: var(--ink-soft);
}
.ml-chip.on {
  border-color: var(--brand);
  color: var(--brand);
}
.ml-flip-wrap {
  perspective: 800px;
}
.ml-flip {
  position: relative;
  width: 96px;
  height: 128px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  transform-style: preserve-3d;
}
.ml-face {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 2px solid var(--line);
  border-radius: var(--radius);
  font-size: var(--fs-hero);
  backface-visibility: hidden;
}
.ml-back {
  background: var(--purple);
  color: var(--white);
  font-weight: var(--fw-strong);
}
.ml-front {
  background: var(--card-bg);
  transform: rotateY(180deg);
}
.ml-drag {
  min-height: var(--tap-min);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 var(--gap-m);
  border-radius: var(--radius-s);
  background: var(--blue);
  color: var(--white);
  font-size: var(--fs-small);
  font-weight: var(--fw-strong);
  box-shadow: var(--shadow-chip);
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.ml-physics-wrap {
  width: 100%;
  max-width: 520px;
}
.ml-physics {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: var(--radius-s);
  background: var(--bg);
  overflow: hidden;
}
.ml-physics :deep(canvas) {
  display: block;
  width: 100%;
  height: auto;
}
.ml-reset {
  align-self: flex-start;
  min-height: var(--tap-min);
  padding: 0 var(--gap-m);
  border: 1px solid var(--line);
  border-radius: var(--radius-s);
  background: var(--bg);
  color: var(--ink);
  font-weight: var(--fw-strong);
  cursor: pointer;
}
</style>
