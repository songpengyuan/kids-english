/**
 * 统一动效契约（motion-v = Motion for Vue）
 *
 * 为什么需要这一层（2026-12-16 引入）：
 *  - 旧实现靠 20+ 处硬编码 cubic-bezier + 上百个 @keyframes，手感各处不一，
 *    改一个"回弹强度"要全局 grep；
 *  - 现在所有**弹簧 / 果冻回弹 / 拖拽释放**类交互都从这里取预设，
 *    按「交互语义」命名而不是按数值 —— 同类事件必然同一种手感。
 *  - 颜色 / 间距仍只走 tokens.css；本文件只描述运动，不写任何颜色字面值。
 *  - 与 tokens.css 的语义对应（旧 CSS 动效可渐进迁移，不必一次全改）：
 *      press ≈ --dur-fast / --ease-out
 *      pop   ≈ --ease-pop（落地带一点 overshoot）
 *      jelly ≈ --ease-bounce（明显果冻回弹）
 *      soft  ≈ --ease-out（面板 / 列表落位）
 *
 * 用法见 src/composables/useMotion.ts（命令式）与 <Motion> 组件（声明式）。
 */
import type { Transition } from "motion-v";

/** 语义化弹簧预设（react / vue 通用的 stiffness / damping / mass 模型） */
export const SPRING = {
  /** 按压 / 抬手：快而收得住，不带回弹（按钮抬指、卡片按下） */
  press: { type: "spring", stiffness: 680, damping: 30, mass: 0.7 },
  /** 弹入：卡片 / 奖励出现，落地一点回弹（≈ --ease-pop） */
  pop: { type: "spring", stiffness: 520, damping: 22, mass: 0.9 },
  /** 翻牌：3D 翻转的收束，不回弹过度（保持翻牌可读性） */
  flip: { type: "spring", stiffness: 320, damping: 26, mass: 1 },
  /** 果冻回弹：拖拽释放 / 碰撞反弹（≈ --ease-bounce） */
  jelly: { type: "spring", stiffness: 380, damping: 14, mass: 1 },
  /** 有序落位：面板 / 列表位移，不回弹（≈ --ease-out） */
  soft: { type: "spring", stiffness: 260, damping: 30, mass: 1 },
} satisfies Record<string, Transition>;

export type SpringKey = keyof typeof SPRING;

/** 关键帧补间（多段摆动用 tween；单段弹动用 SPRING） */
export const TWEEN = {
  /** 点击摇摆：原 animate.css `animate__tada` 的语义（0.45s 快节奏） */
  wiggle: {
    duration: 0.45,
    ease: [0.34, 1.56, 0.64, 1], // 与 tokens.css --ease-pop 同值
  },
} satisfies Record<string, Transition>;

/** 点击摇摆关键帧：替代 animate.css __tada__（不再引入本地样式文件） */
export const WIGGLE_KEYFRAMES = {
  rotate: [0, -2.5, 2.5, -2.5, 2.5, 0],
  scale: [1, 0.96, 1.06, 1.06, 1.06, 1],
};

/**
 * 拖拽释放的回弹参数（motion-v 的 dragTransition 用 bounceStiffness/bounceDamping，
 * 语义与 SPRING.jelly 对齐：松手后像果冻一样晃两下回原位）。
 */
export const DRAG_SPRING = {
  bounceStiffness: 380,
  bounceDamping: 14,
} as const;
