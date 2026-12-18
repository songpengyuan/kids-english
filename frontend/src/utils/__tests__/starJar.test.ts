// @vitest-environment jsdom
/**
 * 星星罐（utils/starJar，Kid-First P3 · S4）：累计星 → 一罐装满感。
 * 满罐停在 100%（不掉回 0），下一颗星才开新一罐；文案静音也能读。
 */
import { describe, expect, it } from "vitest";
import { STAR_JAR_CAP, starJarCaption, starJarOf } from "../starJar";

describe("starJarOf · 星星罐进度", () => {
  it("0 颗：空罐，差 30 颗装满", () => {
    const s = starJarOf(0);
    expect(s).toMatchObject({ total: 0, inJar: 0, cap: STAR_JAR_CAP, pct: 0, remaining: STAR_JAR_CAP, full: false, jarsFilled: 0 });
    expect(starJarCaption(s)).toBe("再得 30 颗星就满啦");
  });

  it("12 颗：装 40%，再得 18 颗满", () => {
    const s = starJarOf(12);
    expect(s.inJar).toBe(12);
    expect(s.pct).toBe(40);
    expect(s.remaining).toBe(18);
    expect(s.full).toBe(false);
    expect(starJarCaption(s)).toBe("再得 18 颗星就满啦");
  });

  it("正好 30 颗：停在满罐 100%（不立刻掉回 0）", () => {
    const s = starJarOf(STAR_JAR_CAP);
    expect(s.inJar).toBe(STAR_JAR_CAP);
    expect(s.pct).toBe(100);
    expect(s.remaining).toBe(0);
    expect(s.full).toBe(true);
    expect(s.jarsFilled).toBe(1);
    expect(starJarCaption(s)).toBe("星星罐装满啦！");
  });

  it("31 颗：开新一罐装第 1 颗", () => {
    const s = starJarOf(31);
    expect(s.inJar).toBe(1);
    expect(s.pct).toBe(3);
    expect(s.remaining).toBe(29);
    expect(s.full).toBe(false);
    expect(s.jarsFilled).toBe(1);
  });

  it("60 颗 = 装满第 2 罐", () => {
    const s = starJarOf(60);
    expect(s.full).toBe(true);
    expect(s.jarsFilled).toBe(2);
  });

  it("脏值（负数 / NaN / 小数）夹紧为合法整数", () => {
    expect(starJarOf(-5).total).toBe(0);
    expect(starJarOf(Number.NaN).total).toBe(0);
    expect(starJarOf(12.9).inJar).toBe(12);
  });
});
