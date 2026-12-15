import { describe, expect, it } from "vitest";
import { IMMERSIVE_STAGES, isImmersiveStage } from "../gameShell";

describe("gameShell", () => {
  it("L16 样板四核都是沉浸关", () => {
    for (const k of ["puzzle", "cannon", "whack", "spinner"]) {
      expect(isImmersiveStage(k)).toBe(true);
    }
  });

  it("唱童谣 / 亲子对话也进沉浸壳（L16 全关统一）", () => {
    expect(isImmersiveStage("song")).toBe(true);
    expect(isImmersiveStage("talk")).toBe(true);
  });

  it("菜单/结算不算沉浸", () => {
    expect(isImmersiveStage("menu")).toBe(false);
    expect(isImmersiveStage("result")).toBe(false);
  });
});
