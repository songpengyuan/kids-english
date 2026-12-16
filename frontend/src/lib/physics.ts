/**
 * 2D 物理底座（matter-js）—— 统一的世界参数入口
 *
 * 为什么有这一层（2026-12-16 引入）：
 *  - 小组件里的"重力/回弹"都靠 CSS keyframes 硬写，做不了碰撞、堆叠、拖拽惯性；
 *  - 需要真实 2D 物理的玩法统一从 createPhysicsBox() 建世界，不要自己手写积分器；
 *  - 参数走语义化默认值（重力 / 墙面弹性 / 果冻球），避免各玩法各调一套魔法数。
 *
 * 注意：「果冻回弹/弹簧」属于动画层（motion-v，见 lib/motion.ts），不是刚体物理；
 * 只有需要**碰撞 / 堆叠 / 约束 / 拖拽惯性**时才用这里。
 * 体积提醒：matter-js 约 27KB gzip；只在需要物理的页面动态 import。
 */
import { Bodies, Body, Composite, Engine } from "matter-js";

export interface PhysicsBoxOptions {
  width: number;
  /** 鼠标/触控世界与渲染尺寸一致的逻辑高 */
  height: number;
  /** 重力 y（matter 默认 1；越小越"太空"） */
  gravityY?: number;
  /** 墙/地面的弹性 0..1（0.55 ≈ 一两次落地回弹后躺平） */
  wallRestitution?: number;
}

/** 四面墙 + 地面的逻辑厚度（px） */
const WALL = 24;

/** 建一个带地面和左右墙的 2D 物理盒；返回 Engine，可继续 Composite.add 刚体 */
export function createPhysicsBox({
  width,
  height,
  gravityY = 1,
  wallRestitution = 0.55,
}: PhysicsBoxOptions): Engine {
  const engine = Engine.create();
  engine.gravity.y = gravityY;
  const wall = {
    isStatic: true,
    restitution: wallRestitution,
    friction: 0.2,
  } as const;
  Composite.add(engine.world, [
    // 地面（底边）
    Bodies.rectangle(width / 2, height - WALL / 2, width, WALL, wall),
    // 左 / 右墙
    Bodies.rectangle(WALL / 2, height / 2, WALL, height, wall),
    Bodies.rectangle(width - WALL / 2, height / 2, WALL, height, wall),
  ]);
  return engine;
}

export interface JellyBallOptions {
  /** 弹性（0..1，默认 0.75：弹两下再停） */
  restitution?: number;
  /** 空气阻尼（默认 0.006：不飘也不太"粘"） */
  frictionAir?: number;
}

/** 果冻球：带弹性的圆形刚体（掉落 / 拖拽 / 碰撞用） */
export function jellyBall(x: number, y: number, radius: number, options: JellyBallOptions = {}): Body {
  return Bodies.circle(x, y, radius, {
    restitution: options.restitution ?? 0.75,
    friction: 0.02,
    frictionAir: options.frictionAir ?? 0.006,
    density: 0.002,
  });
}

/** 清空世界（组件卸载时配合 Engine.clear 使用，避免 rAF 闭包留引用） */
export function clearPhysicsBox(engine: Engine): void {
  Composite.clear(engine.world, false);
  Engine.clear(engine);
}
