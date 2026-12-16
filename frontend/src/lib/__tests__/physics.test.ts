// @vitest-environment node
/**
 * 2D 物理底座（matter-js）冒烟：球必须真的受重力下落、撞地反弹，
 * 且墙内不会穿出 —— 这是后续玩法接入物理层时的最小行为契约。
 */
import { describe, expect, it } from "vitest";
import { Composite, Engine } from "matter-js";
import { clearPhysicsBox, createPhysicsBox, jellyBall } from "../physics";

describe("physics (matter-js)", () => {
  it("果冻球落下并在弹回时产生反向速度", () => {
    const engine = createPhysicsBox({ width: 320, height: 220 });
    const ball = jellyBall(160, 40, 16);
    Composite.add(engine.world, ball);

    let bounced = false;
    for (let i = 0; i < 240; i++) {
      Engine.update(engine, 1000 / 60);
      if (ball.position.y > 120 && ball.velocity.y < -0.5) {
        bounced = true;
        break;
      }
    }

    expect(bounced).toBe(true);
    // 始终在左右墙内
    expect(ball.position.x).toBeGreaterThan(24);
    expect(ball.position.x).toBeLessThan(320 - 24);
    clearPhysicsBox(engine);
  });

  it("重力可调：gravityY=0 时球不下落", () => {
    const engine = createPhysicsBox({ width: 320, height: 220, gravityY: 0 });
    const ball = jellyBall(160, 40, 16);
    Composite.add(engine.world, ball);
    for (let i = 0; i < 30; i++) Engine.update(engine, 1000 / 60);
    expect(ball.position.y).toBeCloseTo(40, 0);
    clearPhysicsBox(engine);
  });
});
